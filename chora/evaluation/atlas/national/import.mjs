import fs from 'node:fs';
import inside from '@turf/boolean-point-in-polygon';
import assert from 'node:assert/strict';
const read=k=>JSON.parse(fs.readFileSync(k+'.json','utf8'));
const provinces=read('prov').features.filter(f=>f.properties.name);
const names=Object.values(read('airports')).flat().filter(x=>x.countryCNName==='中国');
const normalize=s=>s.normalize('NFD').toLowerCase().replace(/[^a-z]/g,'');
const air=new Map();
for(const n of names){
 n.airportCode.split(';').forEach((code,i)=>air.set(code,[n.cityShortName,n.airportName.split(';')[i]]));
}
const cities=read('c').map(([id,name,x,y,pop,area,quality])=>{
 const matches=provinces.filter(f=>inside([x,y],f));
 const region=matches.length===1?matches[0].properties.name:'未分区';
 const opts=names.filter(n=>normalize(n.cityFullPinyin)===normalize(name)&&region.startsWith(n.provinceShortName));
 const label=opts.length===1?opts[0].cityShortName:name;
 assert(pop>0&&area>0);
 return [id,name,label,region,x,y,pop,area,quality];
}).sort((a,b)=>b[6]-a[6]);
const db=read('routes');
const ports=Object.values(db).filter(p=>['CN','TW','HK','MO'].includes(p.country_code));
const ids=new Set(ports.map(p=>p.iata));
const airports=ports.map(p=>{
 const [zh,title]=air.get(p.iata)??[];
 const raw=p.routes.filter(r=>ids.has(r.iata)&&r.iata!==p.iata).map(r=>[r.iata,r.km]);
 const routes=[...new Map(raw.map(row=>[row[0],row])).values()];assert(raw.every(([id,km])=>routes.find(r=>r[0]===id)[1]===km));
 assert(routes.every(([,km])=>Number.isFinite(km)&&km>0)&&new Set(routes.map(([c])=>c)).size===routes.length);
 return [p.iata,zh||p.city_name,title||p.name,+p.longitude,+p.latitude,routes,p.city_name];
});
assert(new Set(cities.map(c=>c[0])).size===cities.length&&ids.size===airports.length);
console.log(cities.length,cities.filter(c=>c[3]==='未分区').length,cities.slice(0,10).map(c=>c[2]),airports.length,airports.flatMap(p=>p[5]).length);
fs.writeFileSync('national.json',JSON.stringify({cities,airports,centers:provinces.map(({properties:p})=>[p.name,...p.center])}));
fs.writeFileSync('explore-areas.json',JSON.stringify(read('prov').features.map(({properties:{name},geometry})=>[name,geometry])));
