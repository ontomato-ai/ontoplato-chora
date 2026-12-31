import {tileEndpoint,archiveSource} from './tile-endpoint.mjs';
import {amapStyle} from './amap.mjs';
// Deployment settings only. Never take service URLs from a query, a metric, or a model response.
export const deployment={providers:[{id:'amap',name:'高德地图',kind:'amap'}]};
export function providers(config=deployment){
  const choices=new Map([['planet',{name:'OpenFreeMap'}]]);
  for(const provider of config.providers){
    if(!provider.name?.trim()||!provider.id||choices.has(provider.id))throw Error('Invalid basemap provider');
    choices.set(provider.id,provider);
  }
  return choices;
}

function address(value){
  const url=new URL(value);
  const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if(url.username||url.password||!(url.protocol==='https:'||local&&url.protocol==='http:'))throw Error('Invalid basemap URL');
  return value;
}

export function tileSource({kind,url,attribution}){
  address(url);
  if(kind==='tilejson')return {type:'vector',url,attribution};
  if(!['vector','raster'].includes(kind)||!['{z}','{x}','{y}'].every(part=>url.includes(part)))throw Error('Invalid XYZ template');
  return {type:kind,tiles:[url],attribution,...(kind==='raster'?{tileSize:256}:{})};
}

// Import only tile-backed layers. Namespace IDs to isolate business data and keep text local.
export function importStyle(style){
  if(style.version!==8||!Array.isArray(style.layers))throw Error('Expected MapLibre v8');
  const sources={},layers=[];
  for(const [id,source] of Object.entries(style.sources)){
    if(!['vector','raster'].includes(source.type))throw Error('Expected a tile source');
    if(source.url)address(source.url);
    else source.tiles.forEach(address);
    sources['custom-'+id]=source;
  }
  for(const layer of style.layers){
    if(layer.type!=='background'&&!sources['custom-'+layer.source])throw Error('Invalid layer source');
    const scoped={...layer,id:'custom-'+layer.id};
    if(layer.source)scoped.source='custom-'+layer.source;
    if(layer.type==='symbol'){
      if(!layer.layout?.['text-field'])continue;
      scoped.layout={...layer.layout,'text-font':['sans-serif']};
      delete scoped.layout['icon-image'];
    }
    layers.push(scoped);
  }
  if(!layers.some(layer=>layer.source))throw Error('Missing basemap layers');
  return {version:8,sources,layers};
}
export async function customStyle(config,base,signal){
  if(config.kind==='amap')return amapStyle();
  if(config.kind==='style'){
    const response=await fetch(address(config.url),{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
    if(!response.ok)throw Error('Style unavailable');
    return importStyle(await response.json());
  }
  const source=config.kind==='pmtiles'?await archiveSource(config,signal):config.kind==='wms'?
    {type:'raster',tiles:[tileEndpoint(config).url],tileSize:256,attribution:config.attribution}:tileSource(tileEndpoint(config));
  const layers=source.type==='raster'?[base.layers[0],{id:'custom-image',type:'raster',source:'custom'}]:
    base.layers.map(layer=>layer.source?{...layer,source:'custom'}:layer);
  return {version:8,sources:{custom:source},layers};
}
