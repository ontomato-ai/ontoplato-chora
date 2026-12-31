import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';

const prefix='/api/data-query/platform/applications/catalogue/';
export function editorFixture(records){
 const id='app-'+randomUUID();
 records.set(prefix+id,{data:{id,names:{en:'Chora 地图编辑器'},panelUses:[
   {id:'map',panelId:'chora-editor',path:'/applications/'+id+'/map'}]}});
}
export function navigation(records,builder){
 const apps=[...records.entries()].filter(([key])=>key.startsWith(prefix)).map(([,v])=>v.data);
 return {data:builder?[...apps,{id:'app-builder'}]:apps};
}
export function catalogue(records,writes,owner){
 const intentId=randomUUID();
 const drafts=new Set();
 return (path,method,body,confirmation='none')=>{
   assert.equal(method,'POST');
   if(path==='/api/panel-operations/intents'){
     assert.equal(body.applicationId,'app-builder');
     assert.equal(body.useId,'app-builder');
     assert.equal(body.operationId,'createForm.createDraft');
     assert.deepEqual(body.call.target,{kind:'draft'});
     assert(body.call.input.values.name);
     return {intentId,confirmation:{kind:confirmation},operationId:body.operationId};
   }
   if(path==='/api/panel-operations/intents/'+intentId+'/dispatch'){
     assert.deepEqual(body,{});
     const id='app-'+randomUUID();
     drafts.add(id);writes.push(path);
     return {kind:'dispatched',intentId,outcome:{kind:'success',data:{id}}};
   }
   const id=path.split('/')[4];
   assert.equal(path,'/api/app-builder/projects/'+id+'/publish-source');
   assert(drafts.has(id)&&!records.has(prefix+id));
   const file=name=>body.files.find(f=>f.path===name&&f.encoding==='utf8').content;
   const app=JSON.parse(file('application.json'));
   assert.deepEqual(app.initialOpenEntryIds,[]);
   assert.equal(app.entry.path,'/applications/'+id);
   assert.equal(app.panelUses[0].path,'/applications/'+id+'/map');
   assert.equal(app.panelUses[0].id,'map');
   const panelId=app.panelUses[0].panelId;
   const dir='panels/'+panelId+'/panel.';
   const panel={...JSON.parse(file(dir+'json')),content:{html:file(dir+'html'),module:file(dir+'mjs')},
     id:panelId,editable:true,ownerId:owner.id,domainId:owner.domainId,revision:1};
   records.set('/api/product-panels/'+panelId,{panel});
   writes.push(path);
   records.set(prefix+id,{data:{...app,id,names:app.declaration.names}});
   return {appId:id,releaseId:randomUUID(),commit:'a'.repeat(40)};
 };
}
