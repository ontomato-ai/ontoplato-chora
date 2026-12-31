import {initial} from './data.mjs';
import {t} from './locale.mjs';
export function defaultMapConfig(first,device,styleType='global'){
  const camera=device&&first?{...initial,longitude:first.longitude,latitude:first.latitude,zoom:14}:device?{longitude:0,latitude:0,zoom:0,pitch:0,bearing:0}:initial;
  return {version:'v1',config:{mapState:camera,mapStyle:{styleType},visState:{layers:[{id:'sites-point',type:'point',config:{dataId:'sites',label:device?t('本体设备','Ontology devices'):t('站点流量','Station flows'),color:[251,168,81],columns:{lat:'latitude',lng:'longitude'},isVisible:true,visConfig:{radius:14}},visualChannels:{}}]}}};
}
