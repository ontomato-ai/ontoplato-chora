import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nextTick} from 'vue';
import {createState} from './state.mjs';
import {checkPlan,emptyPlan} from './model.mjs';
import {batches} from './globe/voyage.mjs';
import {track} from './globe/ais-clock.mjs';

const source={id:'boats',kind:'ontology',type:'harbor',key:'id',x:'x',y:'y',display:{labels:{id:'船',x:'经度',y:'纬度',series:'历史',kind:'分类'}}};
const rows=[{id:'a',x:7,y:11,series:'[[100,5,10],[300,7,11]]'},{id:'b',x:8,y:20,series:'[[300,8,20]]'}];
function plan(){
  const p=emptyPlan();
  p.maps[0].globe=true;
  p.sources.push(source);
  p.layers.push({id:'ships',map:'map',source:'boats',type:'Point',voyage:{
    model:'auto',samples:'series',typeField:'kind',timeline:true,trail:true,rate:5,cursor:200,selected:'a',follow:true,scale:1.5,width:4}});
  return p;
}
test('本体回放从已保存的视图与图层恢复，拖动、隐藏、撤销不改原始行',async()=>{
  const p=plan(),s=createState(JSON.parse(JSON.stringify(p)),null,{},async()=>rows);
  await s.reload();await nextTick();
  const clock=s.voyages.clocks.get('ships').clock;
  assert.equal(clock.rate.value,5);
  assert.deepEqual(track(clock.frames,clock.index.value,'a',clock.fraction.value),[[5,10],[6,10.5]]);
  assert.equal(s.views.value.ships.rows.length,1);
  clock.seek(300);
  assert.equal(s.views.value.ships.rows.length,2);
  assert.deepEqual(JSON.parse(JSON.stringify(s.p)),p);
  clock.rate.value=60;
  assert.equal(s.voyages.restore('other'),false);
  assert.equal(clock.time.value,300);
  assert.equal(s.voyages.restore('map'),true);
  assert.equal(clock.time.value,200);
  assert.equal(clock.rate.value,5);
  s.p.layers[0].visible=false;await nextTick();
  assert.equal(s.voyages.clocks.size,0);
  s.p.layers[0].visible=true;await nextTick();
  assert.equal(s.voyages.clocks.get('ships').clock.time.value,200);
  s.p.layers[0].voyage.cursor=100;await nextTick();
  assert.equal(s.voyages.clocks.get('ships').clock.time.value,100);
  assert.equal(rows[0].x,7);
  s.dispose();
});
test('拒绝未授权采样列、无效类型、非法参数和行内数据',()=>{
  for(const patch of [{samples:'missing'},{scale:9},{width:-1},{model:'http://invalid'},{rate:12},{follow:'yes'},{extra:[]}]){
    const p=plan();Object.assign(p.layers[0].voyage,patch);
    assert.throws(()=>checkPlan(p),/船舶模型/);
  }
  assert.throws(()=>batches([{series:'[[1,200,0]]'}],source,'series'),/采样列/);
  assert.deepEqual(batches([],source,'series'),[]);
});

import {surface} from './globe/surface.mjs';
test('卫星叠加只在区域视角挂载 DEM，退出恢复原底图并解绑',()=>{
  const sources=new Map([['planet',{}]]),events=new Map();
  let zoom=12,terrain,notice;
  const map={
    on(k,f){events.set(k,f)},off(k,f){assert.equal(events.get(k),f);events.delete(k)},
    addSource(k,v){assert.ok(!sources.has(k));sources.set(k,v)},removeSource:k=>sources.delete(k),
    getLayer:()=>null,getSource:k=>sources.get(k),addLayer:l=>assert.ok(sources.has(l.source)),removeLayer:id=>assert.ok(sources.has(id)),
    getZoom:()=>zoom,setTerrain:v=>terrain=v
  };
  const layer=surface(map,v=>notice=v);
  layer.set(true);layer.set(true);
  assert.equal(sources.get(terrain.source).encoding,'terrarium');
  events.get('error')({sourceId:terrain.source});
  assert.match(notice,/重试/);
  zoom=2;events.get('zoomend')();
  assert.equal(terrain,null);
  assert.equal(sources.size,2);
  layer.set(false);layer.dispose();
  assert.deepEqual([...sources.keys()],['planet']);
  assert.equal(events.size,0);
});

