// 只读探测现有能力。断言只覆盖注明的步骤，整项验收状态见任务文档。
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inflateSync} from 'node:zlib';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {MVTLoader} from '@loaders.gl/mvt';
import {calculate} from '../geo-agent/spatial.mjs';
import {analysisPlan} from '../geo-agent/result-map.mjs';
import {checkPlan,emptyPlan,scoped} from '../src/multi/model.mjs';
import {checkedRows,definition,readSource} from '../src/multi/data.mjs';
import {describe} from '../src/multi/features.mjs';
import {defaultControls} from '../src/multi/contract.mjs';
import {closeSelection} from '../src/selection-ring.mjs';
import {readBoundaries} from '../src/region-analysis.mjs';
import {readRows} from '../src/read-rows.mjs';
import {executeFlow,newFlow} from '../src/workflow.mjs';
import {initialDesign} from '../src/panel-design.mjs';
import {exportProject,importProject} from '../src/workflow-project.mjs';
import {spatialIndex,tileRequest} from '../tile-service.mjs';

const points=[0,.001,.002,.02].map((x,i)=>({id:'ABCD'[i],x,y:0,w:[2,2,2,9][i],group:i%2?'乙':'甲',day:'2026-01-0'+(i+1)+'T08:00:00+08:00'}));
const ring=(a,b,c=0,d=1)=>[[a,c],[b,c],[b,d],[a,d],[a,c]];
const polygon=(id,...coordinates)=>({id,g:{type:'Polygon',coordinates}});
const zones=[polygon('base',ring(0,4)),polygon('left',ring(0,2)),polygon('right',ring(1,3)),
  polygon('far',ring(5,6)),polygon('hole',ring(0,4),ring(1,3,.25,.75).reverse())];
const coords={A:[0,0],B:[.001,0],C:[.002,0],D:[.001,.002]};
const roads=['AB','BC','AD','DC'].map((id,i)=>({id,a:id[0],b:id[1],seconds:i<2?10:2,
  g:{type:'LineString',coordinates:[coords[id[0]],coords[id[1]]]}}));
const source=(id,fields)=>({id,name:id,kind:'snapshot',key:'id',...fields});
const site=source('points',{x:'x',y:'y'});
const loaded={sources:[site,source('zones',{geometry:'g'}),source('roads',{geometry:'g'})],data:{points,zones,roads}};
const net={from:'roads',startField:'a',endField:'b',secondsField:'seconds',bidirectional:false,start:'A',end:'C',cost:'meters'};
const cover={from:'zones',ids:['base'],to:'zones',targetIds:['left','right']};
const query=(op,params)=>({from:'points',op,...params});
const run=(op,params)=>calculate(loaded,query(op,params));
const ids=rows=>rows.map(r=>r.id);
const near=(actual,expected,tolerance)=>assert(Math.abs(actual-expected)<=tolerance,actual+' 偏离 '+expected);
const results={};
function record(id,detail){assert(!Object.hasOwn(results,id));results[id]=detail}
const componentNames=JSON.parse(readFileSync(new URL('../package/components.json',import.meta.url))).map(c=>c.exportName);
const targets=Array.from(readFileSync(new URL('../docs/Chora空间应用持续开发任务目标.md',import.meta.url),'utf8')
  .matchAll(/^[|] (P[012]-[0-9]{2}) [|] [^|]+`(Chora[A-Za-z0-9]+)`/gm));
const plan=emptyPlan('站点联动');
plan.sources=[site];plan.maps[0].source='points';
const pins={id:'pins',source:'points',map:'map',type:'Point',name:'站点',label:'id',category:'group',palette:'Safe'};
plan.layers=[pins];
plan.nodes=[{id:'list',component:'ChoraTable',side:'bottom',source:'points',name:'站点明细',config:{targetLayer:'pins'}},
  {id:'dates',component:'ChoraDateRangeControl',side:'top',source:'points',name:'日期',config:{dimension:'day'}},
  {id:'groups',component:'ChoraCategoryControl',side:'top',source:'points',name:'类别',config:{dimension:'group'}}];
