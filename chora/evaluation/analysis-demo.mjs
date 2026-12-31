import {sourceInfo} from '../src/analysis/tiles.mjs';
import {createApp,h} from 'vue';
import {Composer} from '../src/multi/page.mjs';
import {emptyPlan} from '../src/multi/model.mjs';
import {defaultControls} from '../src/multi/contract.mjs';

const points=[[0,0],[.001,0],[.002,0],[.008,.003],[.001,.002],[.002,.002]].map(([x,y],i)=>({
  id:'ABCDEF'[i],x,y,name:['西站','中站','东站','远郊站','北站','东北站'][i],group:i%2?'乙':'甲',demand:[2,2,2,9,4,6][i],
  level:[null,0,2,9,4,6][i],day:'2026-01-0'+(i+1)+'T08:00:00+08:00'}));
const coords=Object.fromEntries(points.map(p=>[p.id,[p.x,p.y]]));
const roads=['AB','BC','AE','EC'].map((id,i)=>({id,a:id[0],b:id[1],seconds:i<2?10:2,
  g:{type:'LineString',coordinates:[coords[id[0]],coords[id[1]]]}}));
function zone(id,a,b,region,version){
  const s=-.001,n=.004;
  return {id,region,version,g:{type:'Polygon',coordinates:[[[a,s],[(a+b)/2,s+.00001],[b,s],[b,n],[a,n],[a,s]]]}};
}
const zones=[zone('西一',-.001,.003,'西区',1),zone('西二',-.001,.004,'西区',2),zone('东一',.001,.009,'东区',1)];
const covers=[zone('一',-.001,.001),zone('二',0,.002)];
const source=(id,name,fields={geometry:'g'})=>({id,name,kind:'snapshot',key:'id',...fields});
const plan=emptyPlan('站点空间分析');
plan.sources=[source('points','站点',{x:'x',y:'y'}),source('zones','分区边界'),source('covers','覆盖面'),source('roads','有向路网')];
plan.maps[0].source='points';
plan.layers=[{id:'pins',source:'points',map:'map',type:'Point',name:'站点',label:'name',category:'group',palette:'Safe'}];
plan.nodes=[{id:'list',component:'ChoraTable',side:'bottom',source:'points',name:'站点明细',config:{targetLayer:'pins'}},
  {id:'dates',component:'ChoraDateRangeControl',side:'top',source:'points',name:'日期',config:{dimension:'day'}},
  {id:'groups',component:'ChoraCategoryControl',side:'top',source:'points',name:'类别',config:{dimension:'group'}}];
plan.controls=defaultControls(plan);
const snapshot=Object.fromEntries(Object.entries({points,zones,covers,roads}).map(([name,rows])=>[name,{rows,columns:Object.keys(rows[0]).map(key=>({key,label:key}))}]));
const samples={数值栅格:{crs:'EPSG:4326',bounds:[-.001,-.001,.009,.004],bands:[{name:'温度',unit:'℃',nodata:-9999,values:[[18,25,26],[28,-9999,31]]}]},
  地图配置:{config:{visState:{layers:[{type:'point',config:{dataId:'places',label:'站点图层',color:[40,95,148],visConfig:{radius:9,opacity:.8}}}]}}}};
const links=Object.entries(samples).map(([name,value])=>h('a',{download:name+'.json',href:'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(value,null,2))},'下载'+name+'示例'));
async function start(){
  const response=await fetch('/chora-analysis/source',{signal:AbortSignal.timeout(10000),redirect:'error'});
  if(!response.ok)throw Error('无法读取分析来源，请先检查文件与本机权限。');
  const info=sourceInfo.parse(await response.json());
  const adapters={analysisSource:info.id,analysisGroups:info.groups,analysisSample:info.bounds,readOnly:true};
  const app=createApp({render:()=>h(Composer,{plan,snapshot,adapters},{default:()=>h('div',{class:'sample'},['本机合成站点与路网 · 查询来源 '+info.id,...links])})});
  app.provide('choraPreviewMapStyle',{version:8,sources:{},layers:[{id:'land',type:'background',paint:{'background-color':'#e6eeed'}}]});
  app.mount('#demo');
}
start().catch(e=>{
  const demo=document.querySelector('#demo'),retry=document.createElement('button');
  demo.setAttribute('role','alert');demo.textContent=e.name==='TimeoutError'?'读取超时。':'无法加载本机来源，请检查服务和文件权限。';
  retry.textContent='重试';retry.onclick=()=>location.reload();demo.append(retry);
});
