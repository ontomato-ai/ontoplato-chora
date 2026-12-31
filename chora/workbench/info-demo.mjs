import {stations} from '../src/data.mjs';
import {renderExample} from './render-example.mjs';
const labels={name:'站点',lon:'经度',lat:'纬度',value:'流量'};
const dataset={columns:Object.entries(labels).map(([key,label])=>({key,label})),
  rows:stations.map(({name,lon,lat,value})=>({name,lon,lat,value})),truncation:null};
const config={device:'name',infoTitle:'name',infoFields:JSON.stringify([{field:'value',label:'客流量',format:'number'},'lon','lat'])};
const node=(id,name,config)=>({id,component:'chora:'+name,dataset:'stations',config});
await renderExample('chora-info',{
  title:'海淀站点客流',datasets:{stations:dataset},
  nodes:[
    node('map','ChoraFeatureSelection',{...config,longitude:'lon',latitude:'lat',measure:'value',infoMode:'panel',infoTheme:'dark'}),
    node('card','ChoraInfoCard',config),
    node('chart','ChoraBar',{dimension:'name',measure:'value'})
  ],
  links:[{from:'map.activeId',to:'card.selectedDevice'},{from:'map.picked',to:'chart.selectedCategories'},
    {from:'chart.selection',to:'map.selectedCategories'}]
});
