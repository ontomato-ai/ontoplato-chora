import simplify from '@turf/simplify';
import concave from '@turf/concave';
import valid from '@turf/boolean-valid';
import {toMercator,toWgs84} from '@turf/projection';
import {feature,featureCollection} from '@turf/helpers';
import * as h3 from 'h3-js';
import * as quad from 'quadbin';
import {closeSelection} from '../selection-ring.mjs';
import {checkedGeometry} from '../../geo-agent/geometry.mjs';

export function validated(g){
  checkedGeometry(g);
  if(!valid(feature(g)))throw Error('几何无效，请检查环与边界');
  if(g.type.endsWith('Polygon')){
    for(const polygon of g.type==='Polygon'?[g.coordinates]:g.coordinates){
      for(const ring of polygon){
        if(ring.length>4096)throw Error('单环超过 4096 个顶点，请先裁剪');
        try{closeSelection(ring.slice(0,-1))}catch(e){throw Error('边界自交或退化，请重新绘制',{cause:e})}
      }
    }
  }
  return g;
}
function mercator(geometry){
  const values=geometry.coordinates.flat(Infinity);
  if(values.some((n,i)=>i%2===1&&Math.abs(n)>85.05112878))throw Error('纬度超过 Web Mercator 范围');
  return toMercator(feature(geometry));
}
export function processGeometry(items,q){
  if(q.op==='concave'){
    if(!q.maxEdge||items.length<3||items.some(r=>r.geometry.type!=='Point'))throw Error('凹包需要至少三个点和最大边长（米）');
    const hull=concave(featureCollection(items.map(r=>feature(r.geometry))),{maxEdge:q.maxEdge,units:'meters'});
    if(!hull)throw Error('无法构面，请检查共线点或增大边长');
    return [{id:'凹包',geometry:validated(hull.geometry),crs:'EPSG:4326',maxEdge:q.maxEdge}];
  }
  return items.map(({id,geometry})=>{
    const projected=mercator(validated(geometry));
    if(q.op==='transform')return {id,geometry,crs:'EPSG:3857',coordinates:projected.geometry.coordinates};
    if(!q.tolerance||geometry.type.endsWith('Point'))throw Error('简化需要线或面及正的投影容差（米）');
    const reduced=simplify(projected,{tolerance:q.tolerance,highQuality:true});
    const result=validated(toWgs84(reduced).geometry);
    return {id,geometry:result,crs:'EPSG:4326',tolerance:q.tolerance,before:geometry.coordinates.flat(Infinity).length/2,after:result.coordinates.flat(Infinity).length/2};
  });
}
export function hierarchy(items,q){
  const hex=q.grid==='H3',z=q.resolution;
  if(!q.grid||!q.gridAction||!Number.isInteger(z)||z>(hex?15:18))throw Error('请选择网格、有效分辨率和操作');
  if(q.gridAction==='parent'&&z===0||q.gridAction==='children'&&z===(hex?15:18))throw Error('已到网格层级边界');
  const cells=new Map();
  const add=(index,origin,id)=>{
    const key=hex?index:quad.bigIntToHex(index);
    if(!cells.has(key)&&cells.size>=10000)throw Error('网格数过多，请缩小范围');
    if(!cells.has(key))cells.set(key,{id:key,origin:new Set(),ids:new Set(),geometry:hex?
      {type:'Polygon',coordinates:[h3.cellToBoundary(index,true)]}:quad.cellToBoundary(index)});
    const cell=cells.get(key);
    if(origin)cell.origin.add(hex?origin:quad.bigIntToHex(origin));
    if(id!==undefined)cell.ids.add(id);
  };
  for(const {id,geometry:g} of items){
    if(q.gridAction==='fill'){
      if(g.type!=='Polygon')throw Error('区域填充需要多边形');
      validated(g);
      const outer=g.coordinates[0];
      const xs=outer.map(p=>p[0]),ys=outer.map(p=>p[1]);
      const span=(Math.max(...xs)-Math.min(...xs))*(Math.max(...ys)-Math.min(...ys));
      const estimate=hex?span*12400/h3.getHexagonAreaAvg(z,'km2'):span*(2**z/360)**2*12;
      const length=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
      const columns=hex?length*112/h3.getHexagonEdgeLengthAvg(z,'km'):length*2**z/360;
      if(columns>5000||estimate>5000||(!hex&&ys.some(y=>Math.abs(y)>85.05112878)))throw Error('填充范围过大或超界，请降低分辨率或缩小范围');
      for(const cell of hex?h3.polygonToCells(g.coordinates,z,true):quad.geometryToCells(g,BigInt(z)))add(cell,null,id);
      continue;
    }
    if(g.type!=='Point')throw Error('请选择点来源');
    const [x,y]=g.coordinates;
    if(!hex&&Math.abs(y)>85.05112878)throw Error('经纬度超出网格范围');
    const at=depth=>hex?h3.latLngToCell(y,x,depth):quad.geometryToCells(g,BigInt(depth))[0];
    const cell=at(z);
    if(q.gridAction==='parent')add(hex?h3.cellToParent(cell,z-1):quad.cellToParent(cell),cell,id);
    if(q.gridAction==='children'){
      const child=at(z+1);
      // H3 的几何边界并非完全嵌套，按细格索引回查逻辑父格。
      const parent=hex?h3.cellToParent(child,z):quad.cellToParent(child);
      for(const k of hex?h3.cellToChildren(parent,z+1):quad.cellToChildren(parent,BigInt(z+1)))add(k,parent,k===child?id:undefined);
    }
    if(q.gridAction==='neighbors'){
      if(hex){for(const k of h3.gridDisk(cell,1))add(k,cell,k===cell?id:undefined)}
      else{
        const {x,y}=quad.cellToTile(cell),n=2**z;
        for(let j=y-1;j<=y+1;j++)for(let i=x-1;i<=x+1;i++)if(j>=0&&j<n)add(quad.tileToCell({x:(i+n)%n,y:j,z}),cell,i===x&&j===y?id:undefined);
      }
    }
  }
  return [...cells.values()].map(c=>({...c,origin:[...c.origin],ids:[...c.ids],count:c.ids.size}));
}
