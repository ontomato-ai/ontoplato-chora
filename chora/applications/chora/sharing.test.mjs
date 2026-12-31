import test from 'node:test';
import assert from 'node:assert/strict';
import {expected,grantsFor,sharing} from './sharing.mjs';
import {canAnalyze,mapRows} from './maps.mjs';
import {openLive} from '../../portable/library.mjs';

const app='app-abc',agent='a'.repeat(36),key='1'.repeat(32);
test('只授本图、工作区及使用依赖，分析单独授权，无编辑、草稿及业务数据',()=>{
 const view=expected(grantsFor(app,agent,key,false));
 assert.ok(view.includes('PROJECTION|chora-map-'+key+'-live|USE'));
 assert.ok(view.includes('ENTRY|app-abc/workbench|ENTER'));
 assert.ok(view.every(k=>!(/EDIT|AGENT|draft|chora-edit-|analysis-/.test(k))));
 const analysis=expected(grantsFor(app,agent,key,true));
 assert.deepEqual(analysis.filter(k=>!view.includes(k)),['AGENT|'+agent+'|USE','PROJECTION|chora-analysis-'+key+'|USE']);
 assert.throws(()=>grantsFor(app,agent,key+'?bad',true));
});
test('共享目录只收录可见的他人正式地图',()=>{
 const shared={ref:'live-'+key,kind:'共享给我',mine:false};
 assert.deepEqual(mapRows([shared,{...shared,ref:'draft-'+key},{...shared,board:true}]),[shared]);
});
test('分析凭证按地图读取，缺权限、未创建、异常分别处理',async()=>{
 const read=async path=>path.includes('?')?{items:[{id:'chora-analysis-'+key,componentId:'domain-package:chora-workspace:ChoraMapEditor'}]}:{projection:{id:'chora-analysis-'+key}};
 assert.equal(await canAnalyze(read,'live-'+key),true);
 assert.equal(await canAnalyze(read,'live-'+'a'.repeat(32)),false);
 for(const status of [403,404])assert.equal(await canAnalyze(async()=>{throw {status}},'live-'+key),false);
 await assert.rejects(canAnalyze(async()=>{throw Error('offline')},'live-'+key));
});
test('查看入口不查询旧编辑器目录，非所有者不能启动授权',async()=>{
 const calls=[];
 const api=async path=>{
   calls.push(path);
   if(path.endsWith('/getCur'))return {data:{id:'reader',domainId:'d'}};
   return {projection:{id:'chora-map-'+key+'-live',ownerId:'owner',domainId:'other'}};
 };
 await assert.rejects(openLive(api,'live-'+key,{path:'/applications/'+app+'/workbench'}),/当前域/);
 await assert.rejects(sharing(api,app,agent,key).directory(),/所有者/);
 assert.ok(calls.every(p=>p.endsWith('/getCur')||p.includes('/product-projections/')));
});
