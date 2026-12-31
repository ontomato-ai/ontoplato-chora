import {keySelector} from '../src/multi/model.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {aggregate} from '../src/widget-values.mjs';

export function boardCards(plan){
  const floating=new Set(plan.panels?.filter(p=>p.component==='ChoraFloatingPanel').map(p=>p.id));
  return plan.nodes.filter(n=>n.component==='ChoraFormula'&&!floating.has(n.panel)&&
    !plan.links.some(link=>link.to.startsWith(n.id+'.')));
}

// A title alone does not establish comparable metrics. Follow both selector bindings
// to their map and cards, then require a unique match with identical aggregation.
export function pairsFor(plan,cards){
  const choices=plan.nodes.filter(keySelector);
  if(plan.maps.length!==2||choices.length!==2||choices[0].source!==choices[1].source)return [];
  const sides=new Map(),seen=new Set();
  for(const choice of choices){
    const binding=plan.filterBindings.find(b=>b.from===choice.id);
    if(binding?.scope!=='targets'||binding.targets.some(id=>seen.has(id)))return [];
    for(const id of binding.targets)seen.add(id);
    const maps=new Set(plan.layers.filter(l=>binding.targets.includes(l.id)).map(l=>l.map));
    if(maps.size!==1)return [];
    sides.set([...maps][0],cards.filter(n=>binding.targets.includes(n.id)));
  }
  const [left,right]=plan.maps.map(m=>sides.get(m.id));
  if(!left||!right)return [];
  const matches=(a,b)=>a.source===b.source&&a.where===b.where&&a.equals===b.equals&&
    a.name===b.name&&sameConfig(a.config,b.config);
  return left.flatMap(a=>{
    const hits=right.filter(b=>matches(a,b));
    return hits.length===1&&left.filter(b=>matches(a,b)).length===1?[[a,hits[0]]]:[];
  });
}

export function reading(node,views){
  const rows=views[node.id].rows;
  const {measure,operation=measure?'SUM':'COUNT'}=node.type?{}:node.config??{};
  const value=aggregate(rows,measure,operation);
  return {operation,field:measure,value:Number.isFinite(value)?value:null,rows};
}

export function portion(current,initial){
  const {operation,value}=current;
  if(operation!==initial.operation||current.field!==initial.field)return null;
  if(!['COUNT','DISTINCT','SUM'].includes(operation)||!(initial.value>0)||value==null||value<0||value>initial.value)return null;
  if(current.rows!==initial.rows){
    const base=new Set(initial.rows);
    if(!current.rows.every(row=>base.has(row)))return null;
  }
  if(operation==='SUM'&&!initial.rows.every(r=>r[initial.field]==null||r[initial.field]>=0))return null;
  return value/initial.value;
}
