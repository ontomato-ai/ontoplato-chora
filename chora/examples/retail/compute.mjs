import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {delta} from './model.mjs';
import {coord,sw,ne} from './geo.mjs';
import buffer from '@turf/buffer';
import {point} from '@turf/helpers';
import {calculate} from '../../geo-agent/spatial.mjs';
// 业务场景参数均为演示假设。地理坐标围绕望京站，非真实铺位。
// 用户要求模拟商业网点，以下成本、服务半径和需求参数仅适用于此例。
const radius=800, radii=[600,800,1000],budget=60000,area_id='WJ_DEMO',step=200;
const position=([id,name,x,y,rent_month])=>{
 const [longitude,latitude]=coord(x,y);
 return {id,name,area_id,longitude,latitude,...(rent_month?{rent_month}:{})};
};
const stores=[
 ['S1','西北店',-1070,780],['S2','中心店',-60,90],['S3','东部店',1110,420],
 ['S4','西南店',-1010,-880],['S5','南部店',610,-940]
].map(position);
const candidates=[
 ['A','西北社区',-1840,1110,23800],['B','北部商街',-270,1300,33500],
 ['C','东北园区',1320,1350,31800],['D','东部街口',1880,120,24600],
 ['E','东南社区',1720,-1140,28600],['F','南部街口',-300,-1360,19900],
 ['G','西南街区',-1890,-980,21300],['H','西侧商街',-1840,90,26400]
].map(position);
// x、y 为相对中心的近似东西、南北米数。峰值、标准差为演示参数。
const peaks=[[-1830,520,43,500],[-130,1440,78,455],[1340,1320,59,540],
 [1840,-970,71,420],[-1210,-1180,39,580],[0,0,85,710],[1980,160,35,370]];
function quantity(x,y,i,j){
 const signal=peaks.reduce((s,[a,b,w,sigma])=>s+w*Math.exp(-((x-a)**2+(y-b)**2)/(2*sigma**2)),0);
 return Math.round(6+signal+(17*i+31*j+7*i*j)%11);
}
const demand=[];
for(let j=0;j<18;j++)for(let i=0;i<24;i++){
 const x=-2300+i*step,y=1700-j*step,id='G'+String(1+i+24*j).padStart(3,'0');
 const zone=[['西北','北部','东北'],['西部','中部','东部'],['西南','南部','东南']][Math.floor(j/6)][Math.floor(i/8)];
 demand.push({...position([id,zone+'网格'+id,x,y]),zone,demand_day:quantity(x,y,i,j)});
}
const geometry=JSON.stringify({type:'Polygon',coordinates:[[sw,[ne[0],sw[1]],ne,[sw[0],ne[1]],sw]]});
const total_day=demand.reduce((sum,d)=>sum+d.demand_day,0);
const region={id:area_id,name:'望京模拟商圈',geometry,total_day,base_radius_m:radius,budget_month:budget,max_new:2,
 scenario_note:'演示数据 v1。以北京望京站公开坐标为中心的模拟范围，所有网点、需求、租金均为模拟。服务按球面直线距离，网格中心判定，潜在需求不等于成交。'};
const loaded={sources:[{id:'area',geometry:'geometry',key:'id'},...['network','stores','candidates','demand'].map(id=>({id,key:'id',x:'longitude',y:'latitude'}))],
 data:{area:[region],network:[...stores,...candidates],stores,candidates,demand}};
const calc=q=>calculate(loaded,q);
region.area_km2=calc({op:'area',from:'area'})[0].areaM2/1e6;
const nearest=calc({op:'nearestEach',from:'demand',to:'stores'});
for(const d of demand){
 d.nearest_m=nearest.find(t=>t.id===d.id).meters;
 d.covered_base=Number(d.nearest_m<=radius);
}
// 增加最多两个站点，枚举单点和无序二元组，保留不新增的对照组。
const options=[[],...candidates.map(c=>[c]),...candidates.flatMap((c,i)=>candidates.slice(i+1).map(b=>[c,b]))];

