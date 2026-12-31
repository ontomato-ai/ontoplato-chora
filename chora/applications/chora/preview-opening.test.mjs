import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openingPlan,verifyOpening} from './preview-opening.mjs';

const plan={sources:[{kind:'ontology',id:'places'}],layers:[{type:'Polygon'}],maps:[{id:'area'}]};
const owner={id:'12',domainId:'5'};
const draft={revision:2,plan};
const cover={image:'verified',key:{digest:'saved'},owner,draft,ref:'s.r'};
test('early frame uses saved layout only, without data, for ordinary ontology layers',()=>{
 assert.deepEqual(openingPlan(cover),{pending:true,plan,restored:plan});
 for(const type of ['Line','Point','Polygon']){
   assert(openingPlan({...cover,draft:{...draft,plan:{...plan,layers:[{type}]}}}));
 }
 for(const change of [{image:''},{deferred:true},{owner:null},{draft:null},{key:null}]){
   assert.equal(openingPlan({...cover,...change}),undefined);
 }
 for(const patch of [{freeBoard:true},{sources:[{kind:'snapshot'}]},{analysisRecipe:{}},{sources:[{kind:'ontology',rows:[]}]},{layers:[{type:'VectorTile'}]}]){
   assert.equal(openingPlan({...cover,draft:{...draft,plan:{...plan,...patch}}}),undefined);
 }
});
test('only an unchanged, editable same-account draft may accept resolved data',()=>{
 const session={editable:true,actor:owner,draft};
 const item={owner,ref:cover.ref};
 assert.equal(verifyOpening(cover,item,session),session);
 for(const change of [{editable:false},{actor:{...owner,id:'13'}},{draft:null},{draft:{revision:3,plan}},{draft:{...draft,plan:{...plan,title:'changed'}}}]){
   assert.throws(()=>verifyOpening(cover,item,{...session,...change}));
 }
 assert.throws(()=>verifyOpening(cover,{...item,ref:'other'},session));
 assert.throws(()=>verifyOpening(cover,{...item,owner:{...owner,domainId:'6'}},session));
});
