import Supercluster from 'supercluster';
import {latLngToCell,cellToBoundary} from 'h3-js';
import {quadbinCells} from '../quadbin-grid.mjs';
import {shape,extensions,feature,sourceOf,spatialIndex,tiles,byId,instant} from './model.mjs';
import {coordinates} from '../spatial-assets.mjs';

export function layerSource(p,l){
  const s=sourceOf(p,l);
  return {...s,...Object.fromEntries(['key','x','y','geometry'].filter(k=>l[k]).map(k=>[k,l[k]]))};
}
function items(s,l,rows,highlight,summary){
  const out=[];
  for(const row of rows){
    const g=shape(row,s),key=row[s.key];
    if(!g||key==null)continue;
    const position=g.type==='Point'?g.coordinates:null;
    const target=l.type==='Arc'?coordinates(row,{longitude:l.targetX,latitude:l.targetY}):null;
    if(l.type==='Arc'&&!target)continue;
    if(l.type==='Line'?!g.type.endsWith('LineString'):['Choropleth','Polygon'].includes(l.type)?!g.type.endsWith('Polygon'):!position)continue;
    const stats=summary?.get(row[l.summary?.left||s.key]);
    const value=l.type==='Choropleth'&&l.aggregate?1:l.measure==='$count'?stats?.count??0:l.measure?row[l.measure]:1;
    if(!Number.isFinite(value))throw Error('需要有效数值字段');
    out.push({...feature(g),position,target,row,stats,value,key,ids:[key],active:!!highlight?.has(row)});
  }
  return out;
}
function combinedStats(items,time){
  const groups=new Set(items.map(d=>d.stats).filter(Boolean));
  if(!groups.size)return;
  const result={count:0,orders:new Set(),latest:null};
  for(const {count,orders,latest} of groups){
    result.count+=count;
    for(const id of orders)result.orders.add(id);
    if(latest&&(!result.latest||instant(latest[time])>instant(result.latest[time])))result.latest=latest;
  }
  return result;
}
function group(items,key,geometry,position,layer){
  const {operation,summary}=layer;
  const values=items.map(d=>d.value);
  const sum=values.reduce((a,b)=>a+b,0);
  const value=operation==='sum'?sum:operation==='avg'?sum/items.length:items.length;
  return {...feature(geometry),ids:items.map(d=>d.key),key,position,value,active:items.some(d=>d.active),
    stats:summary?combinedStats(items,summary.time):undefined,row:{group:String(key),count:items.length,value},group:true};
}
function grid(l,points){
  if(l.type==='Quadbin'){
    const index=new Map(points.map(d=>[d.key,d]));
    const cells=quadbinCells(points.map(d=>({id:d.key,longitude:d.position[0],latitude:d.position[1]})),l.resolution??14);
    return cells.map(c=>group(c.ids.map(id=>index.get(id)),c.quadbin,c.geometry,null,l));
  }
  const cells=new Map();
  for(const d of points){
    const [lon,lat]=d.position,id=latLngToCell(lat,lon,l.resolution??9);
    if(!cells.has(id))cells.set(id,[]);
    cells.get(id).push(d);
  }
  return [...cells].map(([id,list])=>group(list,id,{type:'Polygon',coordinates:[cellToBoundary(id,true)]},null,l));
}
export function cluster(l,points,zoom){
  const index=new Supercluster({radius:l.radius??50,maxZoom:18}).load(points.map((d,i)=>({...feature(d.geometry),properties:{i}})));
  return index.getClusters([-180,-90,180,90],Math.floor(zoom)).map(c=>{
    const {i,cluster_id:id}=c.properties;
    if(i!=null)return points[i];
    return group(index.getLeaves(id,Infinity).map(f=>points[f.properties.i]),id,c.geometry,c.geometry.coordinates,l);
  });
}
export function trails(rows,source,{track,period},until){
  const groups=new Map();
  for(const row of rows){
    const key=row[track],time=instant(row[period]);
    if(key==null||key===''||!Number.isFinite(time)||time>until)continue;
    if(!groups.has(key))groups.set(key,[]);
    const g=shape(row,source);
    groups.get(key).push({time,position:g?.type==='Point'?g.coordinates:null});
  }
  const paths=[];
  for(const group of groups.values()){
    group.sort((a,b)=>a.time-b.time);
    let path=[];
    for(const [i,v] of group.entries()){
      if(!v.position||group[i-1]?.time===v.time||group[i+1]?.time===v.time){
        if(path.length>1)paths.push(path);
        path=[];
      }else path.push(v.position);
    }
    if(path.length>1)paths.push(path);
  }
  return paths;
}
export function describe(p,l,views,summaries,zoom){
  if(extensions.has(l.type))return extensions.get(l.type).describe({layer:l,source:layerSource(p,l),view:views[l.id],zoom});
  if(tiles(l.type))return {data:[],source:sourceOf(p,l)};
  const source=layerSource(p,l),view=views[l.id];
  if(!source.key)throw Error('请绑定主键');
  const keys=new Set();
  for(const row of view.rows){
    const key=row[source.key];
    if(key==null)continue;
    if(keys.has(key))throw Error('本层主键重复，请重新选择');
    keys.add(key);
  }
  const points=items(source,l,view.rows,view.highlight,summaries[l.id]);
  let data=points;
  if(l.type==='Choropleth'&&l.aggregate){
    const target=byId(p.sources,l.aggregate),rows=views[l.id+':aggregate'].rows;
    const index=spatialIndex(rows,target);
    for(const d of points){
      const hits=index(d.geometry);
      d.value=hits.reduce((sum,row)=>sum+(l.measure==='$count'?summaries[l.id]?.get(row[target.key])?.count??0:l.measure?Number(row[l.measure]):1),0);
      if(!Number.isFinite(d.value))throw Error('区域统计字段无效');
      d.row={...d.row,count:hits.length,value:d.value};
    }
  }
  if(['Quadbin','H3'].includes(l.type))data=grid(l,points);
  if(l.type==='Cluster')data=cluster(l,points,zoom);
  const missing=view.rows.length-points.length;
  // Cluster centroids depend on the current zoom and cannot define the initial view.
  return {data,source,...l.type==='Cluster'?{fitPoints:points}:{},warning:missing?missing+' 条缺少有效主键、几何或终点':null};
}
