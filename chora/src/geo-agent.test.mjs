import {test} from 'node:test';
import assert from 'node:assert/strict';
import {load,relationsFor} from '../geo-agent/sources.mjs';
import {compose,evaluate} from '../geo-agent/compose.mjs';
import {calculate} from '../geo-agent/spatial.mjs';
import {reopen,save} from '../geo-agent/assets.mjs';
import {client} from '../geo-agent/client.mjs';
import {kinds} from './multi/model.mjs';

const source=(id,extra={})=>({type:id,kind:'ontology',name:id,key:'pk',id,display:{labels:{pk:'标识'}},...extra});
const bindings={sources:[],relations:[{parent:{type:'hub',field:'pk'},child:{type:'arrivals',field:'dest'}}],predicates:[]};
const area={type:'Polygon',coordinates:[[[0,0],[4,0],[4,1],[1,1],[1,4],[0,4],[0,0]]]};
const data={hub:[{pk:1,e:0,n:1,x2:1,y2:1},{pk:2,e:2,n:2,x2:1,y2:2}],
 arrivals:[{pk:'a',dest:1,ts:'2026-11-29T16:15:00Z'},{pk:'b',dest:1,ts:'2026-11-29T16:40:00Z'}],
 borough:[{pk:'zone',shape:area}],lines:[{pk:'route',shape:{type:'LineString',coordinates:[[1,1],[2,1]]}}],tile:[]};
const sources=[source('hub',{x:'e',y:'n'}),source('arrivals',{time:'ts',display:{labels:{pk:'记录',dest:'目的地',ts:'时间'}}}),
 source('borough',{geometry:'shape'}),source('lines',{geometry:'shape'}),{id:'tile',type:'sample',kind:'tile'}];
