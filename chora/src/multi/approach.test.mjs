import test from 'node:test';
import assert from 'node:assert/strict';
import {destinationTiles} from './globe/approach.mjs';
import {surface} from './globe/surface.mjs';

test('landing image grid covers the destination and wraps XYZ at the date line',()=>{
  for(const [lon,lat] of [[0,0],[179.99,68],[-179.99,-60],[20,85.05]]){
    const tiles=destinationTiles([lon,lat]);
    assert.equal(new Set(tiles.map(t=>t.id)).size,tiles.length);
    assert.equal(tiles.length,lat===85.05?2:4);
    assert.ok(tiles.some(({coordinates:[[w,n],,[e,s]]})=>w<=lon&&lon<=e&&s<=lat&&lat<=n));
    for(const {path} of tiles){
      const [level,y,x]=path.split('/').map(Number);
      assert.equal(level,9);
      assert.ok([x,y].every(i=>i>=0&&i<2**level));
    }
  }
  assert.deepEqual(destinationTiles([NaN,0]),[]);
  assert.deepEqual(destinationTiles([0,90]),[]);
});

test('tour reuses landing images below satellite, manual close-up restores detail',()=>{
  const sources=new Map(),layers=new Map(),events=new Map();
  let zoom=2,requests=0;
  const map={
    getSource:id=>sources.get(id),getLayer:id=>layers.get(id),getZoom:()=>zoom,
    addSource(id,s){if(s.type==='image')requests++;sources.set(id,s)},
    addLayer(layer,before){layers.set(layer.id,before||true)},
    removeLayer:id=>layers.delete(id),removeSource:id=>sources.delete(id),
    on:(key,fn)=>events.set(key,fn),off:key=>events.delete(key),setTerrain(){}
  };
  const view=surface(map,()=>{});
  try{
    view.set(true);
    view.aim([0,0]);view.aim([0,0]);
    assert.equal(requests,4);
    assert.equal([...layers.keys()].filter(id=>id.startsWith('chora-destination-')&&layers.get(id)==='chora-orbit-image').length,4);
    assert.equal(sources.get('chora-orbit-world').maxzoom,1);
    zoom=17;events.get('zoomend')();
    assert.equal(sources.get('chora-orbit-image').maxzoom,16);
    assert.ok(!sources.has('chora-orbit-detail'));
    view.aim(null);
    assert.equal(sources.get('chora-orbit-detail').maxzoom,18);
    view.aim([80,30]);
    assert.ok(!sources.has('chora-orbit-detail'));
    view.set(false);
    assert.equal(sources.size+layers.size,0);
  }finally{view.dispose()}
  assert.equal(events.size,0);
});
