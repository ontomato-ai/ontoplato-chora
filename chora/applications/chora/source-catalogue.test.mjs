import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceSchema,sourceChoices} from './source-catalogue.mjs';

const domainId='-1';
const active=['beijing_air_station','atlas_signal_new'];
const old=['atlas_signal','atlas_air','atlas_monitor','retail_flow','geo_demo_track'];
function fixture(names,domain=domainId){
 const requests=[];
 async function api(path,options){
   if(path.endsWith('/user/getCur'))return {data:{id:'member',domainId:domain}};
   if(path.endsWith('/overview'))return {classes:names.map(name=>({name,description:'atlas_air'}))};
   assert.ok(path.endsWith('/schema'));
   requests.push(options.body.classNames);
   // Include unrequested rows to check the response boundary.
   return {classes:names.map(className=>({className,attrs:[
     {name:'id',primaryKey:true,type:'varchar'},{name:'longitude',type:'double'},
     {name:'latitude',type:'double'},{name:'count',type:'integer'}
   ]}))};
 }
 return {api,requests};
}

test('已归档来源不参与工作台选源、指标和点位预览，按标识而非描述或前缀排除',async()=>{
 const {api,requests}=fixture([...old,...active]);
 assert.deepEqual((await sourceChoices(api,{domainId})).map(s=>s.id),active);
 const graph=await sourceSchema(api);
 assert.deepEqual(requests,[active]);
 assert.deepEqual(graph.classes.map(c=>c.className),active);
});
test('其他域可用同名类型，未知身份不猜测所属域',async()=>{
 const {api,requests}=fixture(old,'another');
 assert.deepEqual((await sourceSchema(api)).classes.map(s=>s.className),old);
 assert.deepEqual(requests,[old]);
 await assert.rejects(sourceSchema(fixture(old,null).api),/业务域/);
});
test('目录只含归档来源时不发送空类名查询',async()=>{
 const {api,requests}=fixture(old);
 assert.deepEqual(await sourceSchema(api),{classes:[],relationships:[]});
 assert.equal(requests.length,0);
});
