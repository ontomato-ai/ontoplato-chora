import {applies,byId} from './model.mjs';

const dates=new Set(['ChoraDateControl','ChoraDateRangeControl']);
const detail=n=>n.component==='ChoraTable';
const binding=(p,id)=>p.filterBindings.find(b=>b.from===id)??{from:id,scope:'global'};
function receives(p,from,n){
 const rule={...binding(p,from.id),source:from.source};
 return rule.scope!=='highlight'&&applies(rule,n,from.id);
}
function relatedEdge(p,n){
 const r=n.config.related;
 if(!r)return;
 const edge=p.relations.find(e=>e.kind==='key'&&e.from===n.source&&e.to===r.source&&
   e.left===r.key&&e.right===r.field&&e.direction==='both');
 if(!edge)throw Error(n.id+' 的关联字段与登记关系不一致，请重新选择来源');
 return edge;
}
function dateTargets(p,date,tables){
 const connected=tables.filter(n=>n.source===date.source||n.config.related?.source===date.source);
 const included=connected.filter(n=>receives(p,date,n));
 if(!included.length&&connected.length&&!p.nodes.some(n=>!detail(n)&&n.id!==date.id&&n.source===date.source&&receives(p,date,n)))
   throw Error(date.id+' 未联动任何同源明细或统计，请核对 targets');
 const main=connected.filter(n=>n.source===date.source);
 const related=connected.filter(n=>n.source!==date.source);
 if(!main.length||!related.length||!included.length)return [];
 if(main.length===1)return connected.filter(n=>!included.includes(n));
 // Multiple independent comparisons must explicitly pair the tables on each side.
 const missing=[];
 for(const n of included){
   const peers=(detail(n)&&n.source===date.source?related:main).filter(x=>x.config.targetLayer===n.config.targetLayer);
   if(peers.length&&!peers.some(x=>included.includes(x)))missing.push(...peers);
 }
 return [...new Set(missing)];
}
function checkDates(p,tables,changes){
 const seen=[];
 for(const d of p.nodes.filter(n=>dates.has(n.component))){
  const same=seen.filter(f=>d.source===f.source&&d.config.dimension===f.config.dimension);
  const r=binding(p,d.id);
  if(same.some(f=>{
    const a=binding(p,f.id);
    return a.scope!=='targets'||r.scope!=='targets'||a.targets.some(id=>r.targets.includes(id));
  }))throw Error('重复的筛选条件，请只保留一个日期控件，比较时应分别限定目标');
  seen.push(d);
  const missing=dateTargets(p,d,tables);
  if(!missing.length)continue;
  const ids=missing.map(n=>n.id);
  if(!changes||r.scope!=='targets'||p.maps.length!==1||same.length||
     p.nodes.some(n=>n!==d&&dates.has(n.component)&&n.source===d.source)||
     missing.some(n=>n.global===false)||new Set(missing.map(n=>n.source)).size!==missing.length)
   throw Error(d.id+' 缺少关联明细 '+ids.join('、')+'，请同时指定主表和关联表为筛选目标');
  r.targets.push(...ids);
  changes.push(d.id+' 按已登记明细关系补充日期目标 '+ids.join('、'));
 }
}
export function checkLinks(p,changes){
 const tables=p.nodes.filter(detail);
 for(const n of p.nodes)if(n.config.related)relatedEdge(p,n);
 for(const table of tables){
   const layer=byId(p.layers,table.config.targetLayer);
   if(!layer)continue;
   const picks=p.layers.filter(l=>l.source===layer.source&&l.map===layer.map&&l.type==='Point'&&l.visible!==false&&l.click!==false);
   for(const pin of picks)if(!receives(p,pin,table))
     throw Error(pin.id+' 点选未联动 '+table.id+'，请将明细加入目标或核对定位图层');
 }
 checkDates(p,tables,changes);
}
