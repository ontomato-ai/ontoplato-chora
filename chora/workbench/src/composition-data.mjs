import {kind} from './composition-layout.mjs';

const id=port=>port.split('.')[0];
const objectChannels=new Set(['selectedDevice','selectedCategories','selectedCategory','selectedIds']);
const timeChannels=new Set(['selectedPeriod','selectedTimes']);
export const pointMap=n=>['DevicePoints','ChoraFeatureSelection'].includes(kind(n));
const ranking=n=>['CategoryShare','CategoryList','PieChart','ChoraBar','ChoraPie','ChoraCategory'].includes(kind(n));
const trend=n=>['TimeDistribution','ChoraTimeSeries'].includes(kind(n));
const field=n=>ranking(n)?n.config.dimension:n.config.device??n.config.category;
const timeField=n=>n.config.replayTime??n.config.period;
const inside=(time,range)=>!range||Date.parse(time)>=range[0]&&Date.parse(time)<=range.at(-1);

// Trace only declared selection channels. A shared style controller is not a join.
function neighbours(plan,node,channels){
  const ids=new Set([node.id]);
  const edges=plan.links.filter(l=>channels.has(l.to.split('.')[1]));
  let size;
  do{
    size=ids.size;
    for(const {from,to} of edges){
      if(ids.has(id(from))||ids.has(id(to))){ids.add(id(from));ids.add(id(to))}
    }
  }while(size!==ids.size);
  return plan.nodes.filter(n=>ids.has(n.id));
}

export function graphFor(plan){
  const dataset=n=>plan.datasets[n.dataset];
  const group=new Map(plan.nodes.map(node=>[node.id,neighbours(plan,node,objectChannels)]));
  const incoming=new Map(plan.nodes.map(n=>[n.id,plan.links.filter(l=>id(l.to)===n.id)]));
  const maps=node=>group.get(node.id).filter(pointMap);
  const peers=node=>group.get(node.id);
  const temporal=new Map(plan.nodes.map(n=>[n.id,neighbours(plan,n,timeChannels)]));
  // Only recalculate linked count series when a single event table accounts
  // for every bucket. A gauge, a partial result or an ambiguous join stays intact.
  function counts(node){
    if(!trend(node)&&!ranking(node))return null;
    const related=trend(node)?temporal.get(node.id):peers(node);
    const tables=related.filter(n=>['InspectionReports','ChoraTable','DataTable'].includes(kind(n))&&field(n)&&timeField(n));
    if(tables.length!==1)return null;
    const [events]=tables;
    const config=events.config;
    const source=dataset(events);
    const key=trend(node)?config.period:config.device??config.category;
    if(!key||!source||source.truncation||dataset(node).truncation||node.config.period)return null;
    const totals=new Map();
    for(const row of source.rows)totals.set(row[key],(totals.get(row[key])??0)+1);
    const {dimension,measure}=node.config;
    for(const row of dataset(node).rows){
      if((totals.get(row[dimension])??0)!==row[measure])return null;
      totals.delete(row[dimension]);
    }
    if(totals.size)return null;
    return {source,key,config,owner:events};
  }
  const measures=new Map(plan.nodes.map(n=>[n.id,counts(n)]));
  function range(node,values){
    const times=incoming.get(node.id).filter(l=>timeChannels.has(l.to.split('.')[1])).map(l=>values.get(id(l.from)+'.range')).filter(Boolean);
    return times.length?[Math.max(...times.map(r=>r[0])),Math.min(...times.map(r=>r.at(-1)))]:null;
  }
  function selections(node,values){
    const spatial=maps(node).filter(m=>m!==node).map(m=>values.get(m.id+'.selection')).filter(v=>v!=null).map(s=>new Set(JSON.parse(s)));
    const active=maps(node).map(m=>values.get(m.id+'.activeId')).find(v=>v!=null);
    const selected=peers(node).find(n=>ranking(n)&&values.get(n.id+'.selection')!=null);
    const raw=selected&&values.get(selected.id+'.selection');
    const keys=selected?(kind(selected).startsWith('Chora')?JSON.parse(raw):[raw]):active?[active]:[];
    return {spatial,keys};
  }
  function metric(node,values){
    const data=dataset(node),source=measures.get(node.id);
    const {spatial,keys}=selections(source?.owner??node,values);
    const match=v=>spatial.every(set=>set.has(String(v)));
    const span=range(node,values)??(source&&ranking(node)?range(source.owner,values):null);
    const period=timeField(node);
    let rows=data.rows;
    if(source&&(spatial.length||trend(node)&&keys.length||ranking(node)&&span)){
      const totals=new Map();
      for(const row of source.source.rows){
        const key=row[source.config.device??source.config.category];
        if(!match(key)||trend(node)&&keys.length&&!keys.includes(String(key)))continue;
        if(!trend(node)&&!inside(row[source.config.period],span))continue;
        const value=row[source.key];
        totals.set(value,(totals.get(value)??0)+1);
      }
      const {dimension,measure}=node.config;
      rows=rows.map(r=>({...r,[measure]:totals.get(r[dimension])??0}));
    }
    if(!pointMap(node)&&field(node)&&!ranking(node)&&keys.length>1)rows=rows.filter(r=>keys.includes(String(r[field(node)])));
    if(!pointMap(node)&&field(node)&&spatial.length)rows=rows.filter(r=>match(r[field(node)]));
    if(span&&period)rows=rows.filter(r=>inside(r[period],span));
    return rows===data.rows?data:{...data,rows};
  }
  function inputs(node,values){
    const ports=Object.fromEntries(incoming.get(node.id).map(l=>[l.to.split('.')[1],values.get(l.from)??null]));
    if(!pointMap(node)&&field(node)){
      const {keys}=selections(node,values);
      if(keys.length===1&&node.config.device)ports.selectedDevice??=keys[0];
      if(keys.length&&node.config.category){
        if(kind(node).startsWith('Chora'))ports.selectedCategories??=JSON.stringify(keys);
        else if(keys.length===1)ports.selectedCategory??=keys[0];
      }
    }
    return ports;
  }
  return {metric,inputs,peers,maps};
}
