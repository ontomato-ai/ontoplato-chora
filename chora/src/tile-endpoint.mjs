import {Protocol,PMTiles,TileType} from 'pmtiles';

const registered=new WeakSet();
export function registerArchives(lib){
 if(!registered.has(lib)){
   lib.addProtocol('pmtiles',new Protocol().tile);
   registered.add(lib);
 }
}
export const formats={raster:'XYZ 图片瓦片',vector:'XYZ 矢量瓦片',tilejson:'TileJSON',style:'MapLibre 样式',
 wms:'WMS 1.1.1 · Web Mercator',wmts:'WMTS · XYZ 瓦片矩阵',arcgis:'ArcGIS 缓存地图',pmtiles:'内网 PMTiles 归档'};
export function tileEndpoint(config){
 const {kind,layer,matrix}=config;
 const root=config.url.replace(/\/$/,'');
 if(!['wms','wmts','arcgis'].includes(kind))return config;
 if(kind!=='arcgis'&&!/^[\w.:-]+$/.test(layer||''))throw Error('请填写服务图层标识。');
 if(kind==='wmts'&&!/^[\w.:-]+$/.test(matrix||''))throw Error('请填写瓦片矩阵集。');
 const url=kind==='arcgis'?root+'/tile/{z}/{y}/{x}':kind==='wms'?
   root+'?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS='+encodeURIComponent(layer)+'&STYLES=&FORMAT=image/png&TRANSPARENT=TRUE&SRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox-epsg-3857}':
   root+'?SERVICE=WMTS&VERSION=1.0.0&REQUEST=GetTile&LAYER='+encodeURIComponent(layer)+'&STYLE=default&FORMAT=image/png&TILEMATRIXSET='+encodeURIComponent(matrix)+'&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}';
 return {...config,url,kind:'raster'};
}
export async function archiveSource(config,signal){
 const file=new PMTiles(config.url);
 const header=await Promise.race([file.getHeader(),new Promise((_,reject)=>{
   signal?.addEventListener('abort',()=>reject(Error('读取离线归档超时')),{once:true});
 })]);
 if(![TileType.Mvt,TileType.Png,TileType.Jpeg,TileType.Webp].includes(header.tileType))throw Error('不支持此归档瓦片格式。');
 return {type:header.tileType===TileType.Mvt?'vector':'raster',url:'pmtiles://'+config.url,attribution:config.attribution};
}
