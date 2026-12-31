// node check.mjs  在解压目录内离线复核演示数据，仅依赖 Node.js 内置模块。
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const load=name=>readFile(new URL(name,import.meta.url)).then(JSON.parse);
const [all,mapping]=await Promise.all([load('./retail.json'),load('./ontomap.delta.json')]);
const {retail_area:[area],retail_store:stores,retail_demand:grids,retail_candidate:sites,retail_plan:plans,retail_plan_site:members}=all;
const R=6371008.8,rad=Math.PI/180;
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const near=(a,b,tolerance,where)=>assert(Math.abs(a-b)<=tolerance,where+' 数值不一致');
const qty=list=>sum(list.map(g=>g.demand_day));
const vector=({longitude:x,latitude:y})=>[Math.cos(x*rad)*Math.cos(y*rad),Math.sin(x*rad)*Math.cos(y*rad),Math.sin(y*rad)];
function distance(a,b){
 const u=vector(a),v=vector(b);
 return 2*R*Math.asin(Math.hypot(...u.map((n,i)=>n-v[i]))/2);
}
function integral(ring){
 assert.deepEqual(ring[0],ring.at(-1));
 let s=0;
 for(let i=1;i<ring.length;i++){
  const [x,y]=ring[i-1],[u,v]=ring[i];
  s+=(u-x)*rad*(Math.sin(y*rad)+Math.sin(v*rad));
 }
 return Math.abs(s*R*R/2e6);
}
// 按奇偶规则独立复核本地小范围 GeoJSON。样本不跨日期变更线。
function insideRing({longitude:x,latitude:y},ring){
 let inside=false;
 for(let i=1;i<ring.length;i++){
  const [x0,y0]=ring[i-1],[x1,y1]=ring[i];
  if((y0>y)!==(y1>y)&&x<(x1-x0)*(y-y0)/(y1-y0)+x0)inside=!inside;
 }
 return inside;
}
function checkCenters(p,base,hits){
 const g=JSON.parse(p.geometry);
 const parts=g.type==='Polygon'?[g.coordinates]:g.coordinates;
 const belongs=(pt,poly)=>insideRing(pt,poly[0])&&!poly.slice(1).some(h=>insideRing(pt,h));
 const polygonIds=grids.filter(g=>parts.some(poly=>belongs(g,poly))).map(d=>d.id);
 const exactIds=base.filter(g=>!hits(g)).map(d=>d.id);
 assert.deepEqual(polygonIds,exactIds,p.id+' 盲区网格判定不一致');
}
function polygonKm2(json){
 const {type,coordinates}=JSON.parse(json);
 assert(['Polygon','MultiPolygon'].includes(type));
 const parts=type==='Polygon'?[coordinates]:coordinates;
 return sum(parts.map(([shell,...holes])=>integral(shell)-sum(holes.map(integral))));
}
for(const c of mapping.classDefs){
 const rows=all[c.name];
 assert.equal(rows.length,new Set(rows.map(v=>v.id)).size);
 for(const row of rows)assert.deepEqual(Object.keys(row).sort(),c.attrs.map(a=>a.name).sort());
}
for(const edge of Object.values(mapping.relationshipDefs)){
 const keys=new Set(all[edge.toClass].map(r=>r[edge.toField]));
 for(const row of all[edge.fromClass])assert(keys.has(row[edge.fromField]));
}
assert.equal(qty(grids),area.total_day);
assert.equal(area.max_new,2);
near(polygonKm2(area.geometry),area.area_km2,1e-7,'商圈');
const dist=new Map();
for(const g of grids){
 const m=new Map([...stores,...sites].map(s=>[s.id,distance(g,s)]));
 dist.set(g.id,m);
 const nearest=Math.min(...stores.map(s=>m.get(s.id)));
 near(g.nearest_m,nearest,1e-6,g.id);
 assert.equal(g.covered_base,+(nearest<=area.base_radius_m));
}
const stats=[];
const choices=[[],...sites.map(s=>[s]),...sites.flatMap((s,i)=>sites.slice(i+1).map(u=>[s,u]))];
for(const r of [600,800,1000]){
 const base=grids.filter(g=>stores.every(s=>dist.get(g.id).get(s.id)>r));
 const batch=plans.filter(p=>p.radius_m===r);
 assert.equal(batch.length,choices.length);
 const ranking=[];
 for(const choice of choices){
  const ids=choice.map(s=>s.id).sort(),codes=ids.join('+')||'BASE';
  const p=batch.find(row=>row.site_codes===codes);
  assert(p,codes);
  assert.deepEqual(members.filter(m=>m.plan_id===p.id).map(m=>m.candidate_id).sort(),ids);
  const hits=g=>ids.filter(id=>dist.get(g.id).get(id)<=r).length;
  const cost=sum(choice.map(s=>s.rent_month));
  const gain=qty(base.filter(g=>hits(g)>0));
  const remaining=qty(base)-gain;
  checkCenters(p,base,hits);
  assert.equal(gain,p.gain_day);assert.equal(cost,p.rent_month);
  assert.equal(qty(base.filter(g=>hits(g)>1)),p.overlap_day);
  assert.equal(remaining,p.blind_day);assert.equal(p.covered_day,qty(grids)-remaining);
  assert.equal(p.feasible,+(cost<=area.budget_month));assert.equal(p.site_count,ids.length);
  near(100*p.covered_day/area.total_day,p.demand_pct,1e-9,p.id);
  near(polygonKm2(p.geometry),p.blind_km2,1e-7,p.id);
  near(100*(1-p.blind_km2/area.area_km2),p.area_pct,1e-8,p.id);
  if(cost<=area.budget_month&&ids.length)ranking.push({p,gain,cost,codes});
  else assert.equal(p.rank_no,0);
 }
 ranking.sort((a,b)=>b.gain-a.gain||a.cost-b.cost||a.codes.localeCompare(b.codes,'en'));
 ranking.forEach(({p},i)=>assert.equal(p.rank_no,i+1));
 const {p}=ranking[0];
 stats.push({radius_m:r,eligible:ranking.length,selection:p.site_codes,gain_day:p.gain_day,rent_month:p.rent_month,blind_km2:+p.blind_km2.toFixed(3)});
}
assert.equal(plans.length,choices.length*stats.length);
console.log(JSON.stringify({checked:plans.length,instances:sum(Object.values(all).map(t=>t.length)),winners:stats}));
