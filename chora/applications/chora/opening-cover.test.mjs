import test from 'node:test';
import assert from 'node:assert/strict';
import {currentCover,existingImage} from './opening-cover.mjs';
import {openingVersion} from './session-draft.mjs';
import {savedPreview} from './preview-runtime.mjs';

const owner={id:'user',domainId:'domain'};
test('only the freshly verified version can supply a transition',async()=>{
 const item={owner,ref:'s.r.file.hash',session:{draft:{revision:1}},restored:{title:'map'}};
 const hit=await savedPreview(item,{getRound:async()=>({image:'frame'})});
 const cached={...hit,owner,ref:item.ref,artifact:'file'};
 const images=existingImage(cached);
 assert.deepEqual(await savedPreview(item,images),hit);
 for(const change of [{ref:'s.x.file.hash'},{owner:{...owner,id:'other'}},{session:{draft:{revision:2}}},{restored:{title:'different'}}])
   assert.equal((await savedPreview({...item,...change},images)).image,null);
 const stop=new AbortController();
 assert.equal(currentCover(cached,cached,stop.signal),cached);
 for(const change of [{deferred:true},{artifact:'other'},{owner:{...owner,domainId:'elsewhere'}},{ref:'x'},{key:null},{image:null}])
   assert.equal(currentCover(cached,{...cached,...change},stop.signal),undefined);
 stop.abort();
 assert.equal(currentCover(cached,cached,stop.signal),undefined);
});
test('one validated private version per click, never shared across accounts, files or resources',async()=>{
 let calls=0;
 const files={listFiles:async()=>{calls++;return {entries:[]}}};
 const open=()=>openingVersion(files,{draftKey:'key',owner});
 const read=open();
 await Promise.all([read(files,'key',owner),read(files,'key',{...owner})]);
 assert.equal(calls,1);
 await read(files,'key',{...owner,id:'other'});
 await read(files,'other',owner);
 await read({...files},'key',owner);
 await open()(files,'key',owner);
 assert.equal(calls,5);
});
