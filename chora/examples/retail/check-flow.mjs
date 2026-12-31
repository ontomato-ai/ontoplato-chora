// Compare the full view to an independent spherical chord calculation, including zero-gain plans.
import assert from 'node:assert/strict';
const rad=Math.PI/180,earth=6371008.8;
function vector({longitude:x,latitude:y}){
 return [Math.cos(x*rad)*Math.cos(y*rad),Math.sin(x*rad)*Math.cos(y*rad),Math.sin(y*rad)];
}
function distance(a,b){
 const v=vector(b);
 return 2*earth*Math.asin(Math.hypot(...vector(a).map((x,i)=>x-v[i]))/2);
}
function assign(plan,grid,sites){
 const hits=sites.map(site=>({site,m:distance(grid,site)})).filter(x=>x.m<=plan.radius_m).sort((a,b)=>a.m-b.m);
 if(!hits.length)return;
 const {site,m}=hits[0];
 assert(m!==hits[1]?.m,'存在并列最近网点 '+plan.id+' '+grid.id);
 return {id:plan.id+'_'+grid.id,name:grid.id+' → '+site.id+' '+site.name,plan_id:plan.id,grid_id:grid.id,
   site_id:site.id,site_name:site.name,longitude:grid.longitude,latitude:grid.latitude,
   target_longitude:site.longitude,target_latitude:site.latitude,demand_day:grid.demand_day,distance_m:Number(m.toFixed(2))};
}
export function referenceFlows(data){
 const {retail_plan:plans,retail_demand:grids,retail_candidate:candidates,retail_plan_site:members,retail_store:stores}=data;
 const rows=[],summary=[];
 for(const plan of plans){
   const codes=members.filter(m=>m.plan_id===plan.id).map(m=>m.candidate_id);
   const sites=candidates.filter(c=>c.area_id===plan.area_id&&codes.includes(c.id));
   assert.equal(sites.length,plan.site_count);
   const old=stores.filter(s=>s.area_id===plan.area_id);
   const fresh=grids.filter(g=>g.area_id===plan.area_id&&!old.some(s=>distance(g,s)<=plan.radius_m));
   const assigned=fresh.map(g=>assign(plan,g,sites)).filter(Boolean);
   const gain=assigned.reduce((a,b)=>a+b.demand_day,0);
   assert.equal(gain,plan.gain_day,plan.id);
   assert.equal(fresh.reduce((a,b)=>a+b.demand_day,0)-gain,plan.blind_day,plan.id);
   rows.push(...assigned);
   summary.push({id:plan.id,flows:assigned.length,gain,blind:plan.blind_day,pct:plan.demand_pct,feasible:plan.feasible});
 }
 assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
 return {rows,summary};
}
export function checkFlows(data,actual){
 const {rows,summary}=referenceFlows(data);
 const byId=new Map(actual.map(r=>[r.id,r]));
 assert.equal(byId.size,actual.length);
 assert.equal(actual.length,rows.length);
 for(const row of rows)assert.deepEqual(byId.get(row.id),row,row.id);
 return summary;
}
