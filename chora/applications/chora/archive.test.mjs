import test from 'node:test';
import assert from 'node:assert/strict';
import {archiveComponent,archiveEntry,archiveId,archiveLabel,decodeArchive} from './archive.mjs';
import {digest,viewerId} from '../../portable/protocol.mjs';
import {libraryRows} from '../../portable/library.mjs';
import {mapAccess} from './access.mjs';
const actor={id:'owner',domainId:'domain'};
const plan={version:'chora-map-v1',title:'模拟站点',layers:[{id:'pin',source:'sites',type:'Point',map:'map',color:'#124567'}],
 maps:[{id:'map',source:'sites'}],sources:[{kind:'ontology',id:'sites',type:'site',key:'id',x:'x',y:'y',
 display:{labels:{id:'编号',x:'经度',y:'纬度'}}}],nodes:[],links:[],filterBindings:[],relations:[]};
const ref='board-'+'b'.repeat(32),draft=ref.replace('board','draft');
const definition=JSON.stringify(plan),rows={sites:[{id:1,x:116,y:40}]};
async function fixture(target=ref,patch={}){
 const payload=JSON.stringify({schema:1,owner:actor.id,domain:actor.domainId,ref:target,revision:2,
   definition,hash:await digest(definition),rows,...patch});
 return {id:archiveId(target),description:archiveLabel,componentId:archiveComponent,visibility:'private',ownerId:actor.id,
   domainId:actor.domainId,data:{},operations:{},inputs:{},outputs:{},config:{historyArchive:JSON.stringify({payload,sha256:await digest(payload)})}};
}
test('原编号读取仅走私有投影及当前身份，历史模拟图不进入业务目录',async()=>{
 for(const target of [ref,draft]){
   const projection=await fixture(target);
   const api=async path=>{
     if(path.endsWith('/user/getCur'))return {data:actor};
     assert.equal(path,'/api/product-projections/'+projection.id);
     return {projection};
   };
   const result=await archiveEntry(api,target);
   assert.deepEqual(result.archive.data.sites,rows.sites);
   assert.equal(result.archive.revision,2);
   assert.deepEqual(await libraryRows(async()=>({items:[projection]}),actor,{}),[]);
   if(target===ref)assert.equal((await mapAccess(api,ref)).owner,true);
 }
});
test('身份不符、串图、篡改、实时绑定或坐标错误均拒绝读取',async()=>{
 const p=await fixture();
 for(const user of [{...actor,id:'other'},{...actor,domainId:'other'}])await assert.rejects(decodeArchive(p,user,ref));
 for(const patch of [{data:{sites:{}}},{visibility:'public'},{id:archiveId(draft)},{config:{historyArchive:'{}'}}])
   await assert.rejects(decodeArchive({...p,...patch},actor,ref));
 for(const patch of [{hash:'wrong'},{ref:draft},{rows:{sites:[{id:1}]}}])
   await assert.rejects(decodeArchive(await fixture(ref,patch),actor,ref));
});
test('普通地图不复用后续权限读取，已下架正式版不替换为历史草稿',async()=>{
 let n=0;
 const api=async()=>({projection:{componentId:viewerId,revision:++n}});
 const entry=await archiveEntry(api,draft);
 const path='/api/product-projections/'+archiveId(draft);
 assert.equal((await entry.api(path)).projection.revision,1);
 assert.equal((await entry.api(path)).projection.revision,2);
 assert.equal((await archiveEntry(api,ref.replace('board','live'))).api,api);
 assert.equal(n,2);
});
