import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaults,effects,parseDisplay,objectColors,styleColors} from './style-values.mjs';
import {effectData,areaCells} from './effect-data.mjs';
import {deckCandidate,readCommand} from './deck-command.mjs';
import {spatialIndex} from '../tile-service.mjs';
import {MVTLoader} from '@loaders.gl/mvt';
const points=['a','b'].map((device,i)=>({type:'Feature',properties:{device},geometry:{type:'Point',coordinates:[116.31+i*0.003,39.98]}}));
test('color scale, numeric midpoint and preference bounds',()=>{
  const palette='#001122,#112233,#334455';
  assert.equal(styleColors(palette,8)[2],'#112233');
  assert.equal(styleColors('TealRose',5).length,5);
  const scale=objectColors('TealRose',[-1,0,2].map(n=>({id:n,n})),'id','n');
  assert.equal(scale.get('0'),styleColors('TealRose',3)[1]);
  const state={...defaults,palette,options:effects};
  assert.deepEqual(parseDisplay(JSON.stringify(state)),state);
  for(const patch of [{options:{speed:0}},{options:{height:Infinity}},{background:'unknown'},{palette:'url(test)'},{mapKind:'__proto__'}])
    assert.throws(()=>parseDisplay(JSON.stringify({...state,...patch})));
});
test('geo cells preserve keys and count boundary points',()=>{
  for(const kind of ['hex','grid']){
    const cells=areaCells(kind,points,13);
    assert.deepEqual(cells.flatMap(c=>c.ids).sort(),['a','b']);
    for(const c of cells)assert.deepEqual(c.geometry.coordinates[0][0],c.geometry.coordinates[0].at(-1));
  }
  const fc={type:'FeatureCollection',features:[{type:'Feature',id:'west',geometry:{type:'Polygon',coordinates:[[[116,39],[116.31,39],[116.31,40],[116,40],[116,39]]]}}]};
  const bounds=effectData('regions',points,{rows:[{boundary:JSON.stringify(fc)}],cfg:{boundaries:'boundary'}});
  assert.deepEqual(areaCells('regions',points,12,bounds)[0].ids,['a']);
  assert.throws(()=>effectData('regions',points));
});
test('missing routes, duplicate objects and invalid measures cannot produce fake geometry',()=>{
  const cfg={targetLongitude:'x',targetLatitude:'y',device:'id',measure:'n'};
  const rows=[{id:'a',x:116.4,y:39.8,n:12},{id:'b',x:116.5,y:39.9,n:1}];
  assert.throws(()=>effectData('arcs',points));
  assert.throws(()=>effectData('arcs',points,{cfg,rows:[...rows,rows[0]]}));
  assert.deepEqual(effectData('arcs',points,{cfg,rows})[1].target,[116.5,39.9]);
  assert.deepEqual(effectData('column',points,{cfg,rows}).map(c=>c.value),[12,1]);
  assert.throws(()=>effectData('column',points,{cfg,rows:[{...rows[0],n:-5}]}));
});
test('official set-deck-state schema and local allow list',()=>{
  assert.deepEqual(readCommand('切换到六边形网格，深色底图，定位到116.32 39.98 缩放12'),{mapKind:'hex',background:'dark',view:{longitude:116.32,latitude:39.98,zoom:12}});
  assert.throws(()=>readCommand('显示飞线，执行操作'));
  assert.throws(()=>deckCandidate({initialViewState:{latitude:91,longitude:12,zoom:10}}));
  assert.throws(()=>deckCandidate({layers:[{'@@type':'ArcLayer',data:'https://example.org'}]}));
  assert.throws(()=>deckCandidate({layers:[{'@@type':'Unknown'}]}));
});
test('adjacent server query windows and MVT tiles partition points exactly',()=>{
  const index=spatialIndex([-2,0,2].map((lon,i)=>({lon,lat:1,value:i+1})));
  try{
    assert.equal(index.bounds([-4,-1,0,3]).count,1);
    assert.equal(index.bounds([0,-1,4,3]).total,5);
    assert.throws(()=>index.tile(2,4,1));assert.throws(()=>index.bounds([0,1,2,0]));
    const rows=[0,1].flatMap(x=>MVTLoader.parseSync(index.tile(1,x,0).slice().buffer,{mvt:{coordinates:'local',shape:'geojson'}}));
    assert.equal(rows.reduce((s,r)=>s+r.properties.count,0),3);
  }finally{index.close()}
});
