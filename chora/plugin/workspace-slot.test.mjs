import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceSlot} from './workspace-slot.mjs';

const name='chora-workspace',member={module:name,componentId:name+':ChoraMapEditor'};
const archive=new Map([['package.json',JSON.stringify({name,ontomato:{entries:{[name]:'dist/editor.mjs'}}})],
 ['components.json',JSON.stringify([member])],['dist/editor.mjs',Buffer.from('export {}')]]);
const files=['map','conversation-map'].map((key,i)=>({path:'projections/chora-workspace-'+key+'.json',
 content:JSON.stringify({componentId:'domain-package:'+member.componentId,config:{conversationPreview:i===1}})}));
const slot='chora-workspace-orbit';
test('新工作区仅重绑定两个应用投影，不改变旧地图、模块内容与原声明',()=>{
 const extra={path:'projections/chora-published-map.json',content:'{}'};
 const result=workspaceSlot([...files,extra],archive,slot);
 assert.equal(result.application[2],extra);
 assert.equal(result.workspace.get('dist/editor.mjs'),archive.get('dist/editor.mjs'));
 assert.equal(JSON.parse(archive.get('package.json')).name,name);
 for(const file of result.application.slice(0,2))assert.equal(JSON.parse(file.content).componentId,'domain-package:'+slot+':ChoraMapEditor');
});
test('拒绝不完整、重复、外部组件以及原名覆盖',()=>{
 for(const bad of [files.slice(0,1),[...files,files[0]],[{...files[0],content:'{}'},files[1]]])
   assert.throws(()=>workspaceSlot(bad,archive,slot));
 assert.throws(()=>workspaceSlot(files,archive,name));
});
