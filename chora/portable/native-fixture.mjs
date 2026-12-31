import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';

export function nativeFixture(session=randomUUID(),run=randomUUID()){
 const [agent,dataset,pie,bar,groupId,id]=Array.from({length:6},()=>randomUUID());
 const files=['outputs/result.dataset.json','outputs/网格数.chart.json','outputs/每日需求.chart.json']
   .map((path,i)=>({id:[dataset,pie,bar][i],sessionId:session,runId:run,path}));
 const base='/api/assistant/sessions/'+session;
 const data={execution:{receiptId:randomUUID()},title:'望京统计',recipe:{kind:'files',files:[{path:'query',content:'retail_demand'}]},rows:[{status:0,count:204,demand:8888},{status:1,count:228,demand:12340}]};
 const archive=new Map();
 const state={agent,session,run,dataset,files,data,writes:[],board:null,source:{session,run}};
 function advance(nextRun,rows){
   archive.set(state.run,{files:state.files,data:state.data});
   const next=nativeFixture(session,nextRun).state;
   next.data.rows=rows;
   Object.assign(state,{run:nextRun,files:next.files,dataset:next.dataset,data:next.data,source:next.source});
 }
 function service(path,method,body){
   const versions=[...archive,[state.run,state]];

   if(path==='/api/assistant/agents')return {agents:[{id:agent,enabled:true,name:'探微 Analysis'}]};
   if(path==='/api/assistant/sessions?agentId='+agent+'&limit=30')return {sessions:[{agentId:agent,id:session,latestRun:{id:run,status:'stopped'},title:'望京覆盖统计'}]};
   for(const [key,v] of versions){
     const [table,...charts]=v.files;
     if(path===base+'/runs/'+key)return {run:{id:key,sessionId:session},artifacts:v.files};
     if(path===base+'/runs/'+key+'/artifacts/resolve?path='+encodeURIComponent(table.path))return {artifact:table};
     if(path===base+'/artifacts/'+table.id+'/dataset-source')return {retrievalId:key,sourceOutputId:table.id};
     if(path===base+'/artifacts/'+table.id+'/content')return v.data;
     for(const a of charts)if(path===base+'/artifacts/'+a.id+'/content')return a.body??{ontomato:{dataset:{path:table.path}},series:[{type:a===charts[0]?'pie':'bar'}]};
   }
   const {board}=state;
   if(path==='/api/dashboards')return {data:board?[{id,name:board.name}]:[]};
   if(path==='/api/dashboards/'+id)return {data:board};
   const reply=data=>({success:true,data});
   const metric=()=>({id:randomUUID(),query:{kind:'metric',metricId:randomUUID(),parameters:{}}});
   assert.equal(method,'POST');
   if(path==='/api/dashboards/create-from-dataset'){
     assert.equal(board,null);assert.equal(body.datasetArtifactId,dataset);assert.equal(body.sessionId,session);
     const source={sessionId:session,artifactId:dataset};
     state.board={id,name:body.name,source,groups:[{id:groupId,title:body.name,metrics:[],tables:[{...metric(),source}],charts:[]}]};
     state.writes.push(path);return reply({id,groupId});
   }
   const g=board.groups[0];
   if(path==='/api/dashboards/add-dataset'){
     assert.equal(body.dashboardId,id);assert.equal(body.groupId,groupId);
     assert.equal(body.sessionId,session);assert.equal(body.datasetArtifactId,state.dataset);
     const card={...metric(),source:{sessionId:session,artifactId:state.dataset}};
     g.tables.push(card);state.writes.push(path);
     return reply({id,groupId,cardIds:[card.id]});
   }
   if(path==='/api/dashboards/modifyLayout'){
     assert.equal(body.id,id);
     const [patch]=body.groups;
     assert.equal(patch.id,g.id);
     for(const k of ['tables','charts','metrics'])g[k]=patch[k].map(({id})=>{
       const found=g[k].find(c=>c.id===id);assert(found);return found;
     });
     state.writes.push(path);return {success:true};
   }
   if(path==='/api/dashboards/add-chart-file'){
     assert.deepEqual(body.target,{dashboardId:id,groupId});
     assert(state.files.slice(1).some(f=>f.id===body.source.artifactId));
     state.writes.push(path);
     const template=state.files.find(a=>a.id===body.source.artifactId)?.body;
     const query=template?.ontomato.metric;
     g.charts.push({...metric(),...query?{query:{kind:'metric',...query}}:{},source:body.source,chartFile:{content:template??{series:[{}]}}});
     return reply({id,groupId,cardIds:[g.charts.at(-1).id]});
   }
   assert.equal(path,'/api/dashboards/query-card');
   assert.equal(body.dashboardId,id);
   const card=[...g.charts,...g.tables].find(c=>c.id===body.cardId);
   const owner=versions.find(([,v])=>v.files.some(a=>a.id===card.source.artifactId));
   assert(owner);
   return reply({card,file:card.chartFile,rows:owner[1].data.rows});
 }
 const api=async(path,{method='GET',body,text}={})=>{
   const value=service(path,method,body);
   return text?JSON.stringify(value):structuredClone(value);
 };
 return {state,api,service,advance,archive};
}
