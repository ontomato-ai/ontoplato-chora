import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {previewMember} from './history-preview.mjs';
import {archiveComponent} from './archive-identity.mjs';

const valid={componentId:archiveComponent,config:{conversationPreview:true}};
const instance=projection=>({memberContext:async name=>{
 assert.equal(name,'conversationMap');
 return {projection};
}});

test('历史预览必须有本入口会话投影及可解析的工作区组件',async()=>{
 const calls=[];
 const api=async(path,options)=>{
   calls.push(path);
   assert.deepEqual(options,{method:'POST',body:{componentIds:[archiveComponent]}});
   return {packages:[{name:'chora-workspace',digest:'installed'}]};
 };
 for(const projection of [undefined,{...valid,componentId:'other'},{...valid,config:{conversationPreview:1}}])
   await assert.rejects(previewMember(instance(projection),api),/成员不可用/);
 assert.deepEqual(calls,[]);
 for(const packages of [[],[{name:'chora-history',digest:'installed'}],[{name:'chora-workspace'}]])
   await assert.rejects(previewMember(instance(valid),async()=>({packages})),/无法核对/);
 await assert.rejects(previewMember(instance(valid),async()=>{throw Object.assign(Error('denied'),{status:403})}),{status:403});
 await previewMember(instance(valid),api);
 assert.deepEqual(calls,['/api/domain-component-packages/resolve']);
});

test('历史入口复用预览授权和图片协议，不能引入完整地图组件或渲染器',async()=>{
 const result=await build({entryPoints:[fileURLToPath(new URL('./history-entry.mjs',import.meta.url))],
   define:{CHORA_DOMAIN_VIEWER:'true'},bundle:true,metafile:true,write:false,format:'esm',external:['vue','@ontomato/sdk/panel']});
 const files=Object.keys(result.metafile.inputs);
 for(const file of ['preview-access.mjs','conversation-image-sync.mjs','history-preview.mjs'])
   assert(files.some(path=>path.endsWith('/'+file)));
 assert.deepEqual(files.filter(path=>/maplibre-gl\/|@deck.gl\/|\/(explore-card|conversation-preview|component)\.mjs$/.test(path)),[]);
});

test('版本化工作区须与会话投影及平台解析包名完全一致',async()=>{
 const name='chora-workspace-v1-2-13';
 const versioned={...valid,componentId:'domain-package:'+name+':ChoraMapEditor'};
 const resolve=async(path,{body})=>{
   assert.deepEqual(body.componentIds,[versioned.componentId]);
   return {packages:[{name,digest:'verified'}]};
 };
 await previewMember(instance(versioned),resolve);
 await assert.rejects(previewMember(instance(versioned),async()=>({packages:[{name:'chora-workspace',digest:'other'}]})),/无法核对/);
 for(const bad of ['v1-2-13-extra','other','v1-2','v1-2-3:other'])
   await assert.rejects(previewMember(instance({...valid,componentId:'domain-package:chora-workspace-'+bad+':ChoraMapEditor'}),resolve),/成员不可用/);
});
