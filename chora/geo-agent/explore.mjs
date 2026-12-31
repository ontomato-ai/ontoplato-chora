import distance from '@turf/distance';
import national from './national.json' with {type:'json'};

export const modes={
 journey:['bjch_track'],contrast:['bjch_track'],
 transfer:['bjch_metro_entrance','bjch_bus_stop','bjch_metro_track','bjch_boundary'],
 coverage:['bjpost_site','bjpost_home'],regions:['wup26'],network:['routes26']
};
const words={journey:/回放|一生/,contrast:/比较|对比|对决/,transfer:/公交/,coverage:/寄递/,regions:/城市/,network:/航线|航空/};
function check(v){if(!v)throw Error('请检查分析类型、数据来源、筛选依据及可读字段')}
export function planFor(q,s){
 check(q.includes('交互专题')&&s&&Object.hasOwn(modes,s.mode)&&words[s.mode].test(q));
 check(Object.keys(s).every(k=>['mode','sources','focus','radius'].includes(k)));
 const title=q.match(/《([^《》\n]{1,70})》/)?.[1];
 const sources=modes[s.mode];
 check(title&&Array.isArray(s.sources)&&sources.length===s.sources.length&&sources.every(k=>s.sources.includes(k)));
 if(s.mode==='journey')check(typeof s.focus==='string'&&s.focus.length>0&&q.includes(s.focus));
 else check(s.focus===undefined);
 if(['transfer','coverage'].includes(s.mode))check(Number.isInteger(s.radius)&&s.radius>0&&[...q.matchAll(/(\d+)\s*米/g)].some(m=>+m[1]===s.radius));
 else check(s.radius===undefined);
 return {...s,sources,title};
}
const metric=(a,b)=>distance([a.longitude,a.latitude],[b.longitude,b.latitude],{units:'meters'});
export function proximity(origins,targets){
 return origins.map(o=>({...o,near:targets.map(t=>({id:t.id,m:metric(o,t)})).sort((a,b)=>a.m-b.m)}));
}
export function coverage(sites,homes,r){
 const sets=sites.map(s=>new Set(s.near.filter(n=>n.m<=r).map(n=>n.id)));
 const union=new Set(sets.flatMap(s=>[...s]));
 const gap=homes.filter(h=>h.meters>1000);
 return {total:union.size,overlap:[...union].filter(k=>sets.every(s=>s.has(k))).length,
   help:gap.filter(h=>union.has(h.id)).length,gaps:gap.length,union};
}
export function series(rows){
 return [...new Set(rows.map(r=>r.name))].map(name=>{
   const all=rows.filter(r=>r.name===name),valid=all.filter(r=>r.wind_kt!=null);
   return {name,count:all.length,valid:valid.length,strong:valid.filter(r=>r.wind_kt>=100).length,
     peak:valid.length?Math.max(...valid.map(r=>r.wind_kt)):null,low:Math.min(...all.map(r=>r.hpa)),
     mean:+(all.reduce((sum,r)=>sum+r.hpa,0)/all.length).toFixed(2)};
 });
}
export function airports(){
 return national.airports.map(([id,city,name,longitude,latitude,routes,english])=>({id,name,city,longitude,latitude,routes,english}));
}
export function cities(){
 return national.cities.map(([id,english,name,region,longitude,latitude,pop,area,quality])=>({id,name,english,region,longitude,latitude,pop,area,quality,density:Math.round(pop/area)}));
}
export const centers=national.centers;
async function read(api,classname){
 const r=await api('/api/data-query/data/getWholeClassDataByPage',{method:'POST',body:{classname,pagenum:1,pagecount:1000}});
 const d=Array.isArray(r.data)?r:r.data;
 check(d.cur_page===1&&d.total_count===d.data.length&&d.data.length&&new Set(d.data.map(t=>t.id)).size===d.total_count);
 return d.data.map(t=>{
   const row=Object.fromEntries(d.readable_fields.map(k=>[k,t[k]]));
   check(row.id);
   if(['bjch_boundary','bjch_metro_track'].includes(classname))return {id:row.id,geometry:JSON.parse(row.geometry)};
   check(Number.isFinite(row.latitude)&&Number.isFinite(row.longitude)&&Math.abs(row.longitude)<=180&&Math.abs(row.latitude)<=90);
   if(classname==='bjch_track')check(row.name&&row.time&&row.grade&&Number.isFinite(row.hpa)&&(Number.isFinite(row.wind_kt)||row.wind_kt===null));
   if(classname==='bjpost_home')check(Number.isFinite(row.meters));
   return row;
 });
}
export async function analysis(api,plan){
 const {mode,sources,radius}=plan;
 if(mode==='network'){
   const rows=airports();
   return {rows,facts:{airports:rows.length,directed:rows.reduce((n,x)=>n+x.routes.length,0),snapshot:'2026-09-25'}};
 }
 if(mode==='regions'){
   const rows=cities();
   return {rows,facts:{settlements:rows.length,year:'联合国 WUP 2025 · 2026年中预测',unassigned:rows.filter(r=>r.region==='未分区').length}};
 }
 const tables=[];
 for(const id of sources)tables.push(await read(api,id));
 const [a,b,lines,bounds]=tables;
 if(mode==='journey'||mode==='contrast'){
   const rows=a.filter(r=>!plan.focus||r.name===plan.focus).sort((x,y)=>x.time.localeCompare(y.time));
   check(rows.length);
   return {rows,facts:series(rows)};
 }
 const rows=proximity(a,b);
 if(mode==='transfer')return {rows,targets:b,context:[...lines,...bounds],facts:{origins:a.length,targets:b.length,radius,pairs:rows.flatMap(o=>o.near.filter(n=>n.m<=radius)).length}};
 const facts=rows.flatMap((s,i)=>rows.slice(i+1).map(t=>{
   const {total,help,overlap,gaps}=coverage([s,t],b,radius);
   return {pair:[s.name,t.name],total,help,overlap,gaps};
 }));
 return {rows,targets:b,facts};
}
