import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectionRows} from './selection.mjs';
const ring=[[[116,39],[117,39],[117,40],[116,40],[116,39]]];
const layer={id:'L',name:'点位',source:'s',map:'m',type:'Point'};
function create(){
  return {filters:new Map([['m:draw',{owner:'m',kind:'draw',geometry:{type:'Polygon',coordinates:ring}}]]),
    loading:{},errors:{},views:{value:{L:{rows:[{x:116.4,y:39.3,hidden:'do not send'},{x:116.5,y:40.4}]}}},
    p:{layers:[layer,{...layer,id:'hidden',visible:false},{...layer,id:'other',map:'m2'}],sources:[{id:'s',x:'x',y:'y'}]}};
}
test('selection reports intersecting rows only in the drawn map, with no hidden data',()=>{
  const state=create();
  assert.deepEqual(selectionRows(state),[{map:'m',layer:'L',name:'点位',count:1}]);
  state.views.value.L.rows=[];
  assert.equal(selectionRows(state)[0].count,0);
  state.filters.clear();
  assert.deepEqual(selectionRows(state),[]);
});
test('an unavailable data source must not become a zero count',()=>{
  assert.deepEqual(selectionRows({...create(),loading:{s:true}}),[]);
  assert.deepEqual(selectionRows({...create(),errors:{s:'unavailable'}}),[]);
});
