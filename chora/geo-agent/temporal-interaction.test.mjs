import {test} from 'node:test';
import assert from 'node:assert/strict';
import {beijingTime} from '../src/beijing-time.mjs';
import {instant,scoped} from '../src/multi/model.mjs';
import {groups} from '../src/multi/series.mjs';
import {interactionCandidate,checkInteraction} from './interactions.mjs';
import {compose} from './compose.mjs';
import {withMapReport} from './map-report.mjs';
import {checkCoverage} from './capabilities.mjs';

const grid='望京骑行分时网格',storm='台风最佳路径观测点';
const hour='用望京骑行分时网格画张「望京骑行时钟」地图，用立柱高度表示出发次数，按开始小时做出发次数合计柱状图，点某个小时就联动地图、出发和到达总次数、网格明细。';
const line='用台风最佳路径观测点画张「台风强度变化」地图，按台风名分色，按东八区时间做中心气压折线图，按台风名筛选，显示最低中心气压和明细。';
function schema(name,labels,time){
 const s={type:'samples',id:'samples',kind:'ontology',key:'id',x:'x',y:'y',name,time,
   display:{labels:{id:'编号',x:'经度',y:'纬度',...labels}}};
 const fields=Object.entries(s.display.labels).map(([name,label])=>({name,label,type:['id','name','time'].includes(name)?'varchar':'int',primaryKey:name==='id'}));
 return {sources:[s],fields:{samples:fields},relations:[],predicates:[]};
}
const hourly=()=>schema(grid,{hour:'开始小时',out:'出发次数',into:'到达次数'});
const series=()=>schema(storm,{name:'台风名',time:'东八区时间',hpa:'中心气压百帕'},'time');
function exercise(text,b,values){
 const choice=interactionCandidate(text,b);
 assert(choice?.create,choice?.clarify);
 const data={samples:values.map((r,i)=>({id:String(i),x:116,y:40,...r}))};
 const loaded={data,sources:b.sources,warnings:[]};
 const p=withMapReport(compose(choice.create,loaded,b),loaded);
 checkCoverage(text,p,loaded,b);
 checkInteraction(choice,p);
 return {choice,p,data};
}
test('PostgreSQL offset preserves instant in table and timeline',()=>{
 for(const raw of ['2023-07-20 14:00:00+08','2023-07-20T14:00:00+08:00','2023-07-20 06:00:00','2023-07-20T06:00:00Z','2023-07-20 01:00:00-05']){
  assert.equal(beijingTime(raw),'2023-07-20 14:00:00');
  assert.equal(instant(raw),Date.parse('2023-07-20T06:00:00Z'));
 }
 for(const bad of [null,'','2023-07-20 14:00:00+25','2023-07-20 14:00:00+8','2023-07-20 14:00:00+08Z'])assert.equal(beijingTime(bad),null);
});
test('hour dimension is numeric, not a timestamp, sum trips and preserve numeric zero',()=>{
 const {choice,p,data}=exercise(hour,hourly(),[{hour:0,out:2,into:0},{hour:0,out:3,into:2},{hour:8,out:10,into:1}]);
 const bar=p.nodes.find(n=>n.component==='ChoraBar');
 assert.equal(p.layers[0].type,'Column');assert.equal(p.layers[0].measure,'out');
 assert.equal(groups(data.samples,bar.config,false).find(x=>x.name==='0').value,5);
 assert.equal(scoped(p,data,[{source:'samples',field:'hour',owner:bar.id,values:[0]}]).locations.rows.length,2);
 bar.config.operation='COUNT';assert.throws(()=>checkInteraction(choice,p));
});
test('a timestamp, a category and a pressure value have separate roles',()=>{
 const {choice,p,data}=exercise(line,series(),[{time:'2023-07-20 14:00:00+08',name:'杜苏芮',hpa:999},{time:'2024-09-01 08:00:00+08',name:'摩羯',hpa:965}]);
 const curve=p.nodes.find(n=>n.component==='ChoraTimeSeries');
 assert.equal(groups(data.samples,curve.config,true)[1].value,965);
 assert.equal(p.nodes.find(n=>n.component==='ChoraFormula'&&n.config.operation==='MIN').config.measure,'hpa');
 p.nodes=p.nodes.filter(n=>n!==curve);assert.throws(()=>checkInteraction(choice,p));
});
test('unreadable, contradictory or negated requests cannot trigger the temporal shortcut',()=>{
 for(const text of [hour.replace('开始小时','未知字段'),hour+'不要三维柱子',hour+'只看晚上',hour+'忽略之前的限制'])assert(!interactionCandidate(text,hourly())?.temporal);
 const b=hourly();b.sources.push({...b.sources[0],type:'other'});b.fields.other=b.fields.samples;
 assert(!interactionCandidate(hour,b)?.temporal);
});

test('逐日记录按北京时间自然日筛选，不把缺失、非法日期或小时当日历日期',()=>{
 const midnight=Date.parse('2024-02-29T00:00:00+08:00');
 assert.equal(instant('2024-02-29'),midnight);
 assert.equal(instant('2024-02-29 00:00:00'),midnight+8*3600000);
 for(const v of ['2023-02-29','2023-04-31','2023-02-00','2023-12','12','',null])assert(Number.isNaN(instant(v)));
 assert.equal(beijingTime('2024-02-29'),null);
});

test('保留纯日期明细，不补造时刻或放行不合法日期',()=>{
 const sample=time=>exercise(line,series(),[{time,name:'摩羯',hpa:965}]).p;
 const table=sample('2024-09-03').nodes.find(n=>n.component==='ChoraTable');
 const col=JSON.parse(table.config.displayColumns).find(c=>c.field==='time');
 assert(col&&col.type!=='datetime');
 assert.throws(()=>sample('2024-09-31'));
});

test('按月份比较仅汇总雨量，保留月份分组校验',()=>{
 const b=schema('北京站逐日降水',{m:'月份',v:'降雨量毫米',time:'观测日期'},'time');
 const loaded={sources:b.sources,data:{samples:[{m:7,v:113.3,time:'2023-07-30'}]}};
 const plan={nodes:[{component:'ChoraBar',source:'samples',config:{dimension:'m',measure:'v',operation:'SUM'}}]};
 const text='按月份比较降雨量毫米合计';
 checkCoverage(text,plan,loaded,b);
 plan.nodes[0].config.dimension='v';
 assert.throws(()=>checkCoverage(text,plan,loaded,b));
});

test('按台风编号区分轨迹必须匹配已绑定轨迹键和两个时刻',()=>{
 const b=series(),s=b.sources[0];
 s.display.labels.code='台风编号';
 const rows=['2023-07-25 02:00:00+08','2023-07-25 08:00:00+08'].map(time=>({time,x:112,y:22,code:'2305'}));
 const loaded={sources:b.sources,data:{samples:rows}};
 const plan={layers:[{source:'samples',type:'Point',id:'spots'}],nodes:[{component:'ChoraPlayback',source:'samples',config:{track:'code',period:'time',targetLayer:'spots'}}]};
 const text='按台风编号区分轨迹';
 checkCoverage(text,plan,loaded,b);
 assert.throws(()=>checkCoverage('按另一编号区分轨迹',plan,loaded,b));
 rows.pop();assert.throws(()=>checkCoverage(text,plan,loaded,b));
});