plan.controls=defaultControls(plan);
checkPlan(plan);
const view=(layer,rows=points,z=10)=>describe(plan,{...pins,...layer},{pins:{rows}},{},z);
const dense=[points[0],{...points[1],x:0}];
assert.equal(view({},dense).data.length,2);
record('P0-01',{同坐标保留主键:view({},dense).data.map(d=>d.key),标注字段:pins.label});
const interval=run('distance',{a:coords.A,b:coords.B}).meters;
const radius=(center,r)=>ids(run('buffer',{center,radius:r}));
const hits=[radius(coords.A,interval),radius(coords.C,120),radius(coords.A,500),radius([1,1],1)];
assert.deepEqual(hits,[['A','B'],['C','B'],['A','B','C'],[]]);
assert.throws(()=>run('buffer',{center:coords.A,radius:-1}),/非负/);
const shops={sources:[{id:'shops',key:'code',x:'east',y:'north'}],data:{shops:[{code:1,east:0,north:0},{code:2,east:0,north:0},{code:3,east:null,north:0}]}};
assert.deepEqual(ids(calculate(shops,{op:'buffer',from:'shops',center:[0,0],radius:0})),[1,2]);
assert.match(describe(shops,{id:'store',type:'Point',source:'shops'},{store:{rows:shops.data.shops}},{},10).warning,/1 条/);
assert.throws(()=>analysisPlan(loaded,query('buffer',{center:[1,1],radius:1})),/没有可绘制/);
record('P0-02',{边界米:interval,中心与半径:['A 至边界','C 120 米','A 500 米','远处 1 米'],命中:hits,零米商店:[1,2],缺坐标:1});
const nearest=run('nearestEach');
const tied=calculate({...loaded,data:{points:[points[0],points[2]]}},query('nearest',{center:coords.B}));
assert.deepEqual(ids(tied),['A','C']);
assert.deepEqual(nearest[1].ids,['A','C']);assert(nearest.every(r=>!r.ids.includes(r.id)));
assert.deepEqual(ids(run('nearest',{center:coords.B})),['B']);
assert.deepEqual(calculate({sources:[site],data:{points:[]}},query('nearest',{center:coords.A})),[]);
assert.throws(()=>run('nearestEach',{targetIds:[]}),/非空/);
record('P0-03',{逐点:nearest.map(({id,ids})=>[id,ids]),单点并列:ids(tied),单点坐标查询:'B',空目标:'单点返回空，逐点明确拒绝空编号集'});
const disks=[100,200].map(radius=>run('buffers',{ids:['A'],radius})[0]);
for(const [i,d] of disks.entries())near(d.areaM2/(Math.PI*((i+1)*100)**2),1,.01);
for(const from of ['roads','zones'])assert.equal(run('buffers',{from,radius:100})[0].geometry.type,'Polygon');
assert.throws(()=>run('buffers',{radius:0}),/正数/);
assert.throws(()=>calculate(shops,{op:'buffers',from:'shops',radius:10}),/有效/);
record('P0-04',{半径米:[100,200],点缓冲平方米:disks.map(d=>d.areaM2),线与面:'均生成面'});
const samples=[[0,0],[1.5,.5],[2,.5],[3.5,.5]].map(([x,y],id)=>({x,y,id}));
const groups=calculate({...loaded,data:{points:samples,zones}},query('regions',{to:'zones'}));
assert.deepEqual(groups.map(g=>g.count),[4,3,2,0,2]);
assert.deepEqual(groups.at(-1).ids.toSorted(),[0,3]);
assert.equal(new Set(groups.slice(1,3).flatMap(g=>g.ids)).size,3);
assert.throws(()=>checkedRows([...samples,samples[0]],site),/重复/);
record('P0-05',{分区:groups,左右分区合计:5,左右全局去重:3});
const coverage=run('coverage',cover);
near(coverage.coverage,.75,1e-10);near(coverage.coveredM2+coverage.blindM2,coverage.areaM2,.01);
assert.throws(()=>calculate({...loaded,data:{zones:[polygon('base',ring(1,1))]}},{op:'coverage',...cover}),/面积/);
record('P0-06',{覆盖平方米:coverage.coveredM2,基准平方米:coverage.areaM2,覆盖率:coverage.coverage,零面积:'拒绝'});
const gaps=['base','far','right'].map(id=>run('blindSpots',{...cover,targetIds:[id]}));
assert.equal(gaps[0].geometry,null);near(gaps[0].blindM2,0,.01);near(gaps[1].blindM2,coverage.areaM2,.01);
assert.throws(()=>analysisPlan(loaded,query('blindSpots',{...cover,targetIds:['base']})),/没有可绘制几何/);
assert.equal(gaps[2].geometry.type,'MultiPolygon');assert.equal(gaps[2].geometry.coordinates.length,2);
record('P0-07',{完全覆盖盲区平方米:gaps[0].blindM2,完全覆盖出图:'没有可绘制几何',无覆盖平方米:gaps[1].blindM2,中间遮挡后块数:2});
near(interval,111.195,.001);near(run('distance',{a:coords.B,b:coords.B}).meters,0,.001);
assert.throws(()=>run('distance',{a:coords.A,b:[0,91]}),/WGS84/);
record('P0-08',{直线米:interval,重合米:0,越界纬度:'拒绝'});
const area=run('area',{from:'zones',ids:['hole']})[0].areaM2;
assert(area>0&&area<coverage.areaM2);near(area/coverage.areaM2,.75,.0001);
assert.throws(()=>closeSelection([[0,0],[2,2],[0,2],[2,0]]),/intersection/);
assert.throws(()=>calculate({...loaded,data:{zones:[polygon('open',ring(0,4).slice(0,-1))]}},{op:'area',from:'zones'}),/有效/);
record('P0-09',{带洞平方米:area,自交绘制与未闭合面:'均拒绝'});
assert.throws(()=>checkPlan({...plan,layers:[{...pins,palette:'无此色板'}]}),/色板/);
assert.throws(()=>view({measure:'w'},[{...points[0],w:null}]),/数值字段/);
record('P0-10',{数值:view({measure:'w'}).data.map(d=>d.value),缺失度量:'拒绝整层',错误色板:'拒绝'});
assert(plan.controls.some(c=>c.component==='ChoraMapLegend'));
record('P0-11',{分类:[...new Set(view({}).data.map(d=>d.row.group))],图例:plan.controls.find(c=>c.component==='ChoraMapLegend').component});
const box={owner:'map',source:'points',geometry:polygon('sel',ring(0,.01)).g};
const date={owner:'dates',source:'points',field:'day',range:[Date.parse('2026-01-02T00:00:00+08:00'),Date.parse('2026-01-03T23:59:59+08:00')],time:true};
const category={owner:'groups',source:'points',field:'group',values:['乙']};
const selected=[[box],[box,date],[box,date,category],[box,category],[]].map(f=>ids(scoped(plan,{points},f).list.rows));
assert.deepEqual(selected,[['A','B','C'],['B','C'],['B'],['B'],['A','B','C','D']]);
record('P0-12',{圈选加日期加分类移除日期重置:selected});

