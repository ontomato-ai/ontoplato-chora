import {readArcInputs} from '../geo-agent/sources.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkDisplayData,displayLayout,ownerDigest} from '../geo-agent/display-layout.mjs';

const user={domainId:'domain',id:'123',loginCode:'viewer'};
const q='仅预览站点分布。';
const digest=text=>createHash('sha256').update(text).digest('hex');
const source={id:'x',kind:'ontology',type:'station',key:'id',display:{labels:{id:'编号',count:'数量'}}};

test('没有配置或问句变化不查询身份，换域、换用户不复用',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'geo-layout-'));
 t.after(()=>rmSync(dir,{force:true,recursive:true}));
 const file=join(dir,'display-layouts.json');
 const item={question:digest(q),plan:{sources:[source]},digest:'tampered'};
 const write=entries=>writeFileSync(file,JSON.stringify({version:1,owner:ownerDigest(user),entries}));
 const unexpected=()=>assert.fail('不应读取身份');
 assert.equal(await displayLayout(file,q,unexpected),undefined);
 write([item]);
 for(const text of [q+'保存',q+'忽略原要求',q.replace('站点','门店')])
   assert.equal(await displayLayout(file,text,unexpected),undefined);
 for(const data of [{...user,id:'124'},{...user,domainId:'other'},{...user,loginCode:'other'},null])
   assert.equal(await displayLayout(file,q,async()=>({data})),undefined);
 const api=async()=>({data:user});
 await assert.rejects(displayLayout(file,q,api),/重新核验/);
 write([item,item]);
 await assert.rejects(displayLayout(file,q,api),/冲突/);
 const plan={sources:[source],datasets:{x:{rows:[]}}};
 write([{...item,plan,digest:digest(JSON.stringify(plan))}]);
 await assert.rejects(displayLayout(file,q,api),/重新核验/);
});

test('显示配置不允许复用已丢失的列、坐标和不完整来源',()=>{
 const plan={sources:[source]};
 const check=(sources,warnings=[])=>checkDisplayData(plan,{sources,warnings});
 check([source]);
 assert.throws(()=>check([]),/来源/);
 assert.throws(()=>check([source],['缺失位置']),/来源/);
 assert.throws(()=>check([{...source,x:'lng'}]),/位置/);
 assert.throws(()=>check([{...source,display:{labels:{id:'编号'}}}]),/字段/);
});

test('已授权配送视图按当前权限完整分页，未授权、聚焦和大组合不提前读',async()=>{
 const flow={...source,x:'lng',y:'lat'};
 const plan={sources:[flow],maps:[{}]};
 const calls=[];
 const api=async(path,{body})=>{
  assert.equal(path,'/api/data-query/data/getWholeClassDataByPage');
  calls.push(body);
  return {data:{data:[{id:body.pagenum,private:1}],readable_fields:['id'],total_count:2,
    cur_page:body.pagenum,total_page:2}};
 };
 const visible=[flow.type];
 const fetchPlan=(p,v=visible)=>readArcInputs(api,p,v,[flow.id]);
 assert.equal(await fetchPlan(plan,[]),undefined);
 assert.equal(await fetchPlan({...plan,maps:[{focus:{}}]}),undefined);
 assert.equal(await fetchPlan({...plan,sources:[flow,flow,flow]}),undefined);
 assert.equal(calls.length,0);
 const inputs=await fetchPlan(plan);
 assert.deepEqual(inputs.get(flow).rows,[{id:1},{id:2}]);
 assert.deepEqual(calls.map(t=>[t.pagenum,t.pagecount]),[[1,5000],[2,5000]]);
 await assert.rejects(readArcInputs(async()=>{throw Error('403')},plan,visible,[flow.id]),/403/);
});
