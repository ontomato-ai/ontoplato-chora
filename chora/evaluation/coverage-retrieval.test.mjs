import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {preparation,retrieve,chartFiles} from '../geo-agent/coverage-retrieval.mjs';

const profile={source:'grid',distance:'distance_m',key:'id',demand:'daily',meters:1000};
test('正式取数的查询文件不改写原数据，用闭半径和相同分母计算',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'coverage-'));
 try{
   const {recipe}=preparation(profile);
   await mkdir(join(dir,'queries'));
   await Promise.all(recipe.files.map(f=>writeFile(join(dir,f.path),f.content)));
   await writeFile(join(dir,'query_runtime.py'),`def query(dsl):
    assert dsl['answer']['steps'][0]['graph']['patterns'][0]['objects'][0]['class']=='grid'
    return [{'grid_id':'a','meters':1000,'quantity':3},{'grid_id':'b','meters':1000.1,'quantity':1}]
`);
   const output=JSON.parse(execFileSync('python3',['-B','main.py'],{cwd:dir,encoding:'utf8'}));
   assert.deepEqual(output.answer.map(r=>[r.status,r.count,r.demand,r.coveragePercent]),[[0,1,1,75],[1,1,3,75]]);
   assert.throws(()=>preparation({...profile,meters:'-1'}));
   const charts=chartFiles('outputs/a.dataset.json');
   assert.deepEqual(charts.map(c=>c.series[0].type),['pie','bar']);
   assert(charts.every(c=>c.dataset[0].source.length===0&&c.ontomato.dataset.path==='outputs/a.dataset.json'));
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('同一回调结束运行，保留原始字节，拒绝空回执、超时与限流，不重新提交',async()=>{
 const env={ONTOMATO_RETRIEVAL_CALLBACK_URL:'https://example.invalid/retrieval',ONTOMATO_EXECUTION_CALLBACK:randomUUID()};
 for(const mode of ['ok','missing','timeout','limited']){
   const steps=[],bytes='{"rows": []}\n';
   const id=randomUUID(),runId=randomUUID();
   const fetch=async(url,init)=>{
     const op=JSON.parse(init.body);
     steps.push(op.operation);
     assert.equal(url,env.ONTOMATO_RETRIEVAL_CALLBACK_URL);
     if(op.operation==='begin')return Response.json({id,runId});
     assert.equal(op.retrievalId,id);assert.equal(op.retrievalRunId,runId);
     if(op.operation==='close'){
       assert.deepEqual(op,{operation:'close',retrievalId:id,retrievalRunId:runId});
       return new Response(null,{status:204});
     }
     if(op.operation==='submit')return Response.json({},{status:mode==='limited'?429:202});
     if(op.operation==='status'){
       if(mode==='timeout')throw new DOMException('timeout','TimeoutError');
       return Response.json({running:false,dataset:mode==='missing'?{}:{execution:{receiptId:randomUUID()}}});
     }
     assert.equal(op.operation,'content');
     return new Response(bytes);
   };
   if(mode==='ok')assert.equal(await retrieve(env,preparation(profile),fetch),bytes);
   else await assert.rejects(retrieve(env,preparation(profile),fetch));
   assert.equal(steps.at(-1),'close');assert.equal(steps.filter(s=>s==='submit').length,1);
 }
 await assert.rejects(retrieve({},preparation(profile)),/上下文/);
});

test('提交失败时保留首个错误，关闭失败不会掩盖原因',async()=>{
 const env={ONTOMATO_RETRIEVAL_CALLBACK_URL:'https://example.invalid/retrieval',ONTOMATO_EXECUTION_CALLBACK:randomUUID()};
 const calls=[];
 await assert.rejects(retrieve(env,preparation(profile),async(url,init)=>{
   const {operation}=JSON.parse(init.body);
   calls.push(operation);
   if(operation==='begin')return Response.json({id:randomUUID(),runId:randomUUID()});
   return Response.json({code:'CHECK'},{status:operation==='submit'?403:400});
 }),/submit HTTP 403 CHECK.*结束取数也未确认/);
 assert.deepEqual(calls,['begin','submit','close']);
});