// 以经线与赤道交点为界，逐张解码，不能将普通 MVT 当作索引瓦片。
const rows=[[-1,1,2],[0,0,4],[0,0,4],[1,-1,7]].map(([lon,lat,value])=>({lon,lat,value}));
const index=spatialIndex(rows);
const server=createServer((req,res)=>tileRequest(new URL(req.url,'http://127.0.0.1'),res,index));
server.listen(0,'127.0.0.1');await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port+'/chora-tiles/sample/';
async function mvt(path){
  const response=await fetch(base+path+'.mvt');assert.equal(response.status,200);
  const features=MVTLoader.parseSync(await response.arrayBuffer(),{mvt:{shape:'geojson',coordinates:'local'}});
  return features.map(f=>f.properties);
}
const totals=cells=>cells.reduce(([n,w],r)=>[n+r.count,w+r.total],[0,0]);
try{
  const world=await mvt('0/0/0');
  const children=await Promise.all(['1/0/0','1/0/1','1/1/0','1/1/1'].map(mvt));
  assert.deepEqual(totals(world),[4,17]);assert.deepEqual(totals(children.flat()),[4,17]);
  const counts=[4,18].map(z=>view({type:'Cluster'},points,z).data.length);
  assert(counts[0]<counts[1]);record('P1-01',{本地点聚合层级4与18:counts,普通四瓦片数量和权重:children.map(totals)});
  assert.deepEqual(children[1],[]);
  const weights=view({type:'Heatmap',measure:'w'}).data.map(d=>d.value);
  assert.deepEqual(weights,[2,2,2,9]);record('P1-02',{热力输入:weights,普通瓦片根级与子级权重:[totals(world)[1],totals(children.flat())[1]],空瓦片:children[1]});
  const grids={};
  for(const [op,low,high] of [['H3',5,12],['Quadbin',8,18]]){
    const pair=[low,high].map(resolution=>run(op,{resolution,includeGeometry:true}));
    for(const cells of pair){
      assert.deepEqual(cells.flatMap(c=>c.ids).sort(),ids(points));
      for(const cell of cells){assert.equal(cell.count,cell.ids.length);assert.equal(cell.geometry.type,'Polygon');
        const ring=cell.geometry.coordinates[0];near(ring.at(-1)[0],ring[0][0],1e-9);near(ring.at(-1)[1],ring[0][1],1e-9)}
    }
    assert.throws(()=>run(op,{resolution:28}));
    grids[op]={级别:[low,high],每格主键:pair.map(cells=>cells.map(c=>c.ids))};
  }
  record('P1-03',{...grids.H3});
  const invalid=await fetch(base+'1/2/0.mvt');assert.equal(invalid.status,400);
  record('P1-04',{...grids.Quadbin,越界普通瓦片:invalid.status});
  const roles=[[120,3],[120,2],[50,2]].map(([radius,minPoints])=>run('clusters',{radius,minPoints}).map(r=>r.role));
  assert.deepEqual(roles,[['border','core','border','noise'],['core','core','core','noise'],Array(4).fill('noise')]);
  assert.throws(()=>run('clusters',{radius:100,minPoints:0}),/邻居数/);record('P1-05',{半径米和最少点数:[[120,3],[120,2],[50,2]],角色:roles});
  const scores=run('hotspots',{radius:250,measure:'w'});
  near(scores[0].giStar,-Math.sqrt(3),1e-9);near(scores[3].giStar,Math.sqrt(3),1e-9);
  assert(run('hotspots',{radius:5000,measure:'w'}).every(r=>r.giStar===null));
  assert.throws(()=>run('hotspots',{radius:250,measure:'y'}),/无方差/);
  record('P1-06',{邻域点数:scores.map(r=>r.count),分数:scores.map(r=>r.giStar),全邻域:'空值',常数权重:'拒算'});
  const short=run('route',net),quick=run('route',{...net,cost:'seconds'});
  assert.deepEqual(short.edges,['AB','BC']);assert.deepEqual(quick.edges,['AD','DC']);assert.equal(quick.seconds,4);
  assert.throws(()=>run('route',{...net,start:'C',end:'A'}),/不可达/);
  record('P1-07',{最短:[short.edges,short.meters],最快:[quick.edges,quick.seconds],逆行:'不可达'});
  const tour=(stops,returnToStart,bidirectional)=>run('tour',{...net,stops,returnToStart,bidirectional});
  const one=tour(['B'],false,false),open=tour(['C','B'],false,false),closed=tour(['C','B'],true,true);
  assert.deepEqual(open.stops,['A','B','C']);assert.deepEqual(closed.stops,['A','B','C','A']);
  near(open.meters,2*one.meters,1e-6);near(closed.meters,open.meters*2,1e-6);
  assert.throws(()=>tour(['B'],true,false),/完整途经路线/);
  record('P1-08',{途经点与总米数:[one,open,closed].map(t=>[t.stops,t.meters]),单行返程:'拒绝'});
  const reach=run('isochrone',{...net,seconds:3});assert.deepEqual(ids(reach.nodes),['A','D']);
  near(reach.segments.find(s=>s.id==='AB').fraction,.3,1e-9);near(reach.segments.find(s=>s.id==='DC').fraction,.5,1e-9);
  assert(reach.segments.every(s=>s.geometry.type==='LineString'));
  assert.throws(()=>run('isochrone',{...net,seconds:3,secondsField:undefined}),/耗时/);
  const threeMinutes=run('isochrone',{...net,seconds:180});
  assert.deepEqual(ids(threeMinutes.nodes).sort(),['A','B','C','D']);
  assert(threeMinutes.segments.every(s=>s.fraction===1));
  record('P1-09',{三分钟节点:ids(threeMinutes.nodes),三秒节点:ids(reach.nodes),三秒路段比例:reach.segments.map(s=>[s.id,s.fraction])});
  const sites=limit=>run('sites',{to:'points',radius:120,limit,measure:'w'});
  assert.deepEqual(sites(1).uncovered,['A','B','C']);assert.deepEqual(sites(2).selected.map(s=>[s.id,s.gain]),[['D',9],['B',6]]);
  assert.throws(()=>run('sites',{to:'points',radius:120,limit:5}),/上限/);
  record('P1-10',{算法:sites(2).method,选址及增量:sites(2).selected.map(s=>[s.id,s.gain]),两处未覆盖:sites(2).uncovered});
  const summary=async bounds=>(await fetch(base+'summary?bbox='+bounds)).json();
  const west=await summary('-2,-2,0,2'),east=await summary('0,-2,2,2');
  assert.deepEqual(west,{count:1,total:2});assert.deepEqual(east,{count:3,total:15});
  await assert.rejects(readRows(async()=>({rows:[{primaryKey:1}],total:2})),/不完整/);
  await assert.rejects(readSource({...site,kind:'ontology'},{points:{rows:points,truncation:true}}),/截断/);
  record('P2-01',{西侧:west,东侧:east,分页不足及截断:'拒绝'});
  const areaFeature={type:'Feature',id:'west',properties:{name:'同名'},geometry:zones[0].g};
  const read=(...features)=>readBoundaries({type:'FeatureCollection',features});
  assert.deepEqual(ids(read(areaFeature,{...areaFeature,id:'east'}).features),['west','east']);
  assert.throws(()=>read(areaFeature,areaFeature),/id/);
  const missing=read({...areaFeature,id:undefined}).features[0].id;
  record('P2-02',{同名不同主键:'保留两区',重复编号:'拒绝',旧导入缺主键时得到:missing});
  const bytes=Buffer.from(await (await fetch(base+'0/0/0.png')).arrayBuffer());
  assert.equal(bytes.subarray(1,4).toString(),'PNG');assert.equal(bytes[25],6);
  const start=bytes.indexOf('IDAT');assert(start>4);
  const rgba=inflateSync(bytes.subarray(start+4,start+4+bytes.readUInt32BE(start-4)));
  assert.equal(rgba.length,16*65);record('P2-03',{普通影像宽高:[bytes.readUInt32BE(16),bytes.readUInt32BE(20)],位深:bytes[24],颜色类型:'RGBA'});
  record('P2-04',{两级网格:grids,逐级主键核对:'均覆盖 A、B、C、D 各一次'});
  const merged=run('union',{from:'zones',ids:['left','right']});near(merged.areaM2,coverage.coveredM2,.01);
  for(const op of ['simplify','transform','concave'])assert.throws(()=>run(op,{from:op==='concave'?'points':'zones'}),/未知空间运算/);
  record('P2-05',{合并平方米:merged.areaM2,输入:'WGS84',未识别:['simplify','transform','concave']});
  const begin=performance.now();const full=await summary('-2,-2,2,2');const elapsed=performance.now()-begin;
  assert.deepEqual(full,{count:rows.length,total:rows.reduce((n,r)=>n+r.value,0)});
  assert.throws(()=>spatialIndex([{lon:0,lat:0,value:null}]),/无效/);
  record('P2-06',{本机HTTP查询毫秒:elapsed,全量:full,同坐标重复行:'两条均计入',空度量:'拒绝'});
}finally{server.close();index.close()}
assert.throws(()=>importProject(JSON.stringify({layers:[pins]})),/format/);
for(const key of ['script','credentials','rows'])assert.throws(()=>checkPlan({...plan,[key]:null}),/数据行、脚本或凭据/);
const old=checkPlan({...plan,version:'carto-map-v1'});assert.equal(old.version,'chora-map-v1');
record('P2-07',{既有声明:old.version,非工作流文件:'拒绝',脚本凭据数据行字段:'全部拒绝'});
const workflow=newFlow();workflow.gridLevel=14;
for(const [key,inputs] of Object.entries({device:{},grid:{source:'device'},map:{source:'grid'}}))workflow.nodes[key]={x:0,y:0,inputs};
const design={...initialDesign,workflow};const saved=exportProject({...design,rows:points});assert(!Object.hasOwn(JSON.parse(saved).panel,'rows'));
const again=importProject(saved);assert.deepEqual(again,design);
const devices=points.map(p=>({id:p.id,longitude:p.x,latitude:p.y}));
const totalsAfter=[devices,devices.slice(0,2)].map(rows=>executeFlow(again,rows,[]).grid.reduce((n,g)=>n+g.devices,0));
assert.deepEqual(totalsAfter,[4,2]);
const invalid=JSON.parse(saved);invalid.panel.workflow.nodes.grid.inputs.source='map';assert.throws(()=>importProject(JSON.stringify(invalid)),/invalid/);
record('P2-08',{导出再导入:'定义一致且无原始行',更换输入后设备数:totalsAfter,错误步骤反馈:'invalid'});

