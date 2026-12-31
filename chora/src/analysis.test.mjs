import test from 'node:test';
import assert from 'node:assert/strict';
import {cellToParent,latLngToCell} from 'h3-js';
import * as quad from 'quadbin';
import {executeAnalysis} from './analysis/execute.mjs';
import {encodeSteps,exportRecipe,importRecipe,suggest,readFileText} from './analysis/definition.mjs';
import {visibleLabels} from './analysis/symbols.mjs';
import {readFile} from 'node:fs/promises';
import {readGeoTiff} from './analysis/geotiff.mjs';
import {inspectMap,rasterGrid} from './analysis/resources.mjs';
import {queryBoundView,queryView,address,tileOps} from './analysis/tiles.mjs';
import {spatialService,aggregate} from '../analysis-service.mjs';
import {emptyPlan} from './multi/model.mjs';

const points=[0,.001,.002,.02].map((x,i)=>({id:'ABCD'[i],x,y:0,w:i===3?9:2,level:[null,0,2,3][i],group:i%2?'乙':'甲'}));
const ring=(a,b,s=0,n=1)=>[[a,s],[b,s],[b,n],[a,n],[a,s]];
const polygon=(id,...coordinates)=>({id,g:{type:'Polygon',coordinates}});
const zones=[polygon('全区',ring(0,4)),polygon('带洞',ring(0,4),ring(1,3,.25,.75).reverse())];
const covers=[polygon('左',ring(0,2)),polygon('右',ring(1,3))];
const xy={A:[0,0],B:[.001,0],C:[.002,0],D:[.001,.002]};
const roads=['AB','BC','AD','DC'].map((id,i)=>({id,a:id[0],b:id[1],seconds:i<2?10:2,g:{type:'LineString',coordinates:[xy[id[0]],xy[id[1]]]}}));
const sources=['points','zones','covers','roads'].map(id=>({id,kind:'snapshot',name:id,key:'id',...id==='points'?{x:'x',y:'y'}:{geometry:'g'}}));
const data={points,zones,covers,roads},loaded={sources,data};
const run=(op,params={},patch={},live={})=>executeAnalysis({sources,data:{...data,...patch},full:data},encodeSteps([{from:'points',op,...params}]),live);
const near=(x,y,epsilon=1e-6)=>assert(Math.abs(x-y)<epsilon,x+' 偏离 '+y);
const ids=res=>res.rows.map(r=>r.id);
const network={from:'roads',startField:'a',endField:'b',secondsField:'seconds',bidirectional:false,start:'A',cost:'meters'};
const mask={from:'zones',boundaryId:'全区',to:'covers'};
test('P0-01 主副标签和同屏避让不改变明细',()=>{
 const {rows}=run('style',{scale:'category',category:'group',label:'id',subtitle:'group'});
 assert.equal(rows[0].text,'A\n甲');assert.equal(visibleLabels(rows,()=>({x:5,y:0}),d=>d.text,13).length,1);
 assert.equal(visibleLabels(rows,d=>({x:d.geometry.coordinates[0]*1e5,y:1}),d=>d.text,13).length,4);
 assert.throws(()=>run('style',{scale:'category',category:'group',label:'不存在'}),/不可读/);
});
test('P0-02 零米、同坐标、边界、排除中心、无坐标和换源',()=>{
 const meters=run('distance',{}, {},{points:[xy.A,xy.B]}).rows[0].meters;
 const q={centerId:'B',radius:meters,excludeCenter:true};
 assert.deepEqual(ids(run('radius',q)),['A','C']);assert.deepEqual(ids(run('radius',{...q,radius:0})),[]);
 const stores={sources:[{id:'shops',key:'code',x:'lon',y:'lat'}],data:{shops:[{code:1,lon:2,lat:1},{code:2,lon:2,lat:1},{code:3,lon:null,lat:1}]}};
 const v=executeAnalysis(stores,encodeSteps([{op:'radius',from:'shops',radius:0,centerId:1}]));
 assert.deepEqual(ids(v),[1,2]);assert.match(v.summary,/排除 1/);
 assert.throws(()=>run('radius',{...q,centerId:'失效'}),/中心/);
});
test('P0-03 单点和逐点保留并列，排除自身，允许空目标',()=>{
 assert.deepEqual(ids(run('nearest',{centerId:'B'})),['A','C']);assert.deepEqual(run('nearestEach').rows[1].ids,['A','C']);
 assert.deepEqual(run('nearestEach',{to:'covers'},{covers:[]}).rows[0].ids,[]);
 assert.deepEqual(ids(run('nearest',{centerId:'A',to:'covers'},{covers:[]})),[]);
});
test('P0-04 点线面缓冲、非法几何和单位',()=>{
 for(const from of ['points','roads','zones'])assert(run('buffers',{from,radius:50}).rows[0].areaM2>0);
 near(run('buffers',{radius:100}).rows[0].areaM2/run('buffers',{radius:50}).rows[0].areaM2,4,.01);
 assert.throws(()=>run('buffers',{radius:0}),/正数/);
 assert.throws(()=>run('buffers',{from:'zones',radius:1},{zones:[polygon('自交',[[0,0],[1,1],[1,0],[0,1],[0,0]])]}),/无效|自交/);
});
test('P0-05 按分区计入边界、去洞和空区，区分全局去重',()=>{
 const pts=[[0,0],[1.5,.5],[2,.5],[3.5,.5]].map(([x,y],id)=>({x,y,id}));
 const v=run('regions',{to:'zones'},{points:pts,zones:[...zones,...covers,polygon('空区',ring(5,6))]});
 assert.deepEqual(v.rows.map(r=>r.count),[4,2,3,2,0]);assert.match(v.summary,/跨区去重 4/);
});
test('P0-06 至 07 覆盖分子分母、无覆盖、全部和多块盲区',()=>{
 const a=run('coverage',mask).rows[0];near(a.coverage,.75);near(a.coveredM2+a.blindM2,a.areaM2,.01);
 assert.throws(()=>run('coverage',mask,{zones:[polygon('全区',ring(1,1))]}),/面积|无效|退化/);
 assert.match(run('blindSpots',mask,{covers:[zones[0]]}).summary,/无盲区/);
 near(run('blindSpots',mask,{covers:[polygon('远',ring(5,6))]}).rows[0].blindM2,a.areaM2);
 assert.equal(run('blindSpots',mask,{covers:[covers[1]]}).rows[0].geometry.coordinates.length,2);
});
test('P0-08 至 09 绘制、清除、同点和带洞面积',()=>{
 near(run('distance',{},{},{points:[xy.A,xy.B]}).rows[0].meters,111.195,.001);
 near(run('distance',{},{},{points:[xy.A,xy.A]}).rows[0].meters,0);
 assert.throws(()=>run('distance'),/依次点选/);
 const area=run('area',{from:'zones'}).rows;near(area[1].areaM2/area[0].areaM2,.75,.0001);
 near(run('area',{},{},{ring:ring(0,4)}).rows[0].areaM2,area[0].areaM2);
});
test('P0-10 至 11 筛选前后分类同色、阈值等号、渐变、尺寸与缺失',()=>{
 const cat={category:'group',scale:'category'},band={measure:'level',scale:'bands',cuts:[0,2],icon:'pin',sized:true};
 assert.equal(run('style',cat).rows[1].color,run('style',cat,{points:points.slice(1)}).rows[0].color);
 const {rows,legend}=run('style',band);assert.equal(rows[0].color,legend[3][1]);assert.equal(rows[2].color,legend[2][1]);assert(rows[2].radius>rows[1].radius);
 assert.throws(()=>run('style',{...band,cuts:[2,2]}),/递增/);
 assert.equal(new Set(run('style',{measure:'level',scale:'linear'}).rows.map(r=>r.color)).size,4);
});
const sample=Array.from({length:1101},(_,i)=>({id:i,objectId:i%200,lon:(i%41-20)*.002,lat:(i%37-18)*.002,value:i%10,group:i%2?'甲':'乙'}));
const bounds=[-.06,-.06,.06,.06];
const exact=sample.reduce((n,r)=>n+r.value,0);
const signal=new AbortController().signal;
const service=spatialService(sample);
const request=async path=>Response.json(service(new URL(path,'http://localhost')));
for(const [i,op] of tileOps.entries())test('P1-0'+(i+1)+' '+op+' 跨瓦片无重计、缩放、逐格核对和空范围',async()=>{
 const call=(z,b=bounds)=>queryView({op,from:'sample'},b,z,signal,request);
 const a=await call(6),b=await call(12);assert(b.rows.length>a.rows.length);assert(b.resolution>a.resolution);
 for(const t of [a,b]){
  assert.equal(t.count,sample.length);assert.equal(t.weight,exact);
  assert.equal(t.rows.reduce((v,r)=>v+r.count,0),sample.length);
  if(['h3Tile','quadTile'].includes(op)){
   const expected=new Map();for(const p of sample){const z=t.resolution,[x,y]=address([p.lon,p.lat],z);
    const id=op==='h3Tile'?latLngToCell(p.lat,p.lon,z):quad.bigIntToHex(quad.tileToCell({x,y,z}));
    expected.set(id,(expected.get(id)??0)+1)}
   for(const r of t.rows){assert.equal(r.count,expected.get(r.id));const ring=r.geometry.coordinates[0];assert.deepEqual(ring[0],ring.at(-1))}
  }
 }
 assert.equal((await call(12,[20,20,20.01,20.01])).count,0);
});
test('P1-05 至 06 聚类调参，局部权重与无分数',()=>{
 const c=run('clusters',{radius:120,minPoints:3});assert.deepEqual(c.rows.map(r=>r.role),['边界','核心','边界','噪声']);
 assert(run('clusters',{radius:50,minPoints:2}).rows.every(r=>r.role==='噪声'));
 near(run('hotspots',{radius:250,measure:'w'}).rows[0].giStar,-Math.sqrt(3));
 assert.match(run('hotspots',{radius:250,measure:'w'},{points:points.slice(0,3)}).summary,/无可用分数/);
 assert(run('hotspots',{radius:3000,measure:'w'}).rows.every(r=>r.giStar===null));
});
test('P1-07 至 09 路网起终、方向、返程、末段截取',()=>{
 assert.deepEqual(run('route',{...network,end:'C'}).rows[0].edges,['AB','BC']);
 assert.deepEqual(run('route',{...network,end:'C',cost:'seconds'}).rows[0].edges,['AD','DC']);
 assert.throws(()=>run('route',{...network,start:'C',end:'A'}),/不可达/);
 const tour={...network,stops:['B','C'],returnToStart:true};assert.throws(()=>run('tour',tour),/通行方向/);
 assert.deepEqual(run('tour',{...tour,bidirectional:true}).rows[0].stops,['A','B','C','A']);
 const parts=run('isochrone',{...network,seconds:3}).rows;near(parts.find(r=>r.id==='AB').fraction,.3);near(parts.find(r=>r.id==='DC').fraction,.5);
});
test('P1-10 贪心选址、增量与上限',()=>{
 const q={radius:120,limit:2,measure:'w',to:'points'};
 const selected=run('sites',q);assert.deepEqual(selected.rows.map(r=>[r.id,r.gain]),[['D',9],['B',6]]);assert.match(selected.summary,/不保证/);
 assert.deepEqual(ids(run('sites',{...q,limit:1})),['D']);
});
test('P2-01 视野、分类、权限收窄、分页不全、取消、失败',async()=>{
 const q={from:'sample',op:'query'};const get=fn=>queryView(q,bounds,10,signal,fn);
 assert.equal((await get(request)).rows.length,1101);
 const restricted=spatialService(sample.slice(0,3));assert.equal((await get(async p=>Response.json(restricted(new URL(p,'http://localhost'))))).count,3);
 assert.equal((await queryView({...q,group:'甲'},bounds,10,signal,request)).count,550);
 await assert.rejects(get(async()=>new Response('',{status:403})),/没有读取权限/);
 await assert.rejects(get(async()=>Response.json({total:1,count:1,weight:1,rows:[]})),/分页不完整/);
 await assert.rejects(queryView({...q,op:'quadTile'},bounds,10,signal,async()=>new Response('',{status:500})),/查询失败/);
 const stopped=new AbortController();stopped.abort();await assert.rejects(queryView(q,bounds,10,stopped.signal,async(p,o)=>o.signal.throwIfAborted()),{name:'AbortError'});
});
test('P2-02 真实编号和版本唯一匹配，同名不推断',()=>{
 const areas=zones.map((z,i)=>({...z,name:'同名',code:'008',v:i+1}));
 const q={from:'zones',field:'code',versionField:'v',equals:2,boundaryId:'008'};
 assert.deepEqual(ids(run('boundary',q,{zones:areas})),['带洞']);
 assert.throws(()=>run('boundary',q,{zones:areas.map(r=>({...r,v:2}))}),/唯一/);
 assert.throws(()=>run('boundary',{...q,boundaryId:'同名'},{zones:areas}),/唯一/);
});
test('P2-03 行序、单位、无数据和范围外',()=>{
 const raster=rasterGrid({crs:'EPSG:4326',bounds:[0,0,2,2],bands:[{name:'温度',unit:'℃',nodata:-99,values:[[0,20],[12,-99]]}]});
 const read=position=>run('raster',{band:'温度'},{},{raster,position}).summary;
 assert.match(read([0,2]),/0 ℃/);assert.match(read([1,1]),/无数据/);assert.match(read([2,1]),/超出/);
 assert.throws(()=>rasterGrid({type:'PNG'}),/数值栅格/);
});
test('P2-04 两种格网父子、邻域、填充、层级边界与去重',()=>{
 const pts=points.map((p,i)=>({...p,x:116.28+i*.0002,y:39.95+i*.00024}));
 for(const grid of ['H3','Quadbin']){
  const q={grid,resolution:grid==='H3'?10:17};
  for(const gridAction of ['parent','children','neighbors']){
   const {rows}=run('hierarchy',{...q,gridAction},{points:pts});assert.deepEqual(rows.flatMap(r=>r.ids).sort(),['A','B','C','D']);
   if(grid==='H3'&&gridAction==='children')for(const c of rows)assert.deepEqual(c.origin,[cellToParent(c.id,q.resolution)]);
  }
  assert(run('hierarchy',{...q,gridAction:'fill',from:'zones'},{zones:[polygon('区',ring(0,.002,0,.002))]}).rows.length>0);
  assert.throws(()=>run('hierarchy',{...q,resolution:0,gridAction:'parent'}),/层级边界/);
 }
});
test('P2-05 简化、投影、凹包与共线失败',()=>{
 const reduced=run('simplify',{from:'zones',tolerance:5},{zones:[polygon('区',[[0,0],[.01,.00001],[.02,0],[.02,.01],[0,.01],[0,0]])]}).rows[0];assert(reduced.after<reduced.before);
 const projection=run('transform').rows[1];assert.equal(projection.crs,'EPSG:3857');near(projection.coordinates[0],111.31949,.001);
 assert.throws(()=>run('concave',{maxEdge:400}),/共线/);
 assert.equal(run('concave',{maxEdge:400},{points:points.map(p=>({...p,x:xy[p.id][0],y:xy[p.id][1]}))}).rows[0].geometry.type,'Polygon');
});
test('P2-06 数据端聚合核对去重、空值、过滤',async()=>{
 const rows=[{objectId:1,value:2,group:'甲'},{objectId:1,value:null,group:'甲'},{objectId:3,value:null,group:'乙'}];
 assert.deepEqual(aggregate(rows),[{id:'甲',count:2,distinct:1,missing:1,weight:2},{id:'乙',count:1,distinct:1,missing:1,weight:null}]);
 const result=await queryView({from:'sample',op:'aggregate',group:'乙'},bounds,10,signal,request);
 assert.equal(result.rows[0].distinct,100);assert.equal(result.weight,sample.filter(p=>p.group==='乙').reduce((n,r)=>n+r.value,0));
});
test('P2-07 导入只读本地配置，列出待重绑项，拒绝脚本和数据',()=>{
 const map={config:{visState:{layers:[{type:'point',config:{dataId:'places',label:'位置',color:[44,95,149],visConfig:{opacity:.7,radius:9}}}]}}};
 const inspected=inspectMap(map);assert.deepEqual(inspected.layers[0].pending,['visConfig.opacity']);
 assert.equal(run('importMap',{field:'位置'},{},{map:inspected}).rows[0].color,'#2c5f95');
 for(const k of ['script','rows','credentials','html'])assert.throws(()=>inspectMap({...map,[k]:{}}),/移除/);
 assert.throws(()=>inspectMap({...map,url:'https://example.org'}),/移除/);
 assert.throws(()=>readFileText('无效'),/JSON/);
});
test('P2-08 独立配置无原始行，来源变化重算，权限或字段变更阻断，错误定位',()=>{
 const steps=[{op:'filter',from:'points',field:'group',equals:'甲'},{op:'buffers',from:'@previous',radius:100}];
 const file=exportRecipe(loaded,steps);assert(!/rows|coordinates|datasets/.test(JSON.stringify(file)));
 const replay=input=>executeAnalysis(input,encodeSteps(importRecipe(input,JSON.parse(JSON.stringify(file)))));
 assert.equal(replay(loaded).rows.length,2);assert.equal(replay({sources,data:{points:points.slice(0,1)}}).rows.length,1);
 assert.throws(()=>replay({sources:[],data:{}}),/第 1 步/);assert.throws(()=>replay({sources:[{...sources[0],x:'lon'}],data}),/字段已变化/);
 assert.throws(()=>executeAnalysis(loaded,encodeSteps([steps[0],{...steps[1],radius:0}])),/第 2 步/);
 assert.throws(()=>importRecipe(loaded,{...file,rows:points}),/无效/);assert.throws(()=>exportRecipe(loaded,[{op:'distance',from:'points'}]),/临时/);
 assert(!Object.hasOwn(emptyPlan(),'analysis'));
});
test('明确单位才能带入参数，未识别不猜来源',()=>{
 assert.deepEqual(suggest('查看周围 0.25 公里的其他位置'),{op:'radius',radius:250,excludeCenter:true});
 assert.throws(()=>suggest('半径 -30 米'),/不能为负/);
 assert.deepEqual(suggest('附近有哪些商店'),{op:'radius'});assert.throws(()=>suggest('给我看看'),/未识别/);
});

