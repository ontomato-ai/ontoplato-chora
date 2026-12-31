import Supercluster from 'supercluster';
import {cellToBoundary,latLngToCell} from 'h3-js';
import * as quad from 'quadbin';
import {address,extent,tileCoord,tileOps} from './src/analysis/tiles.mjs';

const point=coordinates=>({type:'Point',coordinates});
function grouped(points,op,z){
  const resolution=op==='h3Tile'?Math.min(15,Math.floor(z*.7)+1):Math.min(22,z+(op==='heatTile'?5:3));
  const groups=new Map();
  for(const {lon,lat,value} of points){
    const [x,y]=address([lon,lat],resolution);
    const id=op==='h3Tile'?latLngToCell(lat,lon,resolution):quad.bigIntToHex(quad.tileToCell({x,y,z:resolution}));
    if(!groups.has(id))groups.set(id,{id,x:0,y:0,count:0,weight:0});
    const g=groups.get(id);g.x+=lon;g.y+=lat;g.count++;g.weight+=value;
  }
  const rows=[];
  for(const {id,x,y,count,weight} of groups.values()){
    const center=[x/count,y/count];
    const geometry=op==='h3Tile'?{type:'Polygon',coordinates:[cellToBoundary(id,true)]}:op==='quadTile'?quad.cellToBoundary(quad.hexToBigInt(id)):point(center);
    rows.push({id,count,weight,center,geometry});
  }
  return {rows,resolution};
}
function clustered(points,z){
  const tree=new Supercluster({radius:48,maxZoom:17,map:p=>({weight:p.weight}),reduce:(a,b)=>{a.weight+=b.weight}});
  tree.load(points.map(p=>({type:'Feature',geometry:point([p.lon,p.lat]),properties:{id:p.id,weight:p.value}})));
  return {resolution:z,rows:tree.getClusters([-180,-90,180,90],z).map(({properties:p,geometry})=>({
    id:p.cluster?'组'+p.cluster_id:'点'+p.id,count:p.point_count??1,weight:p.weight,center:geometry.coordinates,geometry}))};
}
export function aggregate(rows){
  const groups=new Map();
  for(const row of rows){
    if(!groups.has(row.group))groups.set(row.group,{ids:new Set(),count:0,missing:0,total:0});
    const g=groups.get(row.group);g.count++;g.ids.add(row.objectId);
    if(row.value===null)g.missing++;else g.total+=row.value;
  }
  return [...groups].map(([id,g])=>({id,count:g.count,distinct:g.ids.size,missing:g.missing,weight:g.count===g.missing?null:g.total}));
}
// 每份实例只索引调用方已授权的行。先跨瓦片聚合，再按中心唯一归属，避免边界重复。
export function spatialService(input){
  const rows=[...input];
  if(new Set(rows.map(r=>r.id)).size!==rows.length||rows.some(r=>r.id==null||r.objectId==null||typeof r.group!=='string'||
    !Number.isFinite(r.lon)||!Number.isFinite(r.lat)||r.lon< -180||r.lon>=180||Math.abs(r.lat)>85.05112878||r.value!==null&&!Number.isFinite(r.value)))throw Error('索引行缺失或无效');
  const cache=new Map();
  function tile(op,group,[z,x,y],points){
    const key=JSON.stringify([op,group,z]);
    if(!cache.has(key)){
      if(points.some(p=>p.value===null||op==='heatTile'&&p.value<0))throw RangeError('瓦片权重缺失或热度为负');
      const level=op==='clusterTile'?clustered(points,z):grouped(points,op,z),byTile=new Map();
      for(const item of level.rows){
        const index=address(item.center,z).join('/');
        if(!byTile.has(index))byTile.set(index,[]);
        byTile.get(index).push(item);
      }
      if(cache.size>=3)cache.delete(cache.keys().next().value);
      cache.set(key,{byTile,resolution:level.resolution});
    }
    const {byTile,resolution}=cache.get(key),list=byTile.get(x+'/'+y)??[];
    return {resolution,rows:list,total:list.length,count:list.reduce((n,g)=>n+g.count,0),weight:list.reduce((n,g)=>n+g.weight,0)};
  }
  return url=>{
    const start=performance.now(),params=url.searchParams,parts=url.pathname.split('/').slice(3),[op,...args]=parts;
    const group=params.get('group');
    if(group!==null&&!rows.some(r=>r.group===group))throw RangeError('分类无效');
    const selected=group===null?rows:rows.filter(r=>r.group===group);
    if(tileOps.includes(op)){
      const coord=tileCoord.safeParse(args.map(Number));
      if(!coord.success||args.some(x=>!/^\d+$/.test(x)))throw RangeError('瓦片地址无效');
      return tile(op,group,coord.data,selected);
    }
    if(!['aggregate','query'].includes(op)||args.length)throw RangeError('未知查询');
    const raw=params.get('bbox')?.split(',')??[],bounds=extent.safeParse(raw.map(Number));
    const offset=Number(params.get('offset')??0);
    if(!bounds.success||raw.some(x=>!x.trim())||!Number.isSafeInteger(offset)||offset<0)throw RangeError('范围或分页无效');
    const [w,s,e,n]=bounds.data;
    const hits=selected.filter(p=>p.lon>=w&&p.lon<e&&p.lat>s&&p.lat<=n);
    const groups=aggregate(hits),weight=groups.some(g=>g.weight!=null)?groups.reduce((a,g)=>a+(g.weight??0),0):null;
    const items=op==='aggregate'?groups:hits;
    const page=items.slice(offset,offset+500).map(p=>op==='aggregate'?p:{id:p.id,group:p.group,weight:p.value,geometry:point([p.lon,p.lat])});
    return {rows:page,total:items.length,weight,count:hits.length,elapsed:performance.now()-start};
  };
}
