import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {writeFile,mkdir} from 'node:fs/promises';
import {checkStats} from '../portable/coverage.mjs';
import {validVersion} from './request-coverage.mjs';

// Host contract: contracts/assistant-retrieval, contracts/function-package.md.
// Only numeric metres enter the Python source. Column names are DSL data.
export function preparation({source,key,distance,demand,meters}){
 if(!Number.isSafeInteger(meters)||meters<1||![source,key,distance,demand].every(k=>/^[a-zA-Z_][\w.:-]*$/.test(k)))
   throw Error('距离或取数列无效。');
 const title='服务覆盖统计';
 const question='按最近现有网点距离是否不超过'+meters+'米分组，汇总去重网格数、潜在日需求及需求覆盖率。';
 const dsl={problem:question,answer:{steps:[{
   graph:{patterns:[{objects:[{idx:0,variable:'grid',class:source}]}],pattern_logic:'and'},
   output:{fields:[key,distance,demand].map((field,i)=>({variable:'grid',field,as:['grid_id','meters','quantity'][i]})),to_user:true}
 }]}};
 const program=`# ontomato-python:2
import json
from pathlib import Path
from query_runtime import query

records = query(json.loads(Path("queries/coverage.json").read_text(encoding="utf-8")))
seen = set()
counts = [0, 0]
amounts = [0, 0]
for row in records:
    key = row["grid_id"]
    distance = row["meters"]
    quantity = row["quantity"]
    if key is None or key in seen or distance is None or quantity is None or distance < 0 or quantity < 0:
        raise ValueError("invalid grid")
    seen.add(key)
    hit = int(distance <= ${meters})
    counts[hit] += 1
    amounts[hit] += quantity
total = sum(amounts)
if total <= 0:
    raise ValueError("missing demand")
answer = [{"status": i, "statusLabel": ["服务盲区", "已覆盖"][i], "count": counts[i], "demand": amounts[i], "coveragePercent": 100 * amounts[1] / total} for i in (0, 1)]
print(json.dumps({"answer": answer}, ensure_ascii=False))
`;
 return {title,question,recipe:{kind:'files',parameters:{},files:[{path:'main.py',content:program},
   {path:'queries/coverage.json',content:JSON.stringify(dsl)}],
   columnLabels:{status:'覆盖标记',statusLabel:'覆盖状态',count:'网格数',demand:'潜在需求（单/日）',coveragePercent:'需求覆盖率（%）'}},
   assumptions:['按网格中心到最近现有网点的直线距离判定。'],decisionIds:[],
   selfCheck:{scope:'全部可读需求网格',filters:'网点距离不超过'+meters+'米为已覆盖',grain:'每种覆盖状态一行',
     denominator:'所有网格日需求之和',nullGroups:'空组计零，缺测或重复主键则停止'}};
}

export function chartFiles(path){
 return ['count','demand'].map((field,i)=>{
   const series={id:field,type:i?'bar':'pie',datasetId:'metric',
     encode:i?{x:'statusLabel',y:field}:{itemName:'statusLabel',value:field}};
   if(!i)series.radius=['44%','68%'];
   return {title:{text:i?'日需求量（单/日）':'覆盖网格数'},tooltip:{},
     dataset:[{id:'metric',dimensions:['statusLabel',field],source:[]}],
     ...i?{xAxis:{type:'category'},yAxis:{type:'value'}}:{legend:{bottom:0}},
     series:[series],ontomato:{dataset:{path}}};
 });
}

