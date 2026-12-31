import distance from '@turf/distance';
import rbush from '@turf/geojson-rbush';
import {earthRadius,point} from '@turf/helpers';
import {objects,positive} from './geometry.mjs';

const separation=(a,b)=>distance(a.geometry.coordinates,b.geometry.coordinates,{units:'meters'});
// Spherical cap envelope, split at the date line. Final membership uses the exact distance.
function neighborhoods(items,radius){
  const index=rbush();
  index.load(items.map(({geometry},i)=>point(geometry.coordinates,{i})));
  const radians=radius/earthRadius,degrees=radians*180/Math.PI;
  return item=>{
    const [x,y]=item.geometry.coordinates,south=y-degrees,north=y+degrees;
    const span=south<=-90||north>=90?180:
      Math.asin(Math.min(1,Math.sin(radians)/Math.cos(y*Math.PI/180)))*180/Math.PI;
    const ranges=span>=180?[[-180,180]]:x-span<=-180?[[x-span+360,180],[-180,x+span]]:
      x+span>=180?[[x-span,180],[-180,x+span-360]]:[[x-span,x+span]];
    const candidates=ranges.flatMap(([w,e])=>index.search([w,south,e,north]).features.map(f=>f.properties.i));
    return candidates.filter(i=>separation(item,items[i])<=radius).sort((a,b)=>a-b);
  };
}
function metric(items,field){
  if(!field||items.some(item=>!Number.isFinite(item.row[field])))throw Error('需要完整可读的有限数值度量');
  return items.map(item=>item.row[field]);
}
function localScores(items,radius,measure){
  const values=metric(items,measure);
  const n=values.length;
  const mean=values.reduce((a,b)=>a+b,0)/n;
  const deviation=Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/n);
  if(!deviation||!Number.isFinite(deviation))throw Error('度量无方差或超出有效范围，无法计算局部统计量');
  const find=neighborhoods(items,radius);
  return items.map(item=>{
    const hits=find(item),count=hits.length,sum=hits.reduce((v,i)=>v+values[i],0);
    const scale=deviation*Math.sqrt(count*(n-count)/(n-1));
    return {id:item.id,geometry:item.geometry,count,sum,giStar:scale?(sum-mean*count)/scale:null};
  });
}
function density(items,radius,minPoints){
  if(!Number.isSafeInteger(minPoints)||minPoints<1)throw Error('请提供包含自身的最小邻居数');
  const group=new Int32Array(items.length).fill(-1),core=new Set();
  const find=neighborhoods(items,radius);
  const neighbors=i=>find(items[i]);
  let cluster=0;
  for(let i=0;i<items.length;i++){
    if(group[i]!==-1)continue;
    const nearby=neighbors(i);
    if(nearby.length<minPoints){group[i]=0;continue}
    group[i]=++cluster;core.add(i);
    const queue=new Set(nearby);
    for(const j of queue){
      if(group[j]===0)group[j]=cluster;
      if(group[j]!==-1)continue;
      group[j]=cluster;
      const next=neighbors(j);
      if(next.length>=minPoints){core.add(j);for(const k of next)queue.add(k)}
    }
  }
  return items.map(({id,geometry},i)=>({id,geometry,cluster:group[i]||null,role:core.has(i)?'core':group[i]?'border':'noise'}));
}
function sites(loaded,items,q){
  const candidates=objects(loaded,q.to,'Point',q.targetIds);
  if(!Number.isSafeInteger(q.limit)||q.limit<1||q.limit>candidates.length)throw Error('请指定有效的候选点数量上限');
  const weights=q.measure?metric(items,q.measure):items.map(()=>1);
  if(weights.some(v=>v<0))throw Error('需求权重不能为负');
  const uncovered=new Set(items.keys()),selected=[];
  const find=neighborhoods(items,q.radius);
  while(selected.length<q.limit&&uncovered.size){
    let best;
    for(const candidate of candidates){
      const hits=find(candidate).filter(i=>uncovered.has(i));
      const gain=hits.reduce((n,i)=>n+weights[i],0);
      if(gain>0&&(!best||gain>best.gain))best={candidate,gain,hits};
    }
    if(!best)break;
    for(const i of best.hits)uncovered.delete(i);
    selected.push({id:best.candidate.id,geometry:best.candidate.geometry,gain:best.gain,covered:best.hits.map(i=>items[i].id)});
  }
  return {method:'greedy-max-coverage',selected,uncovered:[...uncovered].map(i=>items[i].id)};
}
export function statistics(loaded,q){
  const items=objects(loaded,q.from,'Point',q.ids);
  positive(q.radius,'邻域半径（米）');
  if(q.op==='hotspots')return localScores(items,q.radius,q.measure);
  if(q.op==='clusters')return density(items,q.radius,q.minPoints);
  return sites(loaded,items,q);
}