test('P2-03 独立 libtiff 双波段文件的行序、单位、边界、负值、零值和无数据',async()=>{
 const bytes=await readFile(new URL('../evaluation/chora-bands.tif',import.meta.url));
 const raster=await readGeoTiff(Uint8Array.from(bytes).buffer);
 assert.deepEqual(raster.bounds,[-.015,-.01,.015,.01]);
 assert.deepEqual(raster.bands,[{name:'温度',unit:'℃',nodata:-9999,values:[[0,25,26],[28,-9999,31]]},
   {name:'高度',unit:'米',nodata:-9999,values:[[101,102,103],[-4,0,130]]}]);
 const read=(band,position)=>run('raster',{band},{},{raster,position}).summary;
 assert.equal(read('温度',[-.015,.01]),'温度 · 0 ℃');assert.equal(read('温度',[0,0]),'温度 · 无数据');
 assert.equal(read('高度',[-.01,-.001]),'高度 · -4 米');assert.equal(read('高度',[0,-.001]),'高度 · 0 米');
 assert.match(read('温度',[.015,0]),/超出/);assert.match(read('高度',[0,-.01]),/超出/);
});
test('P2-03 拒绝损坏文件、缺单位、非 4326、无数据值缺失及超限',async()=>{
 const bytes=await readFile(new URL('../evaluation/chora-bands.tif',import.meta.url));
 const change=(before,after)=>{
   const b=Buffer.from(bytes),at=b.indexOf(before);assert(at>=0);assert.equal(before.length,after.length);
   Buffer.from(after).copy(b,at);return readGeoTiff(Uint8Array.from(b).buffer);
 };
 await assert.rejects(change('UNITTYPE','NOT_UNIT'),/单位/);
 await assert.rejects(change(Buffer.from([230,16]),Buffer.from([17,15])),/4326/);
 await assert.rejects(change('-9999','     '),/无数据值/);
 await assert.rejects(readGeoTiff(new ArrayBuffer(32)),/解析/);
 await assert.rejects(readGeoTiff(new ArrayBuffer(2000001)),/2 MB/);
});
test('P2-07 编辑器空绘制集合、外层待核对字段与点线面重绑',()=>{
 const config={version:'v1',config:{visState:{editor:{features:[]},layers:['line','geojson','heatmap'].map(type=>({type,config:{label:type}}))}}};
 const map=inspectMap({keplerMapConfig:config,description:'说明',title:'测试'});
 assert.match(map.notice,/description/);assert.match(map.notice,/title/);assert(!map.layers[2].convertible);
 assert.throws(()=>run('importMap',{field:'line'},{},{map}),/几何类型/);
 assert.equal(run('importMap',{field:'line',from:'roads'},{},{map}).rows.length,roads.length);
 for(const from of ['points','zones','roads'])assert.equal(run('importMap',{field:'geojson',from},{},{map}).rows.length,data[from].length);
 assert.throws(()=>inspectMap({...config,description:'<script>'}),/移除/);
 assert.throws(()=>inspectMap({...config,features:[]}),/移除/);
 config.config.visState.editor.features.push({type:'Feature'});assert.throws(()=>inspectMap(config),/移除/);
});
test('P2-01 配置来源须一致，拒绝缺修订、跨页换源和恢复样本',async()=>{
 const step={op:'query',from:'sites'};
 const get=(id,read)=>queryBoundView(step,id,bounds,10,signal,read);
 await assert.rejects(get('other',request),/来源已变化/);await assert.rejects(get('sample',request),/来源已变化/);
 await assert.rejects(get('sites',request),/修订已变化/);
 let page=0;
 await assert.rejects(get('sites',async path=>{
   const r=await request(path);r.headers.set('X-Chora-Revision',String(++page));return r;
 }),/修订已变化/);
 assert.equal(page,2);
});
test('P1-04 与 P2-06 拒绝瓦片权重、分类去重数和分页统计不一致',async()=>{
 const broken=(op,alter)=>queryView({op,from:'sample'},bounds,10,signal,async path=>{
   const answer=await (await request(path)).json();alter(answer,path);return Response.json(answer);
 });
 await assert.rejects(broken('quadTile',p=>p.weight++),/瓦片层级或统计/);
 await assert.rejects(broken('aggregate',p=>p.rows[0].distinct=p.count+1),/分组或去重/);
 await assert.rejects(broken('query',(p,path)=>{if(path.includes('offset=500'))p.weight++}),/分页统计/);
});
