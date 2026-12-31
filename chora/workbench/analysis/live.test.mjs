import assert from 'node:assert/strict';
import test from 'node:test';
import {liveView} from './package/dist/live.mjs';

function sample(){
  const columns=keys=>keys.split(' ').map(key=>({key,label:key,type:null}));
  const queries={d0:{id:'stock',revision:'1',columns:columns('zone quantity')},
    d1:{id:'ledger',revision:'3',columns:columns('id zone')}};
  const view={series:{seriesrank:{operation:'VALUE',task:'rank',ranked:true,source:'d0',
    dimension:'zone',measure:'quantity',detail:{source:'d1',dimension:'zone',key:'id'}}}};
  const config={version:'analysis-live-v1',queries,view};
  const output={stock:[{zone:'N',quantity:1},{zone:'S',quantity:2}],
    ledger:[{id:1,zone:'S'},{id:2,zone:'N'},{id:3,zone:'S'}]};
  const read=async(path,{id,revision,parameters})=>{
    const ref=Object.values(queries).find(q=>q.id===id);
    if(path==='describe')return {id,status:'PUBLISHED',revision:ref.revision};
    assert.equal(path,'execute');
    assert.equal(ref.revision,revision);
    assert.deepEqual(parameters,{});
    return {rows:output[id],columns:ref.columns,truncation:null};
  };
  return {config,read,output};
}
test('installed analysis viewer rebuilds ranking per viewer, including a fully empty scope',async()=>{
  const {config,read,output}=sample();
  const load=async()=> (await liveView(config,undefined,read)).plan.datasets.seriesrank.rows;
  assert.deepEqual(await load(),[{key:'S',value:2},{key:'N',value:1}]);
  output.ledger.pop();
  await assert.rejects(load,/不一致/);
  output.stock[1].quantity=1;
  assert.deepEqual(await load(),[{key:'N',value:1},{key:'S',value:1}]);
  output.stock=[];output.ledger=[];
  assert.deepEqual(await load(),[]);
  assert.equal(config.view.datasets,undefined);
});
test('denial, revision drift, schema drift, truncation and duplicate keys never fall back to cached rows',async()=>{
  const {config,read,output}=sample();
  for(const mutation of [{revision:'2'},{truncation:{truncated:true}},{columns:[]},{status:'UNUSED'}]){
    await assert.rejects(()=>liveView(config,undefined,async(...args)=>({...await read(...args),...mutation})));
  }
  await assert.rejects(()=>liveView(config,undefined,async()=>{throw Error('403')}),/403/);
  output.ledger[0].id=2;
  await assert.rejects(()=>liveView(config,undefined,read),/不一致/);
});

test('a pinned preset and actor-bound defaults are resolved by the metric owner, never from the saved rows',async()=>{
  const {config,read,output}=sample();
  config.version='analysis-live-v2';
  config.queries.d0.selector={mode:'preset',bindingId:'current-shift'};
  config.queries.d1.selector={mode:'defaults'};
  const descriptions={
    stock:[],ledger:[{name:'operator',type:'TYPE_STRING',value:'{{account.id}}'}]
  };
  const requests=[];
  const execute=async(path,body)=>{
    const {id}=body;
    if(path==='describe')return {...await read(path,body),parameterDefs:descriptions[id]};
    requests.push(body);
    return {columns:Object.values(config.queries).find(q=>q.id===id).columns,rows:output[id],truncation:null};
  };
  await liveView(config,undefined,execute);
  assert.deepEqual(requests,[{id:'stock',revision:'1',bindingId:'current-shift'},
    {id:'ledger',revision:'3',parameters:{operator:'{{account.id}}'}}]);
  assert(!JSON.stringify(config).includes('account.id'));
  await assert.rejects(()=>liveView({...config,version:'analysis-live-v1'},undefined,execute),/无效/);
  descriptions.ledger[0].type='TYPE_FILE';
  await assert.rejects(()=>liveView(config,undefined,execute),/参数/);
});
