import './bootstrap.mjs';
import assert from 'node:assert/strict';
import {reviewQueries,materializeQueries,validateLivePublication} from '../../OntoPlato/ontomato/packages/workbench-server/src/services/app-builder/analysis-query.ts';
import {parseApplicationSource} from '../../OntoPlato/ontomato/packages/workbench-server/src/services/app-builder/source-codec.ts';
import {spatialFiles} from '../../OntoPlato/ontomato/packages/workbench-server/src/services/app-builder/spatial-project.ts';
import {liveView} from '../workbench/analysis/package/dist/live.mjs';

// Only the external metric owner is replaced. It reads the current SQL scope on every execution.
function metricBoundary(data,read){
  const info={id:'fixture',revision:'r1',name:'isolated',status:'PUBLISHED',parameterDefs:[],outputColumns:data.columns};
  const client={
    async settleDirect({recipe,receiptId}){
      assert.equal(receiptId,data.execution.receiptId);
      assert.deepEqual(recipe,data.recipe);
      return {metricId:info.id,revision:info.revision,parameters:{}};
    },
    async describe(id){assert.equal(id,info.id);return info},
    async execute(query,revision){
      assert.equal(query.metricId,info.id);
      assert.equal(revision,info.revision);
      assert.deepEqual(query.parameters,{});
      return {columns:data.columns,rows:read(),truncation:null};
    }
  };
  return {client,info};
}
export async function rebuild({c,plan,bindings,data,expected,read,restricted,subsetOracle}){
  const checked=reviewQueries(plan,[data],bindings);
  if(c.measure){
    const [basis]=checked.review.sources[0].measures;
    assert.equal(basis.rollup,c.measure[4]);
    assert.equal(basis.unit,c.measure[3]);
    assert.equal(basis.grain,c.grain);
  }
  const {client,info}=metricBoundary(data,read);
  const live=await materializeQueries(checked,client);
  const id='app-spatial-'+'a'.repeat(32);
  const files=spatialFiles(id,{names:{en:c.object},descriptions:{},icon:'layers'},live);
  assert.doesNotMatch(JSON.stringify(files),/main\.py|fixture only|id-0|\/assistant\/sessions|receiptId|datasets/);
  const parsed=parseApplicationSource(JSON.parse(JSON.stringify(files)));
  assert.equal(parsed.kind,'panel-app');
  assert.deepEqual(parsed.application.initialOpenEntryIds,[]);
  assert.equal(parsed.projections[0].input.visibility,'private');
  await validateLivePublication(parsed.projections,client,bindings);
  info.status='PENDING_REVIEW';
  await assert.rejects(validateLivePublication(parsed.projections,client,bindings),/审核/);
  info.status='PUBLISHED';
  if(c.measure){
    const drift=structuredClone(bindings);
    drift.semantics[1].unit='changed';
    await assert.rejects(validateLivePublication(parsed.projections,client,drift),/口径/);
    assert.throws(()=>reviewQueries(plan,[data],drift),/口径/);
  }
  const saved=JSON.parse(parsed.projections[0].input.config.liveAnalysis);
  async function viewer(query,oracle){
    const {plan:current}=await liveView(saved,undefined,async(path,body)=>{
      assert.equal(body.id,info.id);
      if(path==='describe')return info;
      assert.equal(path,'execute');
      assert.equal(body.revision,info.revision);
      return {columns:data.columns,rows:query(),truncation:null};
    });
    const chart=current.nodes.find(n=>n.component.endsWith(':ChoraBar'));
    assert.deepEqual(current.datasets[chart.dataset].rows,oracle);
    assert.deepEqual(current.links,plan.links);
    return current;
  }
  const current=await viewer(read,expected);
  await viewer(restricted,subsetOracle);
  await viewer(()=>[],[]);
  await assert.rejects(viewer(()=>{throw Error('403')},[]),/403/);
  return {current,review:checked.review,subsetOracle,denied:true,privateDraft:true,reopened:true,pendingBlocked:true,
    unitDriftBlocked:c.measure?true:null};
}
