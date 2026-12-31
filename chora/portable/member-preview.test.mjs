import test from 'node:test';
import assert from 'node:assert/strict';
import {editorLocation} from './protocol.mjs';

const appId='app-geo';
const panel={id:'workbench',panelId:'chora-spatial-workbench',path:'/applications/app-geo/workbench'};
const grant={id:appId,names:{'zh-CN':'地理 Chora'}};
function service({domainId='one',id='member',entries=[grant],use=panel,deny=false}={}){
 return async path=>{
   if(path.endsWith('/getCur'))return {data:{id,domainId}};
   if(path.endsWith('?purpose=navigation'))return {data:entries};
   assert.ok(path.endsWith('/catalogue/'+appId));
   if(deny)throw Object.assign(Error('denied'),{status:403});
   return {data:{id:appId,panelUses:[use],allowStandalone:false}};
 };
}
test('部署工作区仅对同域有导航授权的成员开放制图预览，写入入口保持原约束',async t=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'CHORA_PRIVATE_MAP');
 globalThis.CHORA_PRIVATE_MAP={domainId:'one',ownerId:'owner',appId};
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'CHORA_PRIVATE_MAP',previous);else delete globalThis.CHORA_PRIVATE_MAP});
 const preview=opts=>editorLocation(service(opts),true,undefined,{preview:true});
 assert.equal((await preview({}))?.path,panel.path);
 assert.equal((await preview({entries:[{id:appId}]})).allowStandalone,false);
 assert.equal(await editorLocation(service(),true),null);
 assert.equal((await editorLocation(service({id:'owner'}),true)).app,appId);
 for(const entries of [[],[{...grant,id:'app-same-name'}],[grant,grant]])assert.equal(await preview({entries}),null);
 assert.equal(await preview({domainId:'two'}),null);
 await assert.rejects(preview({deny:true}),{status:403});
 await assert.rejects(preview({use:{...panel,panelId:'other'}}),/入口不匹配/);
});
