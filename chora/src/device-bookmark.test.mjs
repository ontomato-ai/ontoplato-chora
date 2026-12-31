import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBookmark,parseBookmarkLibrary} from './device-bookmark.mjs';

const base={version:1,center:[116,40],zoom:12.5,pitch:0,bearing:0,viewport:false,
  selection:null,filters:{category:null,region:null,start:'',end:''}};
test('unselected bookmark round trips without adding data fields',()=>{
  assert.deepEqual(parseBookmark(base),base);
  assert.throws(()=>parseBookmark({...base,rows:[]}));
});
test('invalid camera or damaged geometry is rejected before restoring the map',()=>{
  assert.throws(()=>parseBookmark({...base,zoom:19}));
  assert.throws(()=>parseBookmark({...base,selection:{kind:'polygon',ring:[[0,0],[2,0],[2,2],[1,1]]}}));
  assert.throws(()=>parseBookmark({...base,selection:{kind:'rectangle',ring:[[0,0],[2,2],[0,2],[2,0],[0,0]]}}));
});

test('an existing single view receives a stable identity without changing the original state',()=>{
  const list=parseBookmarkLibrary(base);
  assert.deepEqual(list,{version:2,activeId:'legacy',entries:[{id:'legacy',name:'原有书签',view:base}]});
  assert.deepEqual(parseBookmarkLibrary(list),list);
});
test('empty libraries are valid, duplicate names and dangling selections are rejected',()=>{
  const empty={version:2,activeId:null,entries:[]};
  assert.deepEqual(parseBookmarkLibrary(null),empty);assert.deepEqual(parseBookmarkLibrary(empty),empty);
  const a={id:'a',name:'A',view:base};const list={version:2,activeId:'a',entries:[a]};
  assert.throws(()=>parseBookmarkLibrary({...list,activeId:'b'}));
  assert.throws(()=>parseBookmarkLibrary({...list,entries:[a,{...a,id:'b',name:' A '}]}));
  assert.throws(()=>parseBookmarkLibrary({...list,entries:[a,{...a,name:'B'}]}));
});
