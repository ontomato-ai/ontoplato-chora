// Run against the actual ZIP to cover the same contract alias used by deployment.
import assert from 'node:assert/strict';
import {exercise,fixture} from './geo-harness.mjs';
import {editorName} from '../portable/protocol.mjs';

const sample=fixture([{className:'station',classDesc:'站点',attrs:[
 {name:'id',attrDesc:'编号',type:'varchar',primaryKey:true},
 {name:'longitude',attrDesc:'经度',type:'double'},
 {name:'latitude',attrDesc:'纬度',type:'double'}
],rows:[{id:'s1',longitude:116,latitude:40}]}]);
const entry={id:'app-a',names:{en:editorName}};
const config={title:'站点分布',sources:['station'],app:{},nodes:[]};
for(const mode of ['unsupported','denied','duplicate','broken']){
 const writes=[];
 const endpoint=(path,body,method)=>{
   if(path==='/platform/applications?purpose=navigation'){
     assert.equal(method,'GET');
     if(mode==='unsupported'||mode==='denied')return {status:mode==='unsupported'?404:403,body:{}};
     return {body:{data:mode==='duplicate'?[entry,entry]:[entry]}};
   }
   if(path==='/platform/applications/catalogue/app-a')return {status:404,body:{}};
   if(path.startsWith('/api/')){writes.push(path);return {status:403,body:{}}}
   return sample(path,body);
 };
 await exercise(process.argv[2],endpoint,async({run,snapshot})=>{
   const q='查看站点分布';
   const result=await run(q,'create',config,...mode==='unsupported'?[]:['--draft']);
   assert(result.delivery.includes(result.path));
   assert(!result.present&&!result.draft);
   assert.equal((await snapshot(result)).datasets.station.rows.length,1);
   if(mode==='unsupported')assert(!result.editorUnavailable);
   else{
     assert(result.editorUnavailable&&result.warnings.some(s=>s.includes('未确认')));
     await assert.rejects(run('请保存地图','save',result.definition),/HTTP|唯一定位/);
   }
   assert.deepEqual(writes,[]);
 },{editor:'useFixture'});
 console.log(mode,'preview available, no writes');
}
