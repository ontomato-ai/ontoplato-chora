import test from 'node:test';
import assert from 'node:assert/strict';
import {mapAccess,publishedViewerId} from './access.mjs';
import {analysisSources,rememberAnalysis} from './history-maps.mjs';
import {analysisPath} from './result.mjs';
import {viewerId} from '../../portable/protocol.mjs';
const key='e'.repeat(32),ref='live-'+key;
const projection={id:'chora-map-'+key+'-live',domainId:'d',ownerId:'owner',componentId:viewerId};
const signal=new AbortController().signal;
function reader({user='m',view=200,analysis=200,map=projection}={}){
 return async path=>{
   if(path.endsWith('/getCur'))return {data:{id:user,domainId:'d'}};
   if(path.startsWith('/api/product-projections?'))return {items:[{id:'chora-analysis-'+key,componentId:'domain-package:chora-workspace:ChoraMapEditor'}]};
   const marker=path.endsWith('chora-analysis-'+key);
   const status=marker?analysis:view;
   if(status!==200)throw Object.assign(Error('read'),{status});
   return {projection:marker?{id:'chora-analysis-'+key}:map};
 };
}
test('正式图权限实时复查，降级为仅查看与撤销共享分开处理',async()=>{
 assert.deepEqual(await mapAccess(reader(),ref),{owner:false,view:true,analysis:true});
 assert.deepEqual(await mapAccess(reader({analysis:403}),ref),{owner:false,view:true,analysis:false});
 for(const view of [401,403,404])assert.deepEqual(await mapAccess(reader({view}),ref),{owner:false,view:false,analysis:false});
 assert.equal((await mapAccess(reader({user:'owner',analysis:403}),ref)).analysis,true);
 await assert.rejects(mapAccess(reader({view:500}),ref));
});
test('拒绝错误域、错误对象、错误组件和非法来源',async()=>{
 for(const change of [{domainId:'other'},{id:'wrong'},{componentId:'wrong'}])
   assert.equal((await mapAccess(reader({map:{...projection,...change}}),ref)).view,false);
 await assert.rejects(mapAccess(reader(),'draft-'+key));
 assert.throws(()=>analysisPath('../s'));
});
test('共享正式图每次复查本体字段，字段撤销后即时拒绝',async()=>{
 const definition={sources:[{type:'station',key:'id',display:{labels:{pm25:'PM2.5'}}}]};
 const read=reader({map:{...projection,config:{definition:JSON.stringify(definition)}}});
 let attrs=[{name:'id'},{name:'pm25'}];
 let checks=0;
 const api=(path,options)=>{
   if(path!=='/api/data-query/ontology/query/schema')return read(path);
   assert.deepEqual(options,{method:'POST',body:{classNames:['station']}});
   checks++;
   return {data:{classes:[{className:'station',attrs}]}};
 };
 assert.equal((await mapAccess(api,ref)).view,true);
 attrs=[{name:'id'}];
 assert.deepEqual(await mapAccess(api,ref),{view:false,analysis:false,owner:false});
 assert.equal(checks,2);
});
test('对比图允许计算列，仍校验参与计算的原始字段',async()=>{
 const definition={
   schemeComparison:{sides:['points']},
   layers:[{id:'points',source:'stations'}],
   sources:[
     {id:'stations',type:'station',key:'id',display:{
       labels:{average:'均值',chora_scheme_match:'命中范围',chora_scheme_reason:'命中依据'},
       derived:[{as:'average'}]
     }},
     {id:'samples',type:'sample',key:'id',display:{labels:{pm25:'PM2.5'}}}
   ]
 };
 const read=reader({map:{...projection,config:{definition:JSON.stringify(definition)}}});
 let attrs=[{name:'id'},{name:'pm25'}];
 const api=path=>path==='/api/data-query/ontology/query/schema'
   ?{data:{classes:[{className:'station',attrs:[{name:'id'}]},{className:'sample',attrs}]}}
   :read(path);
 assert.equal((await mapAccess(api,ref)).view,true);
 attrs=[{name:'id'}];
 assert.equal((await mapAccess(api,ref)).view,false);
});
test('观察记录和本人应用文件提供关联，普通文本不建立关联，重授权不改历史原文',async()=>{
 const paths=['/applications/a/workbench'];
 const state={sessionId:'s',agentId:'a',sourceRef:ref};
 const message={role:'toolResult',toolName:'observe_display',content:JSON.stringify({status:'observed',reason:'current_display',
   current:{known:true,target:{kind:'page',url:paths[0],pageKey:'chora-spatial-workbench',state}}})};
 const history={session:{id:'s',agentId:'a'},messages:[{runId:'r',message:{role:'user',content:ref}}]};
 let raw,writes=0;
 const files={readFile:async()=>{
   if(!raw)throw Object.assign(Error(),{status:404});
   return {data:new Blob([raw]),metadata:{revision:writes}};
 },writeFile:async(path,text,options)=>{
   assert.equal(path,analysisPath('s'));
   assert.deepEqual(options,writes?{ifMatch:writes}:{ifNoneMatch:'*'});
   raw=text;writes++;
 }};
 const check=()=>analysisSources(async()=>history,files,'s','a',paths,signal);
 assert.deepEqual(await check(),[]);
 history.messages.push({runId:'r',message});
 assert.deepEqual(await check(),[ref]);
 const second='live-'+'b'.repeat(32);
 for(const item of [second,second,ref])await rememberAnalysis(files,'s','a',item);
 assert.equal(writes,2);
 assert.deepEqual(await check(),[second,ref]);
 await assert.rejects(rememberAnalysis(files,'s','other',ref));
 await assert.rejects(analysisSources(async()=>history,files,'wrong','a',paths,signal));
});

test('独立历史组件与编辑器使用同一正式地图标识',()=>assert.equal(publishedViewerId,viewerId));