const cases={
  'P0-02':['buffer',{center:coords.A,radius:500}], 'P0-03':['nearestEach'], 'P0-04':['buffers',{radius:100}],
  'P0-05':['regions',{to:'zones'}], 'P0-06':['coverage',cover], 'P0-07':['blindSpots',cover],
  'P0-08':['distance',{a:coords.A,b:coords.B}], 'P0-09':['area',{from:'zones'}],
  'P1-03':['H3',{resolution:12}], 'P1-04':['Quadbin',{resolution:18}], 'P1-05':['clusters',{radius:120,minPoints:3}],
  'P1-06':['hotspots',{radius:250,measure:'w'}], 'P1-07':['route',net], 'P1-08':['tour',{...net,stops:['B','C'],returnToStart:false}],
  'P1-09':['isochrone',{...net,seconds:3}], 'P1-10':['sites',{to:'points',radius:120,limit:2,measure:'w'}]
};
export const previews={};
for(const [id,[op,params]] of Object.entries(cases)){
  const map=analysisPlan(loaded,query(op,params));const data=map.datasets.result.rows;
  assert.equal(map.sources[0].kind,'snapshot');assert.throws(()=>definition(map),/快照/);
  assert(data.length&&data.every(d=>d.geometry));assert.equal(map.nodes[0].config.targetLayer,map.layers[0].id);
  results[id].结果图={运算:op,明细数:data.length,直接保存:'拒绝快照，要求绑定可读来源'};
  previews[id]=map;
}
previews['P0-12']={...plan,datasets:{points:{rows:points,columns:Object.keys(points[0]).map(key=>({key,label:key})),truncation:null}}};
assert.equal(targets.length,30);assert.deepEqual(Object.keys(results),targets.map(m=>m[1]));
for(const [,id,name] of targets)results[id].候选名已登记=componentNames.includes(name);
export const checks={通用组件数:componentNames.length,检查项:results};
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(checks,null,2));
