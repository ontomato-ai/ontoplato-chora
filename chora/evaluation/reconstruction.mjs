// Two-table scope/permission regression. The SQL fixture is the only query executor here.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {datasetPayloadSchema} from '../../OntoPlato/ontomato/packages/contracts/src/data-retrieval.ts';
import {discoverBindings} from '../../OntoPlato/ontomato/packages/contracts/src/analysis-bindings.ts';
import {planViews} from '../../OntoPlato/ontomato/packages/agent-runtime/src/visualization/planner.ts';
import {materializeQueries,reviewQueries,validateLivePublication} from '../../OntoPlato/ontomato/packages/workbench-server/src/services/app-builder/analysis-query.ts';
import {parseApplicationSource} from '../../OntoPlato/ontomato/packages/workbench-server/src/services/app-builder/source-codec.ts';
import {spatialFiles} from '../../OntoPlato/ontomato/packages/workbench-server/src/services/app-builder/spatial-project.ts';
import {liveView} from '../workbench/analysis/package/dist/live.mjs';

const sql=`SELECT h.code AS hub, COUNT(s.id) AS shipment_count,
  ROUND(100.0*SUM(s.on_time)/NULLIF(COUNT(s.id),0),2) AS rate
  FROM Hub h LEFT JOIN Delivery s ON s.hub_id=h.code AND s.team=? AND s.month=?
  GROUP BY h.code ORDER BY h.code`;
function source(){
  const nodes=[],edges=[];
  const node=(kind,id,extra)=>nodes.push({kind,id,label:id,...extra});
  const edge=(kind,source,target,extra={})=>edges.push({kind,source,target,id:'edge'+edges.length,...extra});
  const dep=(source,target,role='value')=>edge('dependency',source,target,{role,label:role});
  for(const [id,className,attrs] of [['h','Hub',['code']],['s','Delivery',['id','hub_id','team','month','on_time']]]){
    node('class',id,{className,queryId:'q',variable:id});
    for(const attrName of attrs){
      node('field',attrName,{attrName});
      edge('contains',id,attrName);
    }
  }
  edge('relation','s','h',{name:'dispatched_from',label:'发运',relationType:'fk',direction:'forward',hops:{min:1,max:1}});
  for(const [id,key,operation,expression] of [['group','hub','group','h.code'],
    ['count','shipment_count','aggregate','COUNT(s.id)'],['percentage','rate','calculate','100*SUM(on_time)/NULLIF(COUNT(id),0)']]){
    node('operation',id,{operation,expression,queryId:'q'});
    node('output','out'+id,{key});dep(id,'out'+id);
  }
  dep('code','group');dep('id','count');dep('code','count','group');
  dep('count','percentage');dep('on_time','percentage');
  return {schema:'ontomato.query-subgraph.v1',queries:[{id:'q',label:'Delivery summary'}],nodes,edges,
    filters:['team','month'].map(k=>({id:'filter'+k,queryId:'q',targetIds:[k],label:k,expression:k+' = parameter'}))};
}
export async function exerciseJoin(checkDialog){
  const db=new DatabaseSync(':memory:');
  try{
    db.exec(`CREATE TABLE Hub(code TEXT PRIMARY KEY);
      CREATE TABLE Delivery(id INTEGER PRIMARY KEY,hub_id TEXT REFERENCES Hub,team TEXT,month TEXT,on_time INTEGER);
      INSERT INTO Hub VALUES ('N'),('S'),('Z');
      INSERT INTO Delivery VALUES(1,'N','alpha','2026-04',1),(2,'N','alpha','2026-04',0),
        (3,'S','alpha','2026-04',1),(4,'N','alpha','2026-03',1),(5,'S','beta','2026-04',0);`);
    const query=db.prepare(sql);
    const read=(team,month)=>query.all(team,month).map(r=>({...r}));
    const initial=read('alpha','2026-04');
    assert.deepEqual(initial.map(r=>[r.shipment_count,r.rate]),[[2,50],[1,100],[0,null]]);
    const question='比较各发运站的运单数量并列出明细';
    const columns=[['hub','发运站'],['shipment_count','运单数量'],['rate','准时率（%）']].map(([key,label])=>({key,label,type:null}));
    const d=datasetPayloadSchema.parse({schema:'workbench.dataset.v2',title:'发运核对',question,columns,rows:initial,
      sourceAnalysis:source(),recipe:{kind:'metric',metricId:'delivered',revision:'r1',parameters:{team:'alpha',month:'2026-04'}},
      assumptions:[],decisionIds:[],truncation:null,selfCheck:null,
      execution:{receiptId:'00000000-0000-4000-8000-000000000002',executedAt:'2026-05-01T00:00:00Z'}});
    const meta={classes:[{className:'Hub',attrs:[{name:'code',primaryKey:true}]},
      {className:'Delivery',attrs:['id','hub_id','team','month','on_time'].map(name=>({name,primaryKey:name==='id'}))}],
      relationships:[{type:'fk',fromclass:'Delivery',fromField:'hub_id',toclass:'Hub',toField:'code'}]};
    const binding=discoverBindings(meta,['Hub','Delivery'],{sources:[],relations:[]});
    assert.deepEqual(binding.relations,[{parent:{type:'Hub',field:'code'},child:{type:'Delivery',field:'hub_id'}}]);
    const plan=planViews([d],question,binding);
    const review=reviewQueries(JSON.parse(JSON.stringify(plan)),[d],binding);
    assert.equal(review.review.sources[0].filters,2);
    assert.deepEqual(review.review.sources[0].joins,['dispatched_from']);
    if(checkDialog)await checkDialog(review.review);
    const describe=async()=>({id:'delivered',name:'dispatch',revision:'r1',status:'PUBLISHED',outputColumns:columns,
      parameterDefs:[{name:'team',type:'TYPE_STRING',value:'{{account.id}}'},{name:'month',type:'TYPE_STRING',value:'2026-04'}]});
    const execute=(body,team)=>{
      assert.equal(body.revision,'r1');
      assert.equal(body.parameters.team,'{{account.id}}');
      return {columns,rows:read(team,body.parameters.month),truncation:null};
    };
    const client={describe,execute:async(req,revision)=>execute({...req,revision},'alpha'),
      settleDirect:async()=>assert.fail('No new metric when a published one is available')};
    const config=await materializeQueries(review,client);
    const files=spatialFiles('app-spatial-'+'b'.repeat(32),{names:{en:'Delivery'},descriptions:{},icon:'layers'},config);
    assert.doesNotMatch(JSON.stringify(files),/alpha|beta|2026-04|SELECT |account\.id|receiptId/);
    const parsed=parseApplicationSource(files);
    await validateLivePublication(parsed.projections,client);
    const live=JSON.parse(parsed.projections[0].input.config.liveAnalysis);
    const open=team=>liveView(live,undefined,async(path,body)=>path==='describe'?describe():execute(body,team));
    const other=(await open('beta')).plan.datasets.d0.rows;
    assert.deepEqual(other.map(r=>[r.shipment_count,r.rate]),[[0,null],[1,0],[0,null]]);
    db.exec("INSERT INTO Delivery VALUES(6,'S','alpha','2026-04',0)");
    const changed=(await open('alpha')).plan;
    const bars=changed.nodes.find(n=>n.component.endsWith(':ChoraBar'));
    assert.deepEqual(changed.datasets[bars.dataset].rows.map(r=>r.value),[2,2,0]);
    await assert.rejects(materializeQueries(review,client),/重算/);
    return {initial,other,changed:changed.datasets.d0.rows,revision:'r1',joins:1,filters:2,staleRejected:true};
  }finally{db.close()}
}