const sum=(rows,key='demand_day')=>rows.reduce((a,b)=>a+b[key],0);
const byRank=(p,q)=>q.gain_day-p.gain_day||p.rent_month-q.rent_month||p.site_codes.localeCompare(q.site_codes,'en');
const lean=({geometry,...v})=>v;
// 本样本距离圆周最近的已覆盖网格约相差 0.146 米。每象限 64 段时，
// 最大半径 1,000 米的弦高约 0.075 米。另按每个方案实测网格归属，禁止静默偏差。
const quadrantSteps=64;
function contours(radius){
 const masks=loaded.data.network.map(({id,longitude,latitude})=>{
  const {geometry}=buffer(point([longitude,latitude]),radius,{units:'meters',steps:quadrantSteps});
  assert.equal(geometry.type,'Polygon');
  const coordinates=geometry.coordinates.map(r=>r.map(xy=>xy.map(v=>Number(v.toFixed(7)))));
  return {id,geometry:{...geometry,coordinates}};
 });
 const sources=[...loaded.sources,{id:'masks',geometry:'geometry',key:'id'}];
 const input={sources,data:{...loaded.data,masks}};
 return targetIds=>calculate(input,{op:'blindSpots',from:'area',to:'masks',targetIds});
}
function verifyCenters(plans,base,hit){
 const sources=[...loaded.sources,{id:'plans',geometry:'geometry',key:'id'}];
 const gaps=calculate({sources,data:{...loaded.data,plans}},{op:'regions',from:'demand',to:'plans'});
 for(const p of plans){
  const selected=p.site_count?p.site_codes.split('+'):[];
  const expected=base.filter(d=>selected.every(k=>!hit.get(k).has(d.id))).map(d=>d.id);
  const actual=gaps.find(g=>g.id===p.id).ids;
  assert.deepEqual(actual.toSorted(),expected.toSorted(),p.id+' 盲区面与距离判定不一致');
 }
}
function scenario(r,plans,members){
 const gap=contours(r);
 const base=demand.filter(d=>d.nearest_m>r);
 const hit=new Map(candidates.map(c=>[c.id,new Set(calc({op:'buffer',from:'demand',center:[c.longitude,c.latitude],radius:r}).map(x=>x.id))]));
 const incremental=c=>sum(base.filter(d=>hit.get(c.id).has(d.id)));

 // 通用 sites 只用于无预算对照，最终决策取枚举结果。
 const greedy=calc({op:'sites',from:'demand',ids:base.map(d=>d.id),to:'candidates',measure:'demand_day',limit:2,radius:r}).selected;
 function evaluate(group){
  const ids=group.map(c=>c.id),id='R'+r+'_'+(ids.join('')||'BASE'),site_codes=ids.join('+')||'BASE';
  const rent_month=sum(group,'rent_month');
  const gain_day=sum(base.filter(d=>ids.some(k=>hit.get(k).has(d.id))));
  const overlap_day=group.reduce((t,c)=>t+incremental(c),0)-gain_day;
  const blind_day=sum(base)-gain_day,covered_day=total_day-blind_day;
  const geo=gap([...stores,...group].map(c=>c.id));
  // 浮点一致性自检，绝对面积残差小于 0.001 平方米，非地理精度声明。
  assert(Math.abs(geo.areaM2-geo.blindM2-geo.coveredM2)<1e-3);
  const name=r+'米 · '+(group.map(c=>c.id+' '+c.name).join(' + ')||'现状');
  for(const c of group)members.push({id:id+'_'+c.id,name:name+' · '+c.id,plan_id:id,candidate_id:c.id});
  return {id,name,area_id,radius_m:r,site_count:ids.length,site_codes,budget_month:budget,rent_month,feasible:+(rent_month<=budget),
   rank_no:0,total_day,covered_day,gain_day,overlap_day,blind_day,demand_pct:100*covered_day/total_day,
   area_pct:geo.coverage*100,blind_km2:geo.blindM2/1e6,geometry:JSON.stringify(geo.geometry)};
 }
 const rows=options.map(evaluate),sorted=rows.slice(1).sort(byRank),feasible=sorted.filter(c=>c.feasible);
 feasible.forEach((p,i)=>p.rank_no=i+1);
 verifyCenters(rows,base,hit);
 plans.push(...rows);
 const selected=feasible[0].site_codes.split('+');
 const zoneSummary=[...new Set(demand.map(d=>d.zone))].map(zone=>{
  const rows=base.filter(d=>d.zone===zone),after=rows.filter(d=>!selected.some(k=>hit.get(k).has(d.id)));
  return {zone,before:sum(rows),after:sum(after),gain:sum(rows)-sum(after),uncoveredCells:after.length};
 });
 const greedyCodes=greedy.map(s=>s.id).sort().join('+');
 const match=rows.find(p=>p.site_codes===greedyCodes);
 assert.equal(sum(greedy,'gain'),match.gain_day);
 const report={radius:r,eligible:feasible.length,rejected:sorted.length-feasible.length,base:lean(rows[0]),best:lean(feasible[0]),
  second:lean(feasible[1]),single:lean(feasible.find(p=>p.site_count===1)),free:lean(sorted[0]),greedy:lean(match),zones:zoneSummary};
 return report;
}

