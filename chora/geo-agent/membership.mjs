import {byId,shape,scoped} from '../src/multi/model.mjs';

const between=(edge,a,b)=>edge.from===a&&edge.to===b||edge.from===b&&edge.to===a;

// Only two independently verified foreign keys to different parent types prove
// membership. A shared ancestor or a coincident coordinate does not.
export function memberPaths(p,anchor){
 const owner=byId(p.sources,anchor);
 if(!owner?.geometry||owner.kind!=='ontology')return [];
 const keys=p.relations.filter(r=>r.kind==='key');
 const paths=[];
 for(const target of p.sources.filter(s=>s.kind==='ontology'&&s.x&&s.y&&s.type!==owner.type)){
   if(keys.some(r=>between(r,anchor,target.id)))continue;
   const matches=[];
   for(const a of keys.filter(r=>r.from===anchor&&r.left===owner.key)){
     const via=byId(p.sources,a.to);
     if(!via||via.kind!=='ontology'||via.geometry||via.x||!via.key)continue;
     for(const b of keys.filter(r=>r.from===target.id&&r.to===via.id&&r.direction==='both'&&
         r.left===target.key&&r.right!==a.right))matches.push({a,b,via,target});
   }
   if(matches.length>1)throw Error('存在多条明细路径，请仅保留本次需要的中间来源');
   if(matches.length)paths.push(matches[0]);
 }
 return paths;
}

// Emit the ordinary relation contract. The preview and existing readers both
// traverse it breadth first, so visit detail links before a common ancestor.
export function focusedRelations(p){
 const preferred=new Set(),pairs=[];
 for(const map of p.maps){
   if(!map.focus)continue;
   for(const {a,b} of memberPaths(p,map.focus.source)){
     preferred.add(a);preferred.add(b);
     pairs.push([a.from,b.from]);
   }
 }
 if(!pairs.length)return p.relations;
 const kept=p.relations.filter(e=>e.kind!=='intersects'||!pairs.some(([a,b])=>between(e,a,b)));
 return [...kept.filter(e=>preferred.has(e)),...kept.filter(e=>!preferred.has(e))];
}

function sameKeys(rows,key,expected){
 const ids=new Set(rows.map(r=>r[key]));
 return ids.size===expected.size&&[...expected].every(id=>ids.has(id));
}
function checkDisplay(p,map,target,expected,views){
 const pins=p.layers.filter(l=>l.map===map.id&&l.source===target.id&&l.type==='Point'&&l.visible!==false);
 if(!pins.length)return;
 const rows=pins.flatMap(l=>views[l.id].rows);
 if(!sameKeys(rows,target.key,expected)||rows.some(r=>!shape(r,target)))
   throw Error('成员点位缺失、位置无效或与明细不一致，请核对图层条件');
 for(const table of p.nodes.filter(n=>n.component==='ChoraTable'&&n.source===target.id)){
   if(table.config.targetLayer?!pins.some(l=>l.id===table.config.targetLayer):p.maps.length!==1)continue;
   if(!sameKeys(views[table.id].rows,target.key,expected))throw Error('成员表格与地图范围不一致');
 }
}

// Compute the expected keys from the original rows, independently of graph reach
// and before clipping. In particular a missing member must not disappear silently.
export function checkMembers(p,data,map,reach){
 for(const {a,b,via,target} of memberPaths(p,map.focus.source)){
   const details=data[via.id].filter(r=>r[a.right]===map.focus.id);
   const expected=new Set(details.map(r=>r[b.right]));
   if(!sameKeys([...reach.get(via.id)??[]],via.key,new Set(details.map(r=>r[via.key])))||
      !sameKeys([...reach.get(target.id)??[]],target.key,expected))
     throw Error('明细引用的成员不存在、不可读或关联路径不一致');
   checkDisplay(p,map,target,expected,scoped(p,data,[]));
 }
}
