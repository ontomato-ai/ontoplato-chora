import test from 'node:test';
import assert from 'node:assert/strict';
import {hasSessionFile} from './session-sync.mjs';
import {readFirst} from './first-record.mjs';
import {canAnalyze} from './maps.mjs';
import {mapAccess} from './access.mjs';
import {viewerId} from '../../portable/protocol.mjs';
const key='b'.repeat(32),ref='live-'+key;
test('新会话按目录核实缺失，不读取不存在的文件，后续可发现并发新增',async()=>{
 const path='chora-first-map-v1/a.json';
 let present=false;
 const files={listFiles:async({cursor})=>cursor?{entries:present?[{type:'file',path}]:[]}:{entries:[],nextCursor:'p'},
   readFile:async()=>assert.fail('unexpected GET')};
 assert.equal(await readFirst(files,'a','agent'),null);
 present=true;
 assert.equal(await hasSessionFile(files,path),true);
 await assert.rejects(hasSessionFile({listFiles:async()=>({entries:[],nextCursor:'p'})},path));
 await assert.rejects(hasSessionFile({listFiles:async()=>{throw Error('denied')}},path),/denied/);
});
test('目录没有分析投影时不请求详情，目录命中后仍由服务端授权',async()=>{
 const id='chora-analysis-'+key;
 let visible=false,gets=0;
 const api=async path=>{
   if(path.includes('?'))return {items:visible?[{id,componentId:'domain-package:chora-workspace:ChoraMapEditor'}]:[]};
   gets++;throw Object.assign(Error(),{status:403});
 };
 assert.equal(await canAnalyze(api,ref),false);assert.equal(gets,0);
 visible=true;assert.equal(await canAnalyze(api,ref),false);assert.equal(gets,1);
});
test('共享图的字段被收回时，正式图和历史分析均拒绝',async()=>{
 const source={type:'sensor',key:'id',display:{labels:{pm25:'浓度'}}};
 const api=async path=>{
   if(path.endsWith('getCur'))return {data:{id:'reader',domainId:'d'}};
   if(path.endsWith('/schema'))return {data:{classes:[{className:'sensor',attrs:[{name:'id'}]}]}};
   return {projection:{id:'chora-map-'+key+'-live',componentId:viewerId,domainId:'d',ownerId:'owner',
     config:{definition:JSON.stringify({sources:[source]})}}};
 };
 assert.deepEqual(await mapAccess(api,ref),{view:false,analysis:false,owner:false});
});

test('同一次历史分类复用同目录同一页，其他目录和下次分类重新核查',async()=>{
 let calls=0;
 const files={async listFiles({prefix}){
   calls++;
   return {entries:[{type:'file',path:prefix+'a.json'}]};
 }};
 const batch=new Map();
 assert.deepEqual(await Promise.all(['a','b'].map(id=>hasSessionFile(files,'first/'+id+'.json',batch))),[true,false]);
 assert.equal(calls,1);
 assert.equal(await hasSessionFile(files,'other/a.json',batch),true);
 assert.equal(await hasSessionFile(files,'first/a.json',new Map()),true);
 assert.equal(calls,3);
});
