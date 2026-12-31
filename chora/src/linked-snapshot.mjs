import {choraPlan} from "../package/dist/chora.mjs";
// Convert a complete selection graph only. The host and the snapshot reader
// both derive this declaration from the original attachment.
export function linkedSnapshot(raw){
  raw=choraPlan(raw);
  if(!raw||raw.version||raw.recipe||raw.layout||!raw.datasets||!Array.isArray(raw.nodes)||
    !Array.isArray(raw.links)||typeof raw.title!=='string'||!raw.title.trim())return;
  const of=kind=>raw.nodes.filter(n=>n?.component==='chora:'+kind);
  const maps=of('ChoraFeatureSelection'),ranks=of('ChoraCategory'),tables=of('ChoraTable');
  if(maps.length!==1||ranks.length!==1||!tables.length||raw.nodes.length!==tables.length+2)return;
  const [point]=maps,[rank]=ranks;
  const local=id=>typeof id==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,100}$/.test(id)&&!Object.hasOwn(Object.prototype,id);
  const ids=raw.nodes.map(n=>n.id);
  const sources=[...new Set(raw.nodes.map(n=>n.dataset))];
  if([...ids,...sources].some(id=>!local(id))||new Set([...ids,...sources]).size!==ids.length+sources.length)return;
  if(raw.nodes.some(n=>n.layout||n.title!=null&&typeof n.title!=='string'))return;
  const expected=new Set([rank.id+'.selection>'+point.id+'.selectedCategories']);
  for(const table of tables){
    expected.add(rank.id+'.selection>'+table.id+'.selectedCategories');
    expected.add(point.id+'.selection>'+table.id+'.selectedIds');
  }
  for(const link of raw.links)if(!expected.delete(link?.from+'>'+link?.to))return;
  if(expected.size)return;
  const data=n=>raw.datasets[n.dataset];
  const accepts=(n,fields)=>{
    const set=data(n);
    if(!set||set.truncation||!Array.isArray(set.rows)||!set.rows.length||!Array.isArray(set.columns))return false;
    const columns=new Set(set.columns.map(c=>c.key));
    return n.config&&Object.keys(n.config).length===fields.length&&fields.every(f=>local(n.config[f])&&columns.has(n.config[f]));
  };
  if(!accepts(point,['device','longitude','latitude'])||!accepts(rank,['dimension','measure'])||
    !tables.every(t=>accepts(t,['category'])))return;
  const {device:key,longitude:x,latitude:y}=point.config;
  const {dimension,measure}=rank.config;
  const rows=data(point).rows,keys=new Set(rows.map(r=>r[key]));
  if(keys.size!==rows.length||rows.some(r=>typeof r[key]!=='string'||!r[key]||
    !Number.isFinite(r[x])||!Number.isFinite(r[y])||Math.abs(r[x])>180||Math.abs(r[y])>90))return;
  const totals=data(rank).rows;
  if(new Set(totals.map(r=>r[dimension])).size!==totals.length||totals.some(r=>!Number.isFinite(r[measure])))return;
  const binding=new Map([[point.dataset,key]]);
  for(const n of [rank,...tables]){
    const field=n===rank?dimension:n.config.category;
    if(binding.has(n.dataset)&&binding.get(n.dataset)!==field)return;
    if(data(n).rows.some(r=>!keys.has(r[field])))return;
    binding.set(n.dataset,field);
  }
  const occupied=new Set([...ids,...sources]);
  let map='view';
  while(occupied.has(map))map+='_';
  if(!local(map))return;
  const name=n=>n.title||n.id;
  return {version:'chora-map-v1',title:raw.title,
    sources:sources.map(id=>({id,name:id,kind:'snapshot',...id===point.dataset?{key,x,y}:{}})),
    maps:[{id:map,source:point.dataset,background:'positron'}],
    layers:[{id:point.id,type:'Point',name:name(point),map,source:point.dataset,infoTitle:key}],
    nodes:raw.nodes.filter(n=>n!==point).map(n=>({id:n.id,name:name(n),source:n.dataset,
      component:n===rank?'ChoraCategory':'ChoraTable',config:n===rank?{dimension,measure}:{},side:n===rank?'right':'bottom'})),
    relations:[...binding].filter(([id])=>id!==point.dataset).map(([to,right])=>({
      from:point.dataset,to,kind:'key',left:key,right,direction:'both'})),
    filterBindings:[{from:map,scope:'targets',targets:[point.id,...tables.map(t=>t.id)]},
      {from:point.id,scope:'targets',targets:tables.map(t=>t.id)}],links:[]};
}
