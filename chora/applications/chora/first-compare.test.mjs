import {test} from 'node:test';
import assert from 'node:assert/strict';
import {choiceChanges,differences,highlighted,schemeOptions} from './first-compare.mjs';
test('only same-type object keys can be compared, preserving left and right differences',()=>{
 const root={id:'d',type:'events',key:'id'};
 const l={subject:root,hitObjects:[{key:'a'},{key:'b'}]};
 const r={subject:root,hitObjects:[{key:'b'},{key:'c'}]};
 assert.deepEqual(differences(l,r),{left:[{key:'a'}],right:[{key:'c'}],common:1});
 assert.equal(differences(l,{...r,subject:{...root,type:'stations'}}),null);
 const plan={sources:[{id:'d'}],layers:[{id:'points',map:'map'}]};
 const data={d:[{id:'a'},{id:'b'}]};
 assert.deepEqual(highlighted({...l,plan,data},[{key:'a'}],'#333333').data.comparisonExclusive,[{id:'a'}]);
 assert.equal(plan.layers.length,1);
});
test('history resolves path by recorded identity and flags aggregation independently',()=>{
 const option={path:[{source:'observation'}],value:'depth'};
 const key=JSON.stringify([option.path,option.value]);
 const a={root:'station',choices:[{key,operation:'AVG'}]},b={root:'station',choices:[{key,operation:'MAX'}]};
 const setup={roots:[{source:{id:'station'},decision:{requests:[{options:[option]}]}}]};
 assert.deepEqual(choiceChanges(a,b),[{path:false,operation:true}]);
 assert.deepEqual(schemeOptions(setup,b).choices,[{index:0,operation:'MAX'}]);
 assert.throws(()=>schemeOptions(setup,{...b,choices:[{key:'unknown',operation:'MAX'}]}),/不可用/);
});