const loaded={data,sources,warnings:[]};
const view=(type,id)=>({type,source:id});
test('多地图、控件与联动目标使用同一份声明，拒绝跨来源轨迹',()=>{
 const maps=['left','right'].map(id=>({id,source:'hub',syncGroup:'paired'}));
 const layers=maps.map(({id})=>({id:id+'Pin',map:id,type:'Point',source:'hub'}));
 const controls=[{id:'layers',component:'ChoraLayerManager',map:'right'}];
 const plan=compose({maps,layers,controls},loaded,bindings);
 assert.deepEqual(plan.maps,maps);
 assert.deepEqual(plan.controls,controls);
 assert.throws(()=>compose({maps,layers,nodes:[{id:'time',component:'ChoraPlayback',source:'arrivals',
   config:{period:'ts',track:'dest',targetLayer:'leftPin'}}]},loaded,bindings),/轨迹/);
});
test('不同本体的 12 类图层，同源重复、样式与聚合成员隔离',()=>{
 const layers=Object.keys(kinds).map(type=>view(type,type.endsWith('Tile')?'tile':
   ['Polygon','Choropleth'].includes(type)?'borough':type==='Line'?'lines':'hub'));
 Object.assign(layers.find(l=>l.type==='Arc'),{targetX:'x2',targetY:'y2'});
 layers.push({...view('Point','hub'),where:'pk',equals:'2',color:'#ef1234'});
 const p=compose({layers},loaded,bindings);
 assert.equal(new Set(p.layers.map(l=>l.type)).size,12);
 const pins=p.layers.filter(l=>l.type==='Point');
 assert.equal(pins.length,2);
 assert.notEqual(pins[0].color,pins[1].color);
 assert.equal(p.layers.at(-1).type,'Arc');
 const output=evaluate(p,data);
 assert.equal(output.layers.find(l=>l.id===pins[1].id).count,1);
 for(const t of ['H3','Quadbin','Choropleth','Column','Heatmap'])assert.equal(output.layers.find(l=>l.type===t).total,2);
 assert.equal(output.layers.find(l=>l.type==='Arc').count,2);
});
test('跨源相交和外键筛选联动，空选、清除与条件交集',()=>{
 const p=compose({},loaded,bindings);
 const count=filters=>evaluate(p,data,filters).widgets.find(n=>p.nodes.find(a=>a.id===n.id).source==='arrivals').count;
 const select={source:'borough',owner:p.layers.find(l=>l.source==='borough').id,values:['zone']};
 assert.equal(count([select]),2);
 assert.equal(count([select,{source:'hub',owner:'map',values:[2]}]),0);
 assert.equal(count([{...select,values:[]}]),0);
 assert.equal(count([]),2);
 assert.throws(()=>relationsFor({...loaded,data:{...data,arrivals:[{dest:'1'}]}},bindings),/键类型/);
 assert(!relationsFor(loaded,{relations:[]}).some(r=>r.kind==='key'));
});
test('距离、半径、最近邻、凹面、边界、时区和两类格网',()=>{
 const run=(op,options)=>calculate(loaded,{op,from:'hub',...options});
 assert.equal(run('distance',{a:[0,0],b:[0,0]}).meters,0);
 assert.equal(Math.round(run('distance',{a:[0,0],b:[0,1]}).meters),111195);
 assert.deepEqual(run('nearest',{center:[2,2]}),[{id:2,meters:0}]);
 assert.deepEqual(run('buffer',{center:[0,1],radius:0}),[{id:1,meters:0}]);
 assert.deepEqual(run('intersects',{geometry:area}),[1]);
 assert.deepEqual(run('regions',{to:'borough'}),[{id:'zone',count:1,ids:[1]}]);
 for(const op of ['Quadbin','H3'])assert.deepEqual(run(op).flatMap(cell=>cell.ids).sort(),[1,2]);
 assert.deepEqual(run('hours',{from:'arrivals'}),{'2026-11-30T00:00:00+08:00':2});
 assert.throws(()=>run('buffer',{radius:-1}),/半径/);
 assert.throws(()=>run('distance',{a:[181,1],b:[1,0]}),/WGS84/);
});
test('指标只读已发布结果，拒绝部分返回及重复主键',async()=>{
 const api=async path=>path.endsWith('queryById')?{data:{status:'PUBLISHED'}}:{data:{rows:data.hub}};
 const specs=[{id:'m',kind:'metric',type:'regional',key:'pk',x:'e',y:'n'}];
 const use=reader=>load(reader,specs,bindings,[]);
 const full=await use(api);
 assert.equal(compose({},full,bindings).layers[0].type,'Point');
 for(const reply of [{partial:true},{data:{rows:[data.hub[0],data.hub[0]]}}]){
   await assert.rejects(use(path=>path.endsWith('execute')?reply:api(path)),/不完整|重复/);
 }
 await assert.rejects(use(()=>({data:{status:'DRAFT'}})),/未发布/);
});
test('只读字段白名单、分页改变、来源拒绝与无权限降级',async()=>{
 const schema={classes:[{className:'hub',attrs:[{name:'pk',primaryKey:true}]}]};
 const api=(path,{body})=>{
   if(path.endsWith('schema'))return schema;
   return {data:[data.hub[body.pagenum-1]],total_page:2,cur_page:body.pagenum,total_count:2,readable_fields:['pk','e','n']};
 };
 const spec={type:'hub',x:'e',y:'n'};
 const read=reader=>load(reader,[spec,'hidden'],bindings,[]);
 const result=await read(api);
 assert.equal(result.warnings.length,1);
 assert.deepEqual(result.data.hub.map(r=>Object.keys(r)),[['pk','e','n'],['pk','e','n']]);
 await assert.rejects(read((path,o)=>o.body.pagenum===2?{...api(path,o),total_count:4}:api(path,o)),/变化/);
 assert.throws(()=>client('','',''),/身份/);
 await assert.rejects(load(api,[{id:'areas',kind:'zones'}],bindings,[]),/未配置/);
});
test('不覆盖已变更的投影，不允许行数据写入，绑定不匹配拒绝重开',async()=>{
 const p=compose({},loaded,bindings);
 await assert.rejects(save(async()=>assert.fail(),{...p,datasets:{}}),/数据行/);
 await assert.rejects(reopen(async()=>({projection:{componentId:'chora:ChoraMap',config:{definition:JSON.stringify(p)},data:{}}}),'saved-multimap-abc'),/绑定/);
 const original=compose({title:'旧版',layers:[view('Point','hub')]},loaded,bindings);
 let writes=0;
 const api=async (path,options)=>{
   if(options?.method==='PUT')writes++;
   return {projection:{componentId:'chora:ChoraMap',config:{definition:JSON.stringify(original)},
    data:Object.fromEntries(original.sources.filter(s=>s.kind==='ontology').map(s=>[s.id,{source:{type:{kind:'PlatformObjectType',id:'platform:ObjectType'}},read:'instances',params:{className:{literal:s.type}}}]))}};
 };
 await assert.rejects(save(api,p),/新版本/);
 assert.equal(writes,0);
});
