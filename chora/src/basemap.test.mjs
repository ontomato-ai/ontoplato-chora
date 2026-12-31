import {offset} from './amap.mjs';
import coordtransform from '../vendor/coordtransform/index.cjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {baseStyle,globalStyle,basePainter} from './base.mjs';

const {wgs84togcj02:toMapCoordinates}=coordtransform;
import {customStyle,importStyle,tileSource,providers} from './basemap-provider.mjs';
import {parseBookmark} from './device-bookmark.mjs';

test('global source has no local bounds or hard-coded tile version, Chinese labels first',()=>{
  for(const light of [false,true]){
    const style=globalStyle(light);
    assert.deepEqual(style.sources,{planet:{type:'vector',url:'https://tiles.openfreemap.org/planet'}});
    for(const layer of style.layers){
      if(layer.type!=='background')assert.equal(layer.source,'planet');
      if(layer.type==='symbol')assert.deepEqual(layer.layout['text-field'][1],['get','name:zh']);
    }
  }
});
test('default has only a global source and additional choices are named providers',()=>{
  assert.deepEqual(baseStyle().sources,globalStyle().sources);
  assert.deepEqual([...providers().keys()],['planet','amap']);
  const extra={name:'Example',id:'example',kind:'tilejson',url:'https://example.org/tiles'};
  assert.deepEqual([...providers({providers:[extra]}).values()].map(p=>p.name),['OpenFreeMap','Example']);
  assert.throws(()=>providers({providers:[extra,extra]}));
});
test('deployment sources accept XYZ, TileJSON and scoped tile styles without business layer collisions',async()=>{
  const url='https://example.org/{z}/{x}/{y}.pbf';
  const vector=await customStyle({kind:'vector',url},globalStyle());
  assert.equal(vector.sources.custom.tiles[0],url);
  const raster=await customStyle({kind:'raster',url:url.replace('pbf','png')},globalStyle());
  assert.equal(raster.layers.at(-1).type,'raster');
  const tilejson=tileSource({kind:'tilejson',url:'https://example.org/tiles'});
  const imported=importStyle({version:8,sources:{devices:tilejson},layers:[{id:'device-points',source:'devices',type:'line'}]});
  assert.equal(imported.layers[0].id,'custom-device-points');
  assert.deepEqual(imported.sources['custom-devices'],tilejson);
  for(const value of ['data:,abc','https://example.org/z','http://example.org/{z}/{x}/{y}']){
    assert.throws(()=>tileSource({kind:'vector',url:value}));
  }
});
test('world zoom can be stored in a v1 device bookmark',()=>{
  const state={version:1,center:[0,0],zoom:0,bearing:0,pitch:0,viewport:false,selection:null,
    filters:{category:null,region:null,start:'',end:''}};
  assert.deepEqual(parseBookmark(state),state);
  assert.throws(()=>parseBookmark({...state,zoom:-1}));
});

test('Amap is optional and uses an isolated raster source with attribution',async()=>{
  const style=await customStyle(providers().get('amap'),globalStyle());
  assert.equal(style.sources.amap.type,'raster');
  assert.match(style.sources.amap.attribution,/高德地图/);
  assert.deepEqual(style.sources.amap.tiles,['amapstreet://tiles/{z}/{x}/{y}']);
  assert.equal(globalStyle().sources.amap,undefined);
});

test('raster offsets match the existing GCJ-02 adapter at several zoom levels',()=>{
  for(const z of [6,14,18]){
    const n=256*2**z;
    const project=(lon,lat)=>[(lon+180)*n/360,(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*n/2];
    for(const point of [[116.3,39.9808],[121.4737,31.2304],[2.35,48.85]]){
      const xy=project(...point),target=project(...toMapCoordinates(...point));
      const delta=offset(...xy,z);
      for(const i of [0,1])assert.ok(Math.abs(xy[i]+delta[i]-target[i])<1e-6);
    }
  }
});

test('恢复无显式主题的原始道路表达式和颜色，切换底图后重新取值',()=>{
  const initial=baseStyle(true).layers;
  const paints={dark:['black','green','blue','gray','white'],light:['white','yellow','cyan','gray','red']};
  const layers=new Map(initial.map(layer=>[layer.id,{...layer.paint}]));
  const map={
    getLayer:id=>layers.get(id),getLayoutProperty:()=>undefined,
    getPaintProperty:(id,k)=>layers.get(id)[k],
    setPaintProperty:(id,k,v)=>{layers.get(id)[k]=v}
  };
  const spec={},draw=basePainter(map,spec,paints);
  draw();
  spec.background='dark';draw();
  assert.equal(layers.get('land')['background-color'],'black');
  assert.equal(layers.get('roads')['line-color-transition'].duration,0);
  spec.background='light';draw();
  assert.equal(layers.get('roads')['line-color'],'red');
  delete spec.background;draw();
  for(const layer of initial)for(const [key,value] of Object.entries(layer.paint??{}))
    assert.deepEqual(layers.get(layer.id)[key],value);
  spec.background='dark';draw();
  layers.set('land',{'background-color':'navy'});draw(true);
  assert.equal(layers.get('land')['background-color'],'black');
  delete spec.background;draw();
  assert.equal(layers.get('land')['background-color'],'navy');
});
