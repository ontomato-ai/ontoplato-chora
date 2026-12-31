import test from 'node:test';
import assert from 'node:assert/strict';
import {mapRows} from './maps.mjs';

test('同名地图按本人主键归并，旧版不产生发布记录，其他作者不混入',()=>{
 const draft={kind:'草稿',key:'a',mine:true,title:'同名'};
 const live={...draft,kind:'已发布',revision:3};
 const old={...draft,kind:'数字孪生应用',board:true,href:'old'};
 const rows=[old,draft,live,{...draft,key:'b'},{...old,key:'b',href:'b'},{...old,mine:false,href:'other'}];
 const result=mapRows(rows);
 assert.deepEqual(result.map(r=>r.kind),['草稿','已发布','草稿']);
 assert.equal(result[1].legacy,'old');
 assert.equal(result[0].liveRevision,3);
 assert.equal(result[2].legacy,'b');
 assert.equal(result[2].hasLive,false);
 assert.equal(mapRows([old])[0].editable,false);
 assert.equal(mapRows([old])[0].archived,true);
 assert.equal(rows[0].kind,'数字孪生应用');
});

import {mapAddress,workspaceLocation} from './maps.mjs';
test('Stoa 右栏的原始和编码地址与独立工作区解析为同一应用',()=>{
 const path='/applications/app-demo/workbench';
 const embedded=path+'?sourceRef=session.run.attachment.digest';
 const ref='live-'+'b'.repeat(32);
 for(const hash of ['#'+embedded,'#/app-builder?app=app-demo','#/agents/chat?page='+embedded,
   '#/agents/chat?sessionId=outer&page='+encodeURIComponent(embedded+'&sessionId=inner')]){
   const page=new URL('https://example.org/demo/'+hash);
   assert.deepEqual(workspaceLocation(page),{app:'app-demo',path,allowStandalone:true});
   assert.equal(mapAddress(ref,page),'https://example.org/demo/#'+path+'?sourceRef='+ref+'&standalone=1');
 }
});

test('拒绝缺失、重复、外站、嵌套及非工作区的 Stoa 地址',()=>{
 const path='/applications/app-demo/workbench';
 for(const query of ['','page='+path+'&page='+path,'page=https://example.org'+path,
   'page=//example.org'+path,'page=/agents/chat?page='+path,'page='+path+'/other','page=/app-builder?app=app-demo']){
   assert.throws(()=>workspaceLocation({hash:'#/agents/chat?'+query}),/请从地理/);
 }
});
import {standaloneMap} from './result.mjs';
test('复制正式地图独立地址，只保留地图键，不携带工作区会话和筛选',()=>{
 const ref='live-'+'a'.repeat(32);
 const page={origin:'https://example.org',pathname:'/demo/',hash:'#/applications/app-demo/workbench?sessionId=private&sourceRef=apps'};
 const url=new URL(mapAddress(ref,page));
 assert.equal(url.href,'https://example.org/demo/#/applications/app-demo/workbench?sourceRef='+ref+'&standalone=1');
 assert.equal(standaloneMap(url.hash),ref);
 assert.equal(standaloneMap(url.hash.replace('&standalone=1','')),null);
 assert.equal(standaloneMap(url.hash.replace('live-','draft-')),null);
 assert.throws(()=>mapAddress('draft-'+'a'.repeat(32),page));
 assert.throws(()=>mapAddress(ref+'&sessionId=x',page));
});

test('关闭后的独立地图链接可保持独立布局，且只接受正式地图引用',()=>{
 const ref='live-'+'a'.repeat(32);
 const base='#/applications/app-demo/workbench';
 assert.equal(standaloneMap(base+'?standalone=1',ref),ref);
 assert.equal(standaloneMap(base,ref),null);
 assert.equal(standaloneMap(base+'?standalone=1','draft-'+'a'.repeat(32)),null);
});