export async function compute(folder){
  const plans=[],members=[];
  const results=radii.map(r=>scenario(r,plans,members));
  const scored=candidates.map(c=>({...c,gain_day:plans.find(p=>p.radius_m===radius&&p.site_codes===c.id).gain_day}));
  const data={retail_area:[region],retail_store:stores,retail_demand:demand,retail_candidate:scored,retail_plan:plans,retail_plan_site:members};
  const sizes={};
  for(const def of delta.classDefs){
   const rows=data[def.name];sizes[def.name]=rows.length;
   assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
   for(const row of rows){
    assert.deepEqual(Object.keys(row).sort(),def.attrs.map(f=>f.name).sort());
    for(const {name,type} of def.attrs){
     const v=row[name];assert(type==='int'?Number.isInteger(v):type==='double'?Number.isFinite(v):typeof v==='string'&&v.length&&v!=='null');
    }
   }
  }
  for(const {fromClass,toClass,fromField} of Object.values(delta.relationshipDefs)){
   const keys=new Set(data[toClass].map(r=>r.id));
   assert(data[fromClass].every(r=>keys.has(r[fromField])));
  }
  const csvRows=[['方案编号','方案','服务半径（米）','新增门店','组合','月租（元）','预算内','预算内排名','总需求（单/日）','覆盖需求','新增覆盖需求','新增点间重叠需求','未覆盖需求','覆盖需求（%）','覆盖面积（%）','剩余盲区（平方公里）'],
   ...plans.toSorted((a,b)=>a.radius_m-b.radius_m||b.feasible-a.feasible||Number(a.site_count>0)-Number(b.site_count>0)||byRank(a,b)).map(
   p=>[p.id,p.name,p.radius_m,p.site_count,p.site_codes,p.rent_month,p.feasible?'是':'否',p.rank_no||'',total_day,p.covered_day,p.gain_day,p.overlap_day,p.blind_day,p.demand_pct.toFixed(3),p.area_pct.toFixed(3),p.blind_km2.toFixed(5)])];
  await Promise.all([writeFile(join(folder,'retail.json'),JSON.stringify(data)+'\n'),
   writeFile(join(folder,'results.json'),JSON.stringify({sizes,total_day,area_km2:region.area_km2,results},null,2)+'\n'),
   writeFile(join(folder,'plans.csv'),'\ufeff'+csvRows.map(a=>a.join(',')).join('\r\n')+'\r\n')]);
  return data;
}
