// retail_flow.id includes the plan. Only grid_id identifies the same origin across plans.
const groups=['leftOnly','common','rightOnly'];
export const isGridGroup=key=>groups.includes(key);

export function gridDifference(state,selected,choices){
 const {maps,layers,sources}=state.p;
 if(maps?.length!==2)return;
 const flows=new Set(sources.filter(s=>s.kind==='ontology'&&s.type==='retail_flow'&&
   s.display?.labels?.grid_id&&s.display.labels.plan_id).map(s=>s.id));
 const visible=layers.filter(l=>flows.has(l.source)&&l.visible!==false&&['Point','Arc'].includes(l.type));
 if(!visible.length)return;
 if(Object.keys(state.errors).length||Object.values(state.loading).some(Boolean))
   return {summary:{issue:'等待两侧数据可用后再比较。'}};
 const sides=maps.map(m=>selected.filter(g=>g.layer.map===m.id&&visible.includes(g.layer)));
 if(sides.some(side=>!side.length))return {summary:{issue:'请在左右图分别圈选，并显示需求网格或飞线。'}};
 const sets=[],plans=[];
 for(const [i,side] of sides.entries()){
   const matches=choices?.filter(c=>c.map===maps[i].id&&c.available)??[];
   if(matches.length!==1)return {summary:{issue:'无法确认两侧的选址方案，请核对方案绑定。'}};
   const plan=matches[0].key;
   const keys=new Set();
   for(const {rows} of side)for(const row of rows){
     if(row.plan_id!==plan||typeof row.grid_id!=='string'||!/^G[0-9]+$/.test(row.grid_id))
       return {summary:{issue:'网格编号缺失或方案不匹配，无法可靠比较。'}};
     keys.add(row.grid_id);
   }
   sets.push(keys);plans.push(plan);
 }
 const [left,right]=sets;
 const ids={
   leftOnly:[...left].filter(k=>!right.has(k)).sort(),
   common:[...left].filter(k=>right.has(k)).sort(),
   rightOnly:[...right].filter(k=>!left.has(k)).sort()
 };
 const counts=Object.fromEntries(groups.map(k=>[k,ids[k].length]));
 const evidence={
   source:'retail_flow',planField:'plan_id',gridField:'grid_id',
   layers:sides.map(side=>[...new Set(side.map(g=>g.layer.type))]),
   method:'各侧按当前方案、筛选与选区匹配可见点位或飞线，以网格编号去重后做集合比较。',
   direction:{available:false,reason:'本选区摘要没有逐网格分区或方位计算结果。编号、顺序和方案名称不能证明方位。'}
 };
 const summary={key:'retail_flow.grid_id',evidence,plans,selected:sets.map(set=>set.size),
   rightMinusLeft:right.size-left.size,counts,...ids};
 const points=new Map();
 for(const {rows} of sides.flat())for(const row of rows){
   if(!points.has(row.grid_id))points.set(row.grid_id,[]);
   points.get(row.grid_id).push([row.longitude,row.latitude]);
 }
 function focus(group,grid,subset){
   const available=group==='all'?[...points.keys()]:isGridGroup(group)?ids[group]:null;
   if(!available||grid!=null&&!available.includes(grid))return;
   const wanted=new Set(grid==null?available:[grid]);
   if(subset){
     const allowed=new Set(subset);
     for(const id of wanted)if(!allowed.has(id))wanted.delete(id);
   }
   const items=sides.flat().flatMap(({layer,rows})=>rows.filter(r=>wanted.has(r.grid_id)).map(row=>({layer,row})));
   return {items,count:wanted.size,layerIds:visible.map(l=>l.id)};
 }
 return {summary,focus,points};
}