import {routes,indexFrames} from './globe/ais-clock.mjs';
import {foamOf} from './globe/wakes.mjs';
test('全时段航迹独立于播放游标，缺帧、超时和重复点不连接',()=>{
  const frames=indexFrames([0,1,2,10,11,12,13,14].map((time,i)=>({
    time,rows:i===5?[]:[{id:'v',x:i===1?0:i,y:58}]
  })),source,2);
  assert.deepEqual(routes(frames).map(r=>r.path.map(p=>p[0])),[[0,2],[3,4],[6,7]]);
  assert.deepEqual(track(frames,2,'v',0.7),[[0,58],[2,58]]);
  assert.deepEqual(track(frames,3,'v',0.5),[[3,58],[3.5,58]]);
  const p=plan();p.layers[0].voyage.gapMs=0;
  assert.throws(()=>checkPlan(p),/时间轴/);
});
test('浪花沿航向向后展开，静止船与缺少方向不生成浪花',()=>{
  const boat={position:[25,60],hull:'ferry',row:{cog:90,sog:8}};
  const wake=foamOf([boat],1,1000);
  assert.ok(wake.lines.length&&wake.spray.every(d=>d.point[0]<25));
  assert.notDeepEqual(wake.spray,foamOf([boat],1,2100).spray);
  assert.equal(foamOf([{...boat,row:{sog:0,cog:35}},{...boat,row:{sog:12,cog:null}}],1,0).lines.length,0);
});
test('AIS 异常位移断线，原船位、其他船和后续正常航段仍保留',()=>{
  const frames=indexFrames([24,28,28.001].map((x,i)=>({time:i*300000,rows:[
    {id:'a',x,y:60,sog:12,cog:90},{id:'b',x:25+i/100,y:60,sog:10,cog:90}
  ]})),source);
  assert.deepEqual(track(frames,0,'a',0.5),[[24,60]]);
  assert.deepEqual(track(frames,1,'a',0),[[28,60]]);
  assert.equal(routes(frames).find(r=>r.key==='a').path.length,2);
  assert.equal(routes(frames).find(r=>r.key==='b').path.length,3);
});

import {shipType,ships} from './globe/ship-types.mjs';
import {nextShip} from './globe/director.mjs';
test('船模按 AIS 分类，未知值回退并尊重手选',()=>{
  for(const [code,kind] of [[30,'fishing'],[31,'tug'],[33,'dredger'],[36,'sail'],[37,'yacht'],[42,'fast'],
    [50,'pilot'],[52,'tug'],[61,'ferry'],[70,'cargo'],[80,'tanker'],[null,'generic'],[99,'generic']]){
    const d={row:{type:code}};
    assert.equal(shipType(d,{model:'auto',typeField:'type'}),kind);
    assert.equal(shipType(d,{model:'off'}),'off');
    assert.ok(ships[kind]);
    const p=plan();p.layers[0].voyage.model=kind;checkPlan(p);
  }
});
test('自动切船优先连续移动的其他船型，过滤当前、已访问、聚合目标',()=>{
  const list=[60,60,80,52].map((shipType,key)=>({key,row:{shipType,sog:8},position:[24+key/100,60]}));
  const player={index:{value:0},frames:[{},{byKey:new Map(list.map(d=>[d.key,d.position])),jumps:new Set([2])}]};
  assert.equal(nextShip(list,list[0],new Set(),player).key,3);
  assert.equal(nextShip(list,list[0],new Set([3]),player).key,1);
  assert.equal(nextShip([...list,{group:true}],list[0],new Set([1,2,3]),player),undefined);
});

import {berthScale} from './globe/wakes.mjs';
test('近泊位压缩示意船模，保持 AIS 位置和航行目标倍率',()=>{
  const a={row:{sog:0},position:[25,60],hull:'cargo'};
  const b={row:{sog:8},position:[25,60.0004],hull:'ferry'};
  assert.equal(berthScale(a,[a],1),1);
  assert.ok(berthScale(a,[a,b],1)<0.2);
  assert.equal(berthScale(b,[a,b],1),1);
  assert.deepEqual(a.position,[25,60]);
});
