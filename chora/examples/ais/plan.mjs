import {checkPlan,emptyPlan} from '../../src/multi/model.mjs';
import {trails} from '../../src/multi/features.mjs';
import {observations,timeText,speedText} from './ais.mjs';

const labels={mmsi:'MMSI',name:'船名',title:'船名或 MMSI',category:'船型',shipType:'船型码',status:'航行状态',
  sog:'对地航速（节）',speed:'航速（节）',cog:'对地航向（°）',heading:'艏向（°）',navStat:'航行状态码',
  lon:'经度（°）',lat:'纬度（°）',imo:'IMO',callSign:'呼号',destination:'自报目的地',
  reported:'报告时间（毫秒）',reportTime:'船位时间（UTC）',metaTime:'资料时间（毫秒）',search:'船名或 MMSI'};
const source={id:'ais',kind:'snapshot',name:'船位快照',key:'mmsi',x:'lon',y:'lat',display:{labels}};
const list=['title','mmsi','category','speed','status','cog','heading','destination','reportTime'];
export function choraPlan(){
  const plan=emptyPlan('AIS 船位分析');
  plan.maps[0]={...plan.maps[0],source:'ais',center:[24.87,59.91],zoom:7.8};
  plan.sources=[source];
  plan.layers=[{id:'ships',type:'Point',name:'船舶',source:'ais',map:'map',category:'category',
    size:6,action:'pick',label:'title',labelZoom:11,infoFields:JSON.stringify(list)}];
  const node=(id,component,name,config,side='left')=>({id,component,name,source:'ais',config,side});
  plan.controls=[
    {id:'mapTools',component:'ChoraMapControls',map:'map',side:'top',tools:['zoom','box','polygon','clear','view','fit']},
    {id:'legend',component:'ChoraMapLegend',map:'map',side:'top'},
    {id:'filters',component:'ChoraFilterControl',side:'top'}
  ];
  plan.nodes=[
    node('lookup','ChoraTextControl','搜索船名或 MMSI',{dimension:'search'}),
    node('total','ChoraFormula','船舶数',{operation:'COUNT'}),
    node('classes','ChoraBar','按船型统计',{operation:'COUNT',dimension:'category',mark:'horizontal'}),
    node('states','ChoraBar','按航行状态统计',{operation:'COUNT',dimension:'status',mark:'horizontal'}),
    node('vessels','ChoraTable','船舶明细',{targetLayer:'ships',displayColumns:JSON.stringify(list)},'bottom')
  ];
  return checkPlan(plan);
}
export function dataset(rows){
  const items=rows.map(r=>({...r,title:r.name??r.mmsi,speed:speedText(r.sog),reportTime:timeText(r.reported),
    search:[r.name,r.mmsi].filter(Boolean).join(' ')}));
  return {ais:{rows:items,columns:Object.entries(labels).map(([key,label])=>({key,label}))}};
}
export function route(frames,mmsi){
  const fixes=observations(frames,mmsi);
  return {fixes,paths:trails(fixes,source,{track:'mmsi',period:'reported'},Infinity)};
}
