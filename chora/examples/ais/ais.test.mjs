import {test} from 'node:test';
import assert from 'node:assert/strict';
import {frameOf,geojson,profiles,observations,category,speedText} from './ais.mjs';
import {choraPlan,dataset,route} from './plan.mjs';
import {createState} from '../../src/multi/state.mjs';
import {fetchFrame} from './refresh.mjs';
const t=Date.parse('2026-12-29T09:23:53Z'),id=276859000;
const point=(mmsi=id,reported=t-3000,lon=24.822285)=>({type:'Feature',mmsi,
  geometry:{type:'Point',coordinates:[lon,59.802443]},properties:{mmsi,sog:22.2,cog:11.7,navStat:0,heading:10,timestampExternal:reported}});
const raw=(...features)=>({type:'FeatureCollection',dataUpdatedTime:new Date(t).toISOString(),features});
const ships=[{mmsi:id,name:'MYSTAR',shipType:60,callSign:'ESLR',timestamp:t-90000,imo:9892690}];
const meta=profiles(ships);
test('按 MMSI 关联，保留未知船舶，排除非船台、无效坐标和较旧观测',()=>{
  const invalid=point(230705000);invalid.geometry.coordinates[1]=null;
  const f=frameOf(raw(point(),point(111265585),point(id,t-4000),point(276829000),invalid,point(310000000,t,181)),meta);
  assert.deepEqual(f.stats,{raw:6,invalid:2,nonShip:1,duplicates:1,matched:1});
  assert.deepEqual(f.rows.map(r=>[r.mmsi,r.name,r.category]),[['276859000','MYSTAR','客船'],['276829000',null,'船型未知']]);
  assert.equal(f.rows[0].reported,t-3000);
  const out=geojson(f);
  assert.deepEqual(out.features[0].geometry.coordinates,[24.822285,59.802443]);
  assert.equal(out.features[1].properties.metadataUTC,null);
  assert.equal(out.attribution.license,'CC BY 4.0');
});
test('零值独立，AIS 特殊值和无效值不显示为航速或角度',()=>{
  for(const [values,expected] of [[[0,0,0],[0,0,0]],[[102.3,360,511],[null,null,null]],
    [[102.2,359.9,359],[102.2,359.9,359]],[[-1,'2',null],[null,null,null]]]){
    const p=point();[p.properties.sog,p.properties.cog,p.properties.heading]=values;
    const r=frameOf(raw(p),meta).rows[0];
    assert.deepEqual([r.sog,r.cog,r.heading],expected);
  }
  assert.equal(speedText(102.2),'≥102.2');
  assert.deepEqual([0,31,52,66,72,80,90].map(category),['船型未知','拖轮及拖带','拖轮及拖带','客船','货船','液货船','其他船舶']);
});
test('快照校验拒绝空数据、缺时间、坐标冲突和主键不一致',()=>{
  assert.throws(()=>frameOf(raw(),meta),/有效船位/);
  assert.throws(()=>frameOf({...raw(point()),dataUpdatedTime:null},meta),/格式或时间/);
  assert.throws(()=>frameOf(raw(point(),point(id,t-3000,23)),meta),/冲突/);
  assert.throws(()=>frameOf(raw({...point(),mmsi:200000000}),meta),/有效船位/);
  assert.throws(()=>profiles({}),/船舶资料/);
});
test('Chora 航迹只连接指定船舶的不同观测时刻，去除缓存重复并拒绝冲突',()=>{
  const a=frameOf(raw(point(),point(276829000)),meta),b=frameOf(raw(point(id,t-1000,24.83)),meta);
  assert.deepEqual(route([a,a],String(id)).paths,[]);
  assert.deepEqual(route([b,a,a],String(id)).paths,[[[24.822285,59.802443],[24.83,59.802443]]]);
  const c=frameOf(raw(point(id,t-3000,24.89)),meta);
  assert.throws(()=>observations([a,c],String(id)),/冲突/);
});
test('同一快照通过 Chora 状态、搜索、筛选、选中和明细联动',async()=>{
  const p=choraPlan(),data=dataset(frameOf(raw(point(),point(276829000)),meta).rows);
  const state=createState(p,data);
  try{
    await state.reload();
    assert.equal(state.rendered.value.ships.data.length,2);
    state.set('lookup',{owner:'lookup',source:'ais',field:'search',text:'mystar'});
    assert.equal(state.views.value.total.rows.length,1);
    assert.equal(state.views.value.vessels.rows[0].mmsi,String(id));
    state.set('classes',{owner:'classes',source:'ais',field:'category',values:['船型未知']});
    assert.equal(state.rendered.value.ships.data.length,0);
    state.reset();
    state.select(state.p.layers[0],state.rendered.value.ships.data[0]);
    assert.equal(state.views.value.vessels.rows.length,1);
    assert.equal(state.rendered.value.ships.data.length,2);
    assert.ok(state.rendered.value.ships.data[0].active);
  }finally{state.dispose()}
});
test('在线取数只读两项公开接口，超时、限流、空资料均显式失败',async()=>{
  const signal=new AbortController().signal,requests=[];
  const read=async(url,opts)=>{
    requests.push([url,opts.credentials]);
    return {ok:true,json:async()=>url.includes('/locations')?raw(point()):ships};
  };
  assert.equal((await fetchFrame(t,read,signal)).rows[0].name,'MYSTAR');
  assert.equal(requests.length,2);
  for(const [url,mode] of requests){
    assert.ok(url.startsWith('https://meri.digitraffic.fi/api/ais/v1/'));
    assert.equal(Number(new URL(url).searchParams.get('from')),t-86400000);assert.equal(mode,'omit');
  }
  await assert.rejects(fetchFrame(t,async()=>({ok:false,status:429}),signal),/429/);
  await assert.rejects(fetchFrame(t,async()=>{throw Error('timeout')},signal),/timeout/);
  await assert.rejects(fetchFrame(t,async()=>({ok:true,json:async()=>[]}),signal),/资料/);
});
import {exportTracks} from './export.mjs';
test('导出仅含有坐标变化的船，保留单点观测计数和逐点时间',()=>{
  const a=frameOf(raw(point(),point(276829000),point(230705000)),meta);
  const b=frameOf(raw(point(id,t-1000,24.83),point(276829000,t-1000)),meta);
  const {summary,tracks}=exportTracks([a,a,b]);
  assert.deepEqual(summary,{ships:3,observations:5,multipleReports:2,withDisplacement:1});
  assert.equal(tracks.features.length,1);
  assert.deepEqual(tracks.features[0].properties.reportedUTC,[t-3000,t-1000].map(n=>new Date(n).toISOString()));
  assert.equal(tracks.features[0].geometry.coordinates.length,2);
});
