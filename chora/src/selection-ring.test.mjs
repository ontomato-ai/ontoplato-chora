import test from 'node:test';
import assert from 'node:assert/strict';
import {closeSelection} from './selection-ring.mjs';
import {regionCounts} from './region-analysis.mjs';
test('concave ring includes the edge interior and vertex; excludes the notch',()=>{
  const coordinates=[closeSelection([[0,0],[4,0],[4,4],[2,2],[0,4]])];
  const rows=[[1,1],[2,0],[4,4],[2,3]].map(([longitude,latitude],id)=>({device:{id,longitude,latitude}}));
  const region={features:[{type:'Feature',id:'drawn',properties:{},geometry:{type:'Polygon',coordinates}}]};
  assert.deepEqual(regionCounts(rows,region).matched,rows.slice(0,3));
});
test('invalid drafts cannot replace the selection',()=>{
  for(const points of [[],[[0,0],[1,1]],[[0,0],[2,2],[0,2],[2,0]],[[0,0],[1,1],[2,2]],
      [[0,0],[2,0],[1,0],[1,1]],[[0,0],[2,0],[1,1],[0,0],[0,1]]]){
    assert.throws(()=>closeSelection(points));
  }
});