export async function retrieve(env,input,request=fetch){
 const callback=env.ONTOMATO_RETRIEVAL_CALLBACK_URL;
 if(!(callback&&env.ONTOMATO_EXECUTION_CALLBACK)&&!(env.ONTOMATO_RETRIEVAL_CALLER_ID&&env.ONTOMATO_TK&&env.ONTOMATO_ONTOLOGY_URL))
   throw Error('当前运行没有正式取数上下文。');
 const base=env.ONTOMATO_ONTOLOGY_URL?.replace(/\/$/,'')+'/ontology/retrievals';
 const key=randomUUID();
 let context;
 async function call(op,route,body,raw=false){
   const data=callback?{operation:op,...context,...op==='close'?{}:{key,...body?{input:body}:{}}}:body;
   const auth=callback?{'X-Ontomato-Callback-Credential':env.ONTOMATO_EXECUTION_CALLBACK}:
     {tk:env.ONTOMATO_TK,'X-Ontomato-Retrieval-Caller-Id':env.ONTOMATO_RETRIEVAL_CALLER_ID,
       'X-Ontomato-Session-Id':env.ONTOMATO_SESSION_ID,...context?{'X-Ontomato-Run-Id':context.retrievalRunId}:{},
       ...body&&op!=='close'?{'Idempotency-Key':key}:{}};
   const res=await request(callback||base+route,{method:data?'POST':'GET',headers:{...auth,'Content-Type':'application/json','Accept-Language':'zh-CN'},
     body:data?JSON.stringify(data):undefined,redirect:'error',signal:AbortSignal.timeout(30000)});
   if(!res.ok){
     const failure=await res.json().catch(()=>null);
     const code=failure?.error?.code??failure?.code;
     const reason=/^[A-Z_0-9]{2,60}$/.test(code)?' '+code:'';
     throw Error('正式取数 '+op+' HTTP '+res.status+reason+'，请核对取数服务。');
   }
   return res.status===204?null:raw?res.text():res.json();
 }
 const started=await call('begin','/skill-runs',{question:input.question});
 if(![started?.id,started?.runId].every(validVersion))throw Error('取数运行编号无效。');
 context={retrievalId:started.id,retrievalRunId:started.runId};
 const route='/'+started.id+'/runs/'+started.runId+'/outputs';
 let failed=false;
 try{
   await call('submit',route,input);
   const end=Date.now()+120000;
   while(Date.now()<end){
     const state=await call('status',route+'/'+key);
     if(state?.error||!state){
       const code=state?.error?.code;
       const reason=/^[A-Z_0-9]{2,60}$/.test(code)?' '+code:'';
       throw Error('正式统计执行失败'+reason+'，请检查字段、范围与权限。');
     }
     if(!state.running){
       if(!state.dataset?.execution?.receiptId)throw Error('缺少正式回执。');
       return await call('content',route+'/'+key+'/content',undefined,true);
     }
     await delay(250);
   }
   throw Error('正式统计等待超时，请核对本次取数结果。');
 }catch(error){failed=error;throw error}
 finally{
   try{await call('close','/'+started.id+'/skill-runs/'+started.runId+'/close',{})}
   catch(error){
     if(failed)throw Error(failed.message+' 结束取数也未确认。',{cause:error});
     throw error;
   }
 }
}

export async function coverageFiles(env,profile,expected){
 if(!validVersion(env.ONTOMATO_RUN_ID))throw Error('没有可核实的当前运行。');
 const prefix='outputs/coverage-'+env.ONTOMATO_RUN_ID;
 const path=prefix+'.dataset.json';
 await mkdir('outputs',{recursive:true});
 await mkdir('work',{recursive:true});
 await writeFile('work/coverage-'+env.ONTOMATO_RUN_ID+'.lock','started',{flag:'wx'});
 const start=performance.now();
 const bytes=await retrieve(env,preparation(profile));
 const data=JSON.parse(bytes);
 if(!data.execution?.receiptId||data.recipe?.kind!=='files'||data.truncation?.truncated)throw Error('正式统计不完整。');
 checkStats(data.rows,expected);
 await writeFile(path,bytes,{flag:'wx'});
 for(const chart of chartFiles(path)){
   await writeFile(prefix+'-'+chart.series[0].id+'.chart.json',JSON.stringify(chart),{flag:'wx'});
 }
 return {prepared:true,groups:expected.groups,coveragePercent:expected.percent,timingMs:{formalRead:Math.round(performance.now()-start)},
   next:'正式数据和两图已生成，直接按本轮原话执行下一步。不要重复取数、修改文件或调用其他智能体。'};
}
