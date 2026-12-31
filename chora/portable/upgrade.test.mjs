import test from 'node:test';
import assert from 'node:assert/strict';
import {checkUpgrade} from './install.mjs';
import {components,standardComponents,packageName} from './registration.mjs';

test('域内升级只接受安装回执对应的组件、目标 Skill 和提示词',async()=>{
 const options={component:'1'.repeat(64),prompt:'2'.repeat(64),skill:'3'.repeat(64),
   agent:'12345678-1234-1234-1234-123456789abc',backup:'backup'};
 const kit={version:'2.4.1',files:{'chora-spatial.zip':options.skill,'prompt-v16.md':options.prompt}};
 const api=async path=>{
   assert.equal(path,'/api/component-packages/'+packageName);
   return {name:packageName,version:kit.version,digest:options.component,components};
 };
 await checkUpgrade(api,kit,options);
 assert.deepEqual(components,standardComponents.map(c=>({...c,group:'地图'})));
 for(const changed of [standardComponents,components.map((c,i)=>i?c:{...c,group:'地理'})]){
   const drifted=async path=>({...await api(path),components:changed});
   await assert.rejects(checkUpgrade(drifted,kit,options),/声明已变化/);
 }
 for(const field of ['component','prompt','skill','agent','backup'])
   await assert.rejects(checkUpgrade(api,kit,{...options,[field]:''}));
 await assert.rejects(checkUpgrade(api,{...kit,version:'2.2.0'},options),/版本/);
 await assert.rejects(checkUpgrade(api,{...kit,files:{...kit.files,'prompt-v16.md':options.skill}},options),/提示词/);
});
