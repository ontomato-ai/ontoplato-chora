import test from 'node:test';
import assert from 'node:assert/strict';
import {resources,createSpatialMap,coordinates,request} from './spatial-assets.mjs';

test('preserves workbench and platform error codes for sharing guidance',async t=>{
  const storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
  t.after(()=>{
    if(storage)Object.defineProperty(globalThis,'localStorage',storage);
    else delete globalThis.localStorage;
  });
  const code='SPATIAL_NOT_RELEASED';
  const replies=[{error:{code}},{code}];
  t.mock.method(globalThis,'fetch',async()=>Response.json(replies.shift(),{status:409}));
  for(let i=0;i<2;i++)await assert.rejects(request('/api/app-builder/spatial/projects/a/sharing'),{status:409,code});
});

const mapping={longitude:'east',latitude:'north',label:'title',category:'kind',time:'stamp'};
test('coordinates accept zero and reject missing or out-of-range inputs',()=>{
  for(const pair of [[null,2],['',3],[1,'  '],[181,0],[0,-91],[true,4]]){
    assert.equal(coordinates({east:pair[0],north:pair[1]},mapping),null);
  }
  assert.deepEqual(coordinates({east:'0',north:0},mapping),[0,0]);
});
test('partial creation resumes with the original IDs and apps keep independent bindings',async()=>{
  const data=new Map(),writes=[],first=resources('one','地图一','stations',mapping);
  const second=resources('two','地图二','depots',{...mapping,label:'alias'});
  let fail=true;
  async function api(route,method,body){
    if(method==='PUT'){
      if(route.includes('product-panels')&&fail){fail=false;throw Error('interrupted')}
      const kind=route.includes('product-panels')?'panel':'projection';
      if(route.includes('?create=true')){
        const id=route.split('/').at(-2);
        data.set('/api/data-query/platform/applications/catalogue/'+id,{data:body});
        return {};
      }
      const saved={[kind]:{...body,id:route.split('/').at(-1)}};
      writes.push(route);data.set(route,saved);return saved;
    }
    if(!data.has(route))throw Object.assign(Error('missing'),{status:404});
    return data.get(route);
  }
  await assert.rejects(createSpatialMap(first,api),/interrupted/);
  assert.equal(await createSpatialMap(first,api),first.path);
  assert.equal(await createSpatialMap(second,api),second.path);
  assert.deepEqual(first.application.initialOpenEntryIds,[]);
  assert.equal(new Set(writes).size,4);assert.equal(writes.length,4);
  assert.notEqual(first.path,second.path);
  assert.notEqual(first.application.panelUses[0].pageKey,second.application.panelUses[0].pageKey);
  assert.equal(data.get(writes[0]).projection.config.mapping.label,'title');
  assert.equal(data.get(writes[2]).projection.config.mapping.label,'alias');
});

import {checkPlan} from './multi/model.mjs';
import {initialFlow,workflowRows} from './app-flow.mjs';
test('new spatial projections use ChoraMap, retaining configured fields and one-to-many workflow rows',async()=>{
  const first=resources('a','stations','stations',mapping);
  assert.equal(first.projection.componentId,'chora:ChoraMap');
  const plan=checkPlan(JSON.parse(first.projection.config.definition));
  assert.equal(plan.layers[0].label,'title');
  assert.equal(plan.sources[0].x,'east');
  assert.deepEqual(plan.nodes.map(n=>n.component),['ChoraPie','ChoraTimeSeries']);
  const flow=initialFlow('stations',mapping);
  flow.nodes.push({id:'s2',kind:'source',type:'visits'},{id:'s3',kind:'join',left:'s1',right:'s2',lkey:'s1.title',rkey:'s2.station'});
  flow.output='s3';
  const app=resources('b','visits','stations',mapping,flow);
  const source=checkPlan(JSON.parse(app.projection.config.definition)).sources[0];
  assert.equal(source.kind,'workflow');
  const read=async type=>type==='visits'?{fields:['station'],rows:[{station:'A'},{station:'A'}]}:
    {fields:Object.values(mapping),rows:[{east:0,north:2,title:'A'}]};
  const data=await workflowRows(source.workflow,read);
  assert.deepEqual(data.map(row=>row.$row),['1','2']);
  await assert.rejects(workflowRows(flow,async()=>{throw Error('403')}),/403/);
});

import {migratedSpatialDefinition} from './spatial-assets.mjs';
test('migration verification distinguishes pre-background plans from current templates',()=>{
  const base=resources('a','stations','stations',mapping).projection;
  const current=JSON.parse(base.config.definition);
  assert.deepEqual(migratedSpatialDefinition(base,'explicit-background'),current);
  assert.equal(current.maps[0].background,'positron');
  delete current.maps[0].background;
  assert.deepEqual(migratedSpatialDefinition(base,'implicit-background'),current);
  assert.throws(()=>migratedSpatialDefinition(base,'unknown'));
});

test('旧仪表盘列表只识别重定向，不跟随跳转，其他路径继续拒绝重定向',async t=>{
 const storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
 t.after(()=>{if(storage)Object.defineProperty(globalThis,'localStorage',storage);else delete globalThis.localStorage});
 const redirects=[];
 t.mock.method(globalThis,'fetch',async(path,options)=>{
   redirects.push(options.redirect);
   return redirects.length===1?{type:'opaqueredirect',status:0}:new Response(null,{status:302});
 });
 await assert.rejects(request('/api/dashboards'),{code:'DASHBOARD_LIST_REDIRECT'});
 await assert.rejects(request('/api/dashboards'),{code:'DASHBOARD_LIST_REDIRECT'});
 await assert.rejects(request('/api/dashboards/create','POST'));
 assert.deepEqual(redirects,['manual','manual','error']);
});
