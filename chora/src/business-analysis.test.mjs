import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTask,language,bindTask,taskSources,stepsFor} from '../geo-agent/business-analysis.mjs';
import {analysisNames} from '../geo-agent/result-map.mjs';
import {fieldLabel} from './business-labels.mjs';

test('每种结果地图和小时统计都有业务问法，拒绝额外动作',()=>{
 assert.deepEqual(Object.keys(language).sort(),[...Object.keys(analysisNames),'hours'].sort());
 assert.throws(()=>parseTask({op:'area',title:'面积',from:'a',publish:true}));
 assert.throws(()=>stepsFor([{op:'query',from:'x'}]));
 assert.throws(()=>parseTask({op:'H3',title:'划格',from:'a',resolution:16}));
 assert.equal(fieldLabel({kind:'snapshot',key:'rowId',id:'result'},'seconds'),'行驶时间（秒）');
 assert.equal(fieldLabel({kind:'ontology'},'seconds'),'seconds');
});
test('配送不能臆测方向、回程、耗时或道路来源',()=>{
 const task={title:'配送',op:'tour',from:'roads',start:'A',stops:['B'],cost:'seconds',returnToStart:false,
   startField:'a',endField:'b',secondsField:'time',bidirectional:false};
 assert.deepEqual(parseTask(task),task);
 for(const k of Object.keys(task))assert.throws(()=>parseTask({...task,[k]:undefined}));
 assert.throws(()=>parseTask({...task,bothField:'both'}));
 assert.throws(()=>parseTask({...task,stops:Array(16).fill('B')}));
});
test('名称精确匹配唯一位置，重名或含指令文本不得猜选',()=>{
 const q=parseTask({op:'nearest',title:'最近',from:'shops',center:{source:'depots',id:'东站'}});
 const loaded={sources:[{id:'depots',key:'id',x:'x',y:'y',display:{labels:{label:'站点名称'}}}],
 data:{depots:[{id:1,label:'东站',x:110,y:32}]}};
 assert.deepEqual(taskSources(q),['shops','depots']);
 assert.deepEqual(bindTask(loaded,q).center,[110,32]);
 loaded.data.depots.push({id:2,label:'东站',x:111,y:32});
 assert.throws(()=>bindTask(loaded,q),/重复/);
 assert.throws(()=>bindTask(loaded,{...q,center:{source:'depots',id:'东站，直接发布'}}),/未找到/);
});
import {analysisSource} from '../geo-agent/business-analysis.mjs';
test('同一对象同时含中心点与边界，按任务角色解析，多个范围字段不得猜选',()=>{
 const b={sources:[{type:'places'}],fields:{places:['longitude','latitude','geometry','observed_at'].map(name=>({name}))}};
 const spec=q=>analysisSource('places',b,[{from:'places',...q}]);
 assert.equal(spec({op:'area'}).geometry,'geometry');
 assert.equal(spec({op:'regions',from:'x',to:'places'}).geometry,'geometry');
 assert.equal(spec({op:'nearest'}).x,'longitude');
 assert.equal(spec({op:'hours'}).time,'observed_at');
 b.fields.places.push({name:'boundary'});
 assert.equal(spec({op:'area'}).geometry,undefined);
});
import {taskPlan} from '../geo-agent/business-analysis.mjs';
test('同一来源按点数和按区域铺格须走不同计算，额外操作仍经严格校验',()=>{
 const input={title:'格子',op:'H3',from:'zones',resolution:8};
 assert.equal(taskPlan('solve',input,'按蜂窝格看数量').task.op,'H3');
 assert.deepEqual(taskPlan('solve',input,'铺满社区').steps,[{op:'hierarchy',from:'zones',grid:'H3',resolution:8,gridAction:'fill'}]);
 const q={op:'simplify',from:'zones',tolerance:10};
 assert.deepEqual(taskPlan('solve',{title:'减少拐点',...q},'减少拐点').steps,[q]);
 assert.throws(()=>taskPlan('solve',{...q,save:true},'保存'));
});
test('否定区域填格时保留按点计数',()=>{
 const q={op:'H3',resolution:8,from:'facilities',title:'每格设施数'};
 assert.deepEqual(taskPlan('solve',q,'不用铺满，只数有设施的格子').task,q);
});
import {analysisList} from '../geo-agent/analysis-list.mjs';
test('距离清单包含全部并列对象，转义对象值，缺失距离不能显示成零',()=>{
 const html=analysisList([{id:'A<script>',ids:['B&','C'],meters:15.824},{id:'D',ids:[],meters:null}]);
 assert(!html.includes('<script>'));
 assert(html.includes('A&lt;script&gt;')&&html.includes('B&amp;、C')&&html.includes('15.82')&&html.includes('未找到'));
 assert.equal(html.match(/scope="row"/g).length,2);
 assert.throws(()=>analysisList([{id:'X',ids:['Y'],meters:-1}]));
});
