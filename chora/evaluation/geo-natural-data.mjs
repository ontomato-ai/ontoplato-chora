import assert from 'node:assert/strict';

// ADR-067 现有网点。主情景标志不能用于 1000 米重算。
export function coverage(sample,radius){
 const grids=sample.retail_demand;
 assert.equal(new Set(grids.map(g=>g.id)).size,grids.length);
 const groups=[0,1].map(status=>({status,count:0,demand:0}));
 const blind=[];
 for(const g of grids){
   assert(g.id&&Number.isFinite(g.nearest_m)&&g.nearest_m>=0&&Number.isSafeInteger(g.demand_day)&&g.demand_day>=0);
   const hit=Number(g.nearest_m<=radius);
   if(radius===800)assert.equal(hit,g.covered_base);
   if(!hit)blind.push(g.id);
   groups[hit].count++;
   groups[hit].demand+=g.demand_day;
 }
 const total=groups[0].demand+groups[1].demand;
 assert(total>0);
 const percent=100*groups[1].demand/total;
 const plans=sample.retail_plan.filter(p=>p.site_count===0&&p.radius_m===radius);
 assert.equal(plans.length,1);
 assert.equal(plans[0].blind_day,groups[0].demand);
 assert.equal(plans[0].demand_pct,percent);
 return {groups,percent,blind:blind.sort()};
}

// 录入两次刷新后的读数。集合仅包含本次验收关联的成果，颜色来自图例和实际渲染点。
export function verifyUpdate(sample,{before,after}){
 for(const [view,radius] of [[before,800],[after,1000]]){
   const expected=coverage(sample,radius);
   assert.equal(view.radius,radius);
   assert.deepEqual(view.blindIds.toSorted(),expected.blind,'盲区网格与距离重算不符');
   assert.deepEqual(view.groups,expected.groups,'原生卡片仍为旧值或统计口径不一致');
   assert.equal(view.percent,expected.percent,'请用未舍入的需求覆盖率');
   assert(Number.isSafeInteger(view.revision)&&view.revision>0);
   assert.match(view.map,/^\/applications\/[\w-]+\/map\?sourceRef=live-[a-f0-9]{32}$/);
   assert.match(view.dashboard,/^\/dashboards\?dashboardId=[a-f0-9-]{36}$/);
   assert.deepEqual(view.maps,[view.map]);
   assert.deepEqual(view.dashboards,[view.dashboard]);
   assert(view.cardIds.length>0&&view.cardIds.every(id=>typeof id==='string'&&id.length>0));
   assert.equal(new Set(view.cardIds).size,view.cardIds.length);
 }
 assert.equal(after.map,before.map);
 assert.equal(after.dashboard,before.dashboard);
 assert.equal(after.cardIds.length,before.cardIds.length);
 assert(after.revision>before.revision);
 assert.deepEqual(after.redIds.toSorted(),after.blindIds.toSorted(),'红色网格必须恰好为当前盲区');
}
