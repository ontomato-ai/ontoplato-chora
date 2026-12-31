import test from 'node:test';
import assert from 'node:assert/strict';
import {comparisonName} from './comparison-name.mjs';
import {publishComparisonApp} from './comparison-app.mjs';
import {viewerId} from '../../portable/protocol.mjs';

const station={id:'stations',name:'北京监测站，来自小时观测'};
test('对比名称合并相同业务对象，保留自定义名称和跨对象名称',()=>{
 assert.equal(comparisonName([station,station]),'北京监测站方案对比');
 assert.equal(comparisonName([station,{name:'气象站'}],'历史方案对比（2）'),'北京监测站与气象站方案对比');
 assert.equal(comparisonName([station],'我选的站点'),'我选的站点');
 assert.throws(()=>comparisonName([]));
});
test('首次创建、回执重开均返回独立访问地址，登记路径保持不带查询参数',async()=>{
 const app='app-example',key='a'.repeat(32),path='/applications/'+app+'/workbench';
 const intentId='a'.repeat(36);
 let receipt,entry,count=0;
 const files={
  async readFile(){if(!receipt)throw Object.assign(Error(),{status:404});return {data:new Blob([receipt])}},
  async writeFile(p,text){receipt=text}
 };
 const api=async(url,{body}={})=>{
   if(url.endsWith('getCur'))return {data:{id:'1',domainId:'2'}};
   if(url.endsWith('-live'))return {projection:{name:'历史方案对比',domainId:'2',ownerId:'1',componentId:viewerId,
     visibility:'private',config:{definition:JSON.stringify({maps:[{source:'stations'}],sources:[station],schemeComparison:{}})}}};
   if(url.endsWith('/intents')){
     assert.equal(body.call.input.values.name,'北京监测站方案对比');
     return {intentId,operationId:body.operationId,confirmation:{kind:'none'}};
   }
   if(url.endsWith('/dispatch'))return {kind:'dispatched',intentId,outcome:{kind:'success',data:{id:app}}};
   if(url.endsWith('/'+app))return {data:entry};
   assert(url.endsWith('/publish-source'));
   count++;
   entry={...JSON.parse(body.files.find(f=>f.path==='application.json').content),id:app};
   assert.equal(entry.allowStandalone,true);
   assert.equal(entry.panelUses[0].path,path);
   assert.equal(entry.panelUses[0].pageComposer,'none');
   assert.equal(JSON.parse(body.files.find(f=>f.path.startsWith('projections/')).content).config.hideComparisonShare,true);
   return {appId:app,releaseId:'published'};
 };
 for(let i=0;i<2;i++)assert.equal(await publishComparisonApp(api,files,'live-'+key),path+'?standalone=1');
 assert.equal(count,1);
});

import {configureDisplay,displayOptions,updateDisplay} from './comparison-display.mjs';
import {applicationFiles,panel} from '../../portable/protocol.mjs';

const ids={app:'app-example',path:'/applications/app-example/workbench',panel:'comparison-example'};
const ref='live-'+'b'.repeat(32);
const pid=ids.panel+'-map';
function layout(){
 const view=panel('北京监测站',pid,{sourceRef:{default:ref}});
 const projection={componentId:'domain-package:chora-workspace:ChoraMapEditor',config:{extra:'keep'}};
 const files=applicationFiles(ids,view,projection);
 files[0].content=JSON.stringify({...JSON.parse(files[0].content),allowStandalone:true});
 return files;
}
test('独立对比页四种组合只改变展示选项，保持地址、权限、标题、来源与其他配置',()=>{
 const original=layout();
 assert.deepEqual(displayOptions(original,ids),{share:true,assistant:true});
 for(const share of [true,false])for(const assistant of [true,false]){
   const files=configureDisplay(original,ids,{share,assistant});
   assert.deepEqual(displayOptions(files,ids),{share,assistant});
   const app=JSON.parse(files[0].content);
   assert.equal(app.allowStandalone,true);
   assert.equal(app.panelUses[0].pageComposer,assistant?'bottom':'none');
   assert.equal(JSON.parse(files.at(-1).content).config.extra,'keep');
   assert.deepEqual(files.slice(1,-1),original.slice(1,-1));
 }
 assert.deepEqual(original,layout());
 assert.throws(()=>configureDisplay(original,ids,{share:0,assistant:true}));
});
test('更新前重新检查独立应用源，取消、未变化、来源变化、额外文件',async()=>{
 const files=layout();
 const api=async(path,{body})=>{
   assert.equal(path,'/api/product-panels/read');
   assert.equal(body.inputs.target.primaryKey,ids.app);
   return {value:body.dataName==='files'?{rows:files.map(fields=>({fields}))}:
     {fields:{...files.find(f=>f.path===body.inputs.path),isText:true}}};
 };
 assert.equal(await updateDisplay(api,ids,ref,()=>null),null);
 assert.deepEqual(await updateDisplay(api,ids,ref,v=>v),{unchanged:true});
 const off={share:false,assistant:false};
 assert.deepEqual(displayOptions((await updateDisplay(api,ids,ref,()=>off)).layout,ids),off);
 await assert.rejects(updateDisplay(api,ids,'other',()=>off));
 await assert.rejects(updateDisplay(api,ids,ref,()=>{files[2].content+=' ';return off}));
 files.push({path:'extra'});
 await assert.rejects(updateDisplay(api,ids,ref,()=>off));
});

test('新应用和未完成登记默认关闭分享和助手，允许单独勾选，取消不创建应用',async()=>{
 const key='b'.repeat(32),app=ids.app;
 let receipt;
 const files={async readFile(){
   if(!receipt)throw Object.assign(Error(),{status:404});
   return {data:new Blob([JSON.stringify(receipt)])};
 }};
 const api=async(url,{body}={})=>{
   if(url.endsWith('getCur'))return {data:{id:'1',domainId:'2'}};
   if(url.endsWith('-live'))return {projection:{name:'北京监测站',domainId:'2',ownerId:'1',componentId:viewerId,
     visibility:'private',config:{definition:JSON.stringify({maps:[{source:'stations'}],sources:[station],schemeComparison:{}})}}};
   if(url.endsWith('/'+app))return {data:entry};
   assert(url.endsWith('/publish-source'));
   const layout=body.files;
   entry={...JSON.parse(layout.find(f=>f.path==='application.json').content),id:app};
   assert.equal(entry.panelUses[0].pageComposer,'bottom');
   assert.equal(JSON.parse(layout.find(f=>f.path.startsWith('projections/')).content).config.hideComparisonShare,true);
   return {appId:app,releaseId:'published'};
 };
 let entry,calls=0;
 const choose=(initial,existing)=>{
   assert.deepEqual(initial,{share:false,assistant:false});
   assert.equal(existing,false);
   return ++calls===1?null:{...initial,assistant:true};
 };
 assert.equal(await publishComparisonApp(api,files,ref,choose),null);
 receipt={key,app,owner:'1',domain:'2'};
 assert.equal(await publishComparisonApp(api,files,ref,choose),ids.path+'?standalone=1');
 assert.equal(calls,2);
});
