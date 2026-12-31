import {gunzipSync} from 'fflate';
import * as libre from 'maplibre-gl';
import {globalStyle} from '../../src/base.mjs';
import {createMap} from '../../src/basemap.mjs';

const land='#f5f3e9',water='#b8ddef';
const protocol='choraais';
export function inflate(encoded){
  return gunzipSync(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)));
}
function region(tiles){
  const [z]=tiles[0],xs=tiles.map(t=>t[1]),ys=tiles.map(t=>t[2]);
  const lon=x=>x/2**z*360-180;
  const lat=y=>Math.atan(Math.sinh(Math.PI*(1-2*y/2**z)))*180/Math.PI;
  return [lon(Math.min(...xs)),lat(Math.max(...ys)+1),lon(Math.max(...xs)+1),lat(Math.min(...ys))];
}
function zone([w,s,e,n]){
  return {type:'geojson',data:{type:'Feature',properties:{},geometry:{type:'Polygon',
    coordinates:[[[w,n],[e,n],[e,s],[w,s],[w,n]]]}}};
}
// Use the project's OpenFreeMap schema. Each embedded level covers a complete XYZ rectangle.
export function chartStyle(tiles){
  const base=globalStyle(true),layers=[{id:'paper',type:'background',paint:{'background-color':'#e6ebef'}}],sources={};
  libre.addProtocol(protocol,async({url})=>{
    const key=url.split('tiles/')[1];
    if(!Object.hasOwn(tiles,key))throw Error('当前区域没有离线瓦片');
    const bytes=inflate(tiles[key]);
    return {data:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
  });
  const keys=Object.keys(tiles).map(k=>k.split('/').map(Number));
  for(const [z,minzoom] of [[4,0],[6,6],[8,8],[9,9],[10,10]]){
    const id='coast'+z,bounds=region(keys.filter(k=>k[0]===z)),area='area'+z;
    sources[id]={type:'vector',tiles:[protocol+'://tiles/{z}/{x}/{y}'],minzoom:z,maxzoom:z,bounds};
    sources[area]=zone(bounds);
    const put=(key,type,sourceLayer,paint,options={})=>layers.push({id:id+key,type,source:id,'source-layer':sourceLayer,
      minzoom,paint,...options});
    layers.push({id:area,type:'fill',source:area,minzoom,paint:{'fill-color':land}});
    put('forest','fill','landcover',{'fill-color':'#dce8d5','fill-opacity':0.6},{filter:['in','class','wood','grass']});
    put('park','fill','park',{'fill-color':'#d9e9d7','fill-opacity':0.65});
    put('town','fill','landuse',{'fill-color':'#e7e4dc'},{filter:['in','class','residential','industrial','commercial']});
    put('roads','line','transportation',{'line-color':'#ffffff','line-width':['interpolate',['linear'],['zoom'],6,0.65,12,2.3]},
      {filter:['in','class','motorway','trunk','primary','secondary','tertiary']});
    put('water','fill','water',{'fill-color':water,'fill-outline-color':'#9dcbdc'});
    put('boundary','line','boundary',{'line-color':'#7798aa','line-width':1,'line-opacity':0.6,'line-dasharray':[4,4]},
      {filter:['==','admin_level',2]});
    const labels=base.layers.find(l=>l.id==='place-labels');
    put('places','symbol','place',{...labels.paint,'text-color':'#445666','text-halo-color':'#fffdf6'},{
      layout:{...labels.layout,'text-size':['match',['get','class'],'country',17,'city',15,12],'text-padding':9,'text-offset':['case',['==',['get','class'],'city'],['literal',[0,-1.65]],['literal',[0,0]]]},
      filter:['in','class',...(z<=6?['country','city']:['city','town','village'])]
    });
  }
  return {version:8,sources,layers};
}

export function openMap(host,style,home){
  const map=createMap(libre,{container:host,style,center:[24.9,59.84],zoom:8.6,attributionControl:false,
    maxZoom:14,dragRotate:false,touchPitch:false,maxBounds:[[5.625,52.49],[39.375,70.61]]},home);
  map.touchZoomRotate.disableRotation();
  map.addControl(new libre.ScaleControl({unit:'nautical',maxWidth:108}),'bottom-left');
  return map;
}
