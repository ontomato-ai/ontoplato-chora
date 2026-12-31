import * as libre from 'maplibre-gl';
import {t,mapLocale} from './locale.mjs';
import {baseStyle} from './base.mjs';
import {createMap} from './basemap.mjs';

const el=id=>document.getElementById(id);
const label=(id,zh,en)=>{el(id).textContent=t(zh,en)};
document.title=t('地图配置与样例','Map configuration and examples');
el('config-title').textContent=document.title;
label('intro','先看演示数据，再对照准备自己的文件。此页预览只在当前浏览器中生效。','Explore the examples, then prepare your own files. Previews stay in this browser.');
label('device-title','设备点位 · GeoJSON','Device locations · GeoJSON');
label('device-help','每条记录使用 Point，经纬度顺序为 [经度, 纬度]，单位为度（WGS84）。properties.id 是唯一设备主键，name 是显示名称，alarm_state 是状态文本。','Use a Point with [longitude, latitude] in WGS84 degrees. properties.id is a unique device key, name is its label and alarm_state is its status text.');
label('device-download','下载示例点位','Download sample locations');
label('file-label','预览自己的点位文件','Preview your locations file');
label('restore','恢复演示数据','Restore sample');
const assets=[
 ['stations.csv','站点数据 · CSV','Station data · CSV','可在 Kepler 导入。name 为站名，lon 和 lat 为经纬度（度），value 为样例流量。','Import in Kepler. name labels the station, lon and lat are coordinates in degrees, and value is the sample flow volume.'],
 ['deck.json','流向图层 · JSON','Flow layers · JSON','用于「站点流向样例 → 查看或编辑 JSON」。visible 控制显隐，颜色为 RGB 三元组（0–255），getWidth 和 radiusScale 大于 0 且不超过 12。','Use in Station flow sample → View or edit JSON. visible toggles a layer. Colors use RGB (0–255). getWidth and radiusScale are greater than 0 and at most 12.'],
];
for(const [file,zh,en,description,translation] of assets){
  const section=document.createElement('section'),title=document.createElement('h2'),p=document.createElement('p'),link=document.createElement('a');
  title.textContent=t(zh,en);p.textContent=t(description,translation);link.href='./examples/'+file;link.download=file;link.textContent=t('下载 ','Download ')+file;section.append(title,p,link);el('asset-list').append(section);
}
let lastBounds;
const fit=()=>lastBounds&&map.fitBounds(lastBounds,{padding:45,maxZoom:14,duration:0});
const map=createMap(libre,{container:'preview',style:baseStyle(),locale:mapLocale},fit);
map.addControl(new libre.NavigationControl());
let sequence=0;
function display(data){
  if(data?.type!=='FeatureCollection'||!Array.isArray(data.features)||!data.features.length)throw Error();
  const ids=new Set(),bounds=new libre.LngLatBounds();
  for(const feature of data.features){
    const p=feature?.properties,xy=feature?.geometry?.coordinates;
    if(feature?.type!=='Feature'||feature.geometry?.type!=='Point'||!Array.isArray(xy)||xy.length!==2||!xy.every(Number.isFinite)||Math.abs(xy[0])>180||Math.abs(xy[1])>85||![p?.id,p?.name,p?.alarm_state].every(s=>typeof s==='string'&&s.trim())||ids.has(p.id))throw Error();
    ids.add(p.id);bounds.extend(xy);
  }
  const source=map.getSource('preview');if(source)source.setData(data);
  else {map.addSource('preview',{type:'geojson',data});map.addLayer({id:'preview-points',type:'circle',source:'preview',paint:{'circle-color':'#f7a653','circle-radius':7,'circle-stroke-color':'#172f32','circle-stroke-width':2}})}
  lastBounds=bounds;fit();
  el('device-example').textContent=JSON.stringify(data.features[0],null,2);
  el('config-status').textContent=t('已定位 ','Mapped ')+ids.size+t(' 个点位。下方为第一条记录。',' locations. First record shown below.');
}
async function load(file){
  const current=++sequence;
  try{
    let data;if(file){data=JSON.parse(await file.text())}else{const response=await fetch('./examples/devices.geojson');if(!response.ok)throw Error();data=await response.json()}
    if(current===sequence)display(data);
  }catch{if(current===sequence)el('config-status').textContent=file?t('无法预览。请对照点位示例检查格式、坐标及唯一主键。','Preview failed. Check the sample format, coordinates and unique keys.'):t('示例读取失败，请重试。','Could not load the sample. Retry.')}
}
el('device-file').disabled=true;el('restore').disabled=true;
map.once('load',()=>{el('device-file').disabled=false;el('restore').disabled=false;load()});
el('device-file').onchange=e=>{if(e.target.files.length)load(e.target.files[0])};
el('restore').onclick=()=>{el('device-file').value='';load()};
addEventListener('pagehide',()=>map.remove(),{once:true});
