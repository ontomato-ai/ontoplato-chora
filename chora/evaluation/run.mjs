// Isolated acceptance harness. SQL is fixed by the reviewed fixture, never supplied by the planner.
import {interact,checkDefaults} from './browser.mjs';
import {rebuild} from './rebuild.mjs';
import {exerciseJoin} from './reconstruction.mjs';
import {bindingsSchema} from '../../OntoPlato/ontomato/packages/contracts/src/analysis-bindings.ts';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {planViews} from '../../OntoPlato/ontomato/packages/agent-runtime/src/visualization/planner.ts';
import {datasetPayloadSchema} from '../../OntoPlato/ontomato/packages/contracts/src/data-retrieval.ts';
import {discoverBindings} from '../../OntoPlato/ontomato/packages/contracts/src/analysis-bindings.ts';
const raw=readFileSync(new URL('business-v1.json',import.meta.url));
const sha256=createHash('sha256').update(raw).digest('hex');
const baseline=JSON.parse(readFileSync(new URL('baseline-v1.json',import.meta.url)));
assert.equal(sha256,baseline.sha256,'The benchmark inputs differ from the recorded baseline');
const cases=JSON.parse(raw);
assert.deepEqual(cases.map(c=>c.id),baseline.results.map(r=>r.id));
function fixture(c,db){
  const attrs=[['serial','流水号'],c.dimension,['team','业务小组'],...c.measure?[c.measure]:[],c.other];
  const names=attrs.map(([k])=>k);
  assert(names.every(k=>/^[a-z]+$/.test(k)));
  db.exec('CREATE TABLE visible('+names.join(',')+')');
  const add=db.prepare('INSERT INTO visible VALUES ('+names.map(()=>'?').join(',')+')');
  c.rows.forEach(([k,...rest],i)=>add.run('id-'+i,k,'group-'+(i%2),...rest));
  db.exec('PRAGMA query_only=ON');
  const sql='SELECT '+names.map((k,i)=>k+' AS col'+i).join(',')+' FROM visible';
  const read=()=>db.prepare(sql+' ORDER BY serial').all().map(r=>({...r}));
  const restricted=()=>db.prepare(sql+' WHERE team=? ORDER BY serial').all('group-0').map(r=>({...r}));
  const subsetOracle=db.prepare(c.oracle.replace('FROM visible','FROM visible WHERE team=?')).all('group-0').map(r=>({...r}));
  const expected=db.prepare(c.oracle).all().map(r=>({...r}));
  assert.deepEqual(expected.map(r=>r.value),c.numbers);
  const graph={schema:'ontomato.query-subgraph.v1',queries:[{id:'q',label:'query'}],filters:[],
    nodes:[{kind:'class',id:'c',label:c.object,className:c.object,queryId:'q',variable:'r'}],edges:[]};
  const columns=attrs.map(([attrName,label],i)=>{
    const key='col'+i;
    graph.nodes.push({kind:'field',id:'f'+i,label,attrName},{kind:'output',id:key,label:key,key});
    graph.edges.push({kind:'contains',id:'has'+i,source:'c',target:'f'+i},
      {kind:'dependency',id:'out'+i,role:'value',label:key,source:'f'+i,target:key});
    return {key,label:key,type:null};
  });
  const data=datasetPayloadSchema.parse({schema:'workbench.dataset.v2',title:c.object,question:c.question,columns,rows:read(),
    sourceAnalysis:graph,assumptions:[],decisionIds:[],selfCheck:null,truncation:null,
    recipe:{kind:'files',files:[{path:'main.py',content:'raise RuntimeError("fixture only")'}],columnLabels:{},parameters:{}},
    execution:{receiptId:'00000000-0000-4000-8000-000000000001',executedAt:'2026-01-01T00:00:00Z'}});
  const meta={classes:[{className:c.object,attrs:attrs.map(([name,attrDesc])=>({name,attrDesc,primaryKey:name==='serial'}))}],relationships:[]};
  const semantics=[{type:c.object,field:c.dimension[0],title:c.dimension[1],aliases:[c.dimension[2]],role:'dimension'}];
  if(c.measure){
    const [field,title,alias,unit,rollup]=c.measure;
    semantics.push({type:c.object,field,title,aliases:[alias],role:'measure',unit,rollup,grain:c.grain});
  }
  return {read,restricted,subsetOracle,expected,meta,data,registry:bindingsSchema.parse({sources:[],relations:[],semantics})};
}
const results=[];
for(const c of cases){
 const db=new DatabaseSync(':memory:');
 try{
   const test=fixture(c,db);
   const {meta,registry,data,expected}=test;
   assert.deepEqual(expected,baseline.results[results.length].expected);
   const bindings=discoverBindings(meta,[c.object],registry);
   const plan=planViews([data],c.question,bindings);
   const chart=plan?.nodes.find(n=>n.component==='chora:ChoraBar');
   const report={id:c.id,views:plan?.nodes.map(n=>n.component),links:plan?.links.length,expected};
   const points=chart&&plan.datasets[chart.dataset].rows;
   report.actual=points??null;
   report.ok=JSON.stringify(points)===JSON.stringify(expected)&&plan.links.some(l=>l.from===chart.id+'.selection'&&l.to.endsWith('.selectedCategories'));
   if(report.ok){
     const {current,review,...proof}=await rebuild({c,...test,plan:JSON.parse(JSON.stringify(plan)),bindings});
     report.proof=proof;
     if(process.argv.includes('--browser')) await interact(c,current,expected,report,review);
   }
   results.push(report);
 } finally{db.close()}
}
const join=await exerciseJoin(process.argv.includes('--browser')?checkDefaults:undefined);
if(process.argv.includes('--browser'))join.defaultsDialogChecked=true;
console.log(JSON.stringify({join,sha256,results},null,2));
assert(results.every(r=>r.ok),'Unverified comparison or missing detail link');
