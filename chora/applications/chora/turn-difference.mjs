import {changedValues,trackingSpec} from './object-snapshot.mjs';
import {scoped} from '../../src/multi/model.mjs';
import {snapshot,checkSnapshot,setsOf,movedOrigins} from './turn-snapshot.mjs';
import {formatCardNumber} from '../../src/widget-values.mjs';
import {checkedView} from './replay.mjs';
import {choose} from './quick-link.mjs';
// Re-evaluate both saved views on the same readable rows, without moving the live cameras.
export function evaluate(s,ref,revision,frame){
 const view=checkedView(s,ref,revision,frame);
 if(Object.keys(s.errors).length||Object.values(s.loading).some(Boolean))throw Error('请等待地图数据可用后再比较。');
 if(frame.objects!==undefined)return checkSnapshot(frame.objects);
 const localRules=new Map(),filters=new Map(view.filters);
 const state={...s,localRules,filters};
 for(const {id,mode,drawing} of view.maps){
   if(mode!=='custom')choose(state,id,mode);
   if(!drawing)continue;
   const map=s.p.maps.find(m=>m.id===id);
   const source=map.source||s.p.sources.find(a=>a.x&&a.y)?.id||s.p.sources.find(a=>a.geometry)?.id;
   filters.set(id+':draw',{owner:id,kind:'draw',source,geometry:{type:'Polygon',coordinates:[drawing.ring]}});
 }
 const filterBindings=[...s.p.filterBindings.filter(b=>!localRules.has(b.from)),...localRules.values()];
 const views=scoped({...s.p,filterBindings},s.data.value,[...filters.values()]);
 state.views={value:views};
 const data=snapshot(state);
 if(!data)throw Error('未能读取可比较的对象，请核对图层、标识字段和权限。');
 return data;
}

function selected(g,side){
 const ids=side===0?g.leftOnly:side===1?g.rightOnly:[...g.leftOnly,...g.rightOnly];
 return new Set([...ids,...g.common]);
}

export function deltaSets(from,to,side){
 const a=selected(from,side),b=selected(to,side);
 return {before:a.size,after:b.size,added:[...b].filter(k=>!a.has(k)).sort(),
   removed:[...a].filter(k=>!b.has(k)).sort(),kept:[...b].filter(k=>a.has(k)).sort()};
}

function metricRow(name,a,b,unit=''){
 const format=n=>Number.isFinite(n)?formatCardNumber(n):'—';
 const delta=Number.isFinite(a)&&Number.isFinite(b)?b-a:null;
 return [name,format(a),format(b),delta==null?'—':(delta>0?'+':'')+format(delta)+unit];
}

export function compareViews(s,ref,revision,from,to){
 if(!from?.run||!to?.run||from.run===to.run)throw Error('请选择两个不同轮次。');
 const a=evaluate(s,ref,revision,from),b=evaluate(s,ref,revision,to);
 return compareSnapshots(from,to,a,b);
}

export function compareSnapshots(from,to,a,b){
 const modern=a.schema===2;
 if(trackingSpec(a)!==trackingSpec(b)||a.schema!==b.schema||a.key!==b.key||a.sides.length!==b.sides.length||a.sides.length!==from.maps.length||
   (modern&&['measures','sources'].some(k=>JSON.stringify(a[k])!==JSON.stringify(b[k]))))
   throw Error('对象类型或指标绑定已变化，不能直接比较。');
 const first=setsOf(a),last=setsOf(b);
 if(a.metrics.length!==b.metrics.length||a.metrics.some((m,i)=>m.name!==b.metrics[i].name||m.unit!==b.metrics[i].unit||m.id!==b.metrics[i].id||m.side!==b.metrics[i].side))
   throw Error('两轮指标定义不一致。');
 const sets=[0,1,2].map(side=>deltaSets(first,last,side));
 if(a.tracking)sets[2]=deltaSets(setsOf(a,true),setsOf(b,true),2);
 const joins=b.sides.map((rows,i)=>new Map(rows.map(([id],j)=>[id,b.tracking?.[i].ids[j]??id])));
 const sides=from.maps.map(({id},i)=>{
   const desc=(v,f)=>[v.plans[i],v.links[i],f.filters.some(([k])=>k===id+':view')?'视野筛选开':'视野筛选关'];
   const rows=[metricRow(modern?'命中'+a.label:'命中网格',sets[i].before,sets[i].after)];
   for(const [j,m] of a.metrics.entries()){
     if(!modern)rows.push(metricRow(m.name,m.values[i],b.metrics[j].values[i],m.unit));
     else if(m.side===i)rows.push(metricRow(m.name,m.value,b.metrics[j].value));
   }
   if(modern){
     const changes=changedValues(a,b,i);
     sets[i].changed=[...new Set(changes.map(c=>c.id))];
     for(const c of changes)rows.push(metricRow(c.id+' · '+c.field,c.before,c.after));
   }
   return {before:desc(a,from),after:desc(b,to),rows,areaChanged:JSON.stringify(from.maps[i].drawing?.ring)!==JSON.stringify(to.maps[i].drawing?.ring)};
 });
 const layers=from.maps.map((m,i)=>{
   const added=new Set(sets[i].added),removed=new Set(sets[i].removed);
   const moved=movedOrigins(a.sides[i],b.sides[i]);
   sets[i].moved=moved.map(([p])=>p[0]).sort();
   const aliases=(o)=>new Map(o.sides[i].map(([id],j)=>[id,o.tracking?.[i].ids[j]??id]));
   return {id:m.id,moved,...(a.tracking?{beforeIds:aliases(a),afterIds:joins[i]}:{}),rings:[m.drawing?.ring,to.maps[i].drawing?.ring].filter(Boolean),
     added:b.sides[i].filter(([id])=>added.has(id)),removed:a.sides[i].filter(([id])=>removed.has(id))};
 });
 const union=kind=>[...new Set(sides.flatMap((_,i)=>sets[i][kind].map(id=>joins[i].get(id))))].sort();
 sets[2].moved=union('moved');
 if(modern)sets[2].changed=union('changed');
 const sources=[from,to].map(f=>f.objects?'提问时快照':'当前数据重算');
 return {sets,sides,layers,sources,key:a.key,label:a.label??"需求网格",modern};
}

export function markTurn(s,grid,ids,side){
 if(!grid?.focus||![0,1,2].includes(side)||!Array.isArray(ids)||!ids.length)return 0;
 const target=grid.focus('all',null,ids);
 const items=target.items.filter(i=>side===2||i.layer.map===s.p.maps[side].id);
 const wanted=new Set(ids);
 if(new Set(items.map(i=>i.row.grid_id)).size!==wanted.size)return 0;
 s.highlightRows(items,target.layerIds);
 const active=new Set();
 for(const layer of target.layerIds){
   for(const item of s.rendered.value[layer]?.data??[])if(item.active)active.add(item.row.grid_id);
 }
 if(active.size===wanted.size&&ids.every(k=>active.has(k)))return active.size;
 s.highlightRows([]);
 return 0;
}
