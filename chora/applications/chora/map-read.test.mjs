import test from 'node:test';
import assert from 'node:assert/strict';
import './test-locale.mjs';
import {loadMapSources} from '../../geo-agent/sources.mjs';

function sample(){
 const labels={id:'编号',x:'经度',y:'纬度'};
 const source={id:'sites',name:'站点',kind:'ontology',type:'sites',key:'id',x:'x',y:'y',display:{labels}};
 return {title:'站点',version:'chora-map-v1',sources:[source],maps:[{id:'map'}],
   layers:[{id:'pin',map:'map',source:'sites',type:'Point',name:'站点'}],
   nodes:[],links:[],relations:[],filterBindings:[]};
}
function fixture(change){
 const calls=[];
 const keys=['id','x','y'];
 const api=async (path,{body})=>{
   assert.ok(path.endsWith('/getWholeClassDataByPage'));
   const {pagenum,pagecount}=body;
   calls.push([pagenum,pagecount]);
   const start=(pagenum-1)*pagecount,total=20001;
   const data=Array.from({length:Math.min(pagecount,total-start)},(_,i)=>({id:start+i,x:116,y:40}));
   const result={data,cur_page:pagenum,total_count:total,total_page:Math.ceil(total/pagecount),readable_fields:keys};
   if(pagenum===2)change?.(result);
   return result;
 };
 const schema={classes:[{className:'sites',attrs:keys.map(name=>({name,primaryKey:name==='id',type:'double'}))}]};
 return {read:(plan=sample())=>loadMapSources(api,plan,plan,schema),calls};
}
test('普通经纬度图层按大页完整读取，下一次验证重新取数',async()=>{
 const {read,calls}=fixture();
 for(let i=0;i<2;i++){
   const {data}=await read();
   assert.equal(data.sites.length,20001);
   assert.equal(data.sites.at(-1).id,20000);
   assert.deepEqual(calls.splice(0),Array.from({length:21},(_,j)=>[j+1,1000]));
 }
});
test('大页读取拒绝跨页字段或总数变化、缺页、重复主键',async()=>{
 for(const change of [r=>r.readable_fields=['id','x'],r=>r.total_count++,r=>r.data=[],r=>r.data[0].id=0]){
   await assert.rejects(fixture(change).read(),/数据范围变化|分页不完整|主键缺失或重复/);
 }
});
test('非点位来源仍按小页读取，权限错误不会回退到旧数据',async()=>{
 const {read,calls}=fixture(()=>{throw Error('不可读')});
 const plan=sample();
 delete plan.sources[0].x;
 delete plan.sources[0].y;
 plan.layers=[];
 await assert.rejects(read(plan),/不可读/);
 assert.deepEqual(calls,[[1,100],[2,100]]);
});
