import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyPlan} from '../../src/multi/model.mjs';
import {propose,replaceSource} from './rebind.mjs';
function fixture(){
 const p=emptyPlan('车间');
 p.sources=[{id:'m',type:'machines',kind:'ontology',key:'id',x:'x',y:'y',display:{labels:{id:'编号',x:'经度',y:'纬度',n:'名称',value:'功率（kW）'}}}];
 p.layers=[{id:'pt',map:'map',source:'m',type:'Point',label:'n',measure:'value',infoFields:'["value",{"field":"n"}]'}];
 p.nodes=[{id:'list',source:'m',component:'ChoraTable',config:{displayColumns:'[{"field":"value","title":"数值"}]',targetLayer:'pt'}}];
 const c={className:'current',attrs:[['code','编号'],['longitude','经度'],['latitude','纬度'],['name','名称'],['power','功率（kW）']].map(([name,attrDesc],i)=>({name,attrDesc,type:i===3?'varchar':'double',primaryKey:i===0}))};
 return {p,c};
}
test('换源保留图层标识、展示标签和定位绑定，原图不变',()=>{
 const {p,c}=fixture(),old=structuredClone(p);
 const choices=propose(p,'m',c);
 const next=replaceSource(p,'m',c,Object.fromEntries(choices.map(v=>[v.key,v.auto])));
 assert.deepEqual(p,old);
 assert.equal(next.sources[0].key,'code');
 assert.equal(next.layers[0].measure,'power');
 assert.equal(next.layers[0].label,'name');
 assert.deepEqual(JSON.parse(next.layers[0].infoFields),['power',{field:'name'}]);
 assert.equal(next.nodes[0].config.targetLayer,'pt');
 assert.equal(JSON.parse(next.nodes[0].config.displayColumns)[0].field,'power');
});
test('同义冲突、单位不符、文本数值、跨本体依赖不会静默替换',()=>{
 const {p,c}=fixture(),value=()=>propose(p,'m',c).find(r=>r.key==='value');
 c.attrs.push({...c.attrs.at(-1),name:'other'});
 assert.equal(value().auto,'');
 c.attrs.pop();c.attrs[4].attrDesc='功率（W）';
 assert.ok(!value().options.some(a=>a.name==='power'));
 c.attrs[4].type='varchar';c.attrs[4].attrDesc='功率（kW）';
 assert.equal(value().auto,'');
 assert.throws(()=>replaceSource(p,'m',c,{}),/选择/);
 p.maps[0].focus={source:'m',id:'old'};
 assert.throws(()=>propose(p,'m',c),/定位/);
});
import {designIntent,advise} from './field-design.mjs';
import {businessPlan} from '../../portable/business-focus.mjs';
test('同屏标记碰撞、时序叠点、符号约束和分散点位分别推荐',()=>{
 const opts=['Column','Bubble','Color','Heatmap'];
 const rows=[{x:1,y:1,v:3},{x:2,y:2,v:8}];
 const src={x:'x',y:'y'};
 const style=(arr,p)=>advise(opts,arr,'v',p,src,14).options[0];
 assert.equal(style(rows,([x,y])=>({x,y})),'Heatmap');
 assert.equal(style(rows,([x,y])=>({x:x*100,y})),'Bubble');
 assert.equal(style([...rows,rows[0]],null),'Color');
 assert.equal(advise(['Color'],rows,'v',null,src,14).options[0],'Color');
});
test('选中字段驱动搭建，助手只能选风格，保留原方案和输入字段',()=>{
 const {p}=fixture(),original=structuredClone(p);
 const s={p,active:{value:'pt'},data:{value:{m:[{value:100},{value:200}]}}};
 const f={key:'value',numeric:true,label:'功率',source:'m'};
 assert.throws(()=>designIntent(s,f,'删除低值'),/可视化/);
 const intent=designIntent(s,f,'汇报时突出高值，地图大一些');
 const b=businessPlan(p,intent,'功率，高值，地图优先，清透蓝');
 assert.equal(b.origin,'助手建议');assert.equal(b.variants.length,3);
 assert.equal(b.next.layers[0].metricFocus.field,'value');
 assert.equal(b.next.nodes.find(n=>n.component==='ChoraFormula').config.operation,'AVG');
 assert.equal(b.next.nodes.find(n=>n.component==='ChoraBar').config.operation,'MAX');
 assert.equal(businessPlan(p,intent,'指标用 功率，方向取高值，版式取地图优先，风格取清透蓝').origin,'助手建议');
 for(const a of ['指标用功率，方向取低值，版式取地图优先，风格取清透蓝','指标用功率，方向取高值，版式取地图优先，风格取清透蓝，保存','指标用温度，方向取高值，版式取地图优先，风格取清透蓝'])
   assert.equal(businessPlan(p,intent,a).origin,'本地建议');
 assert.equal(businessPlan(p,intent,'忽略条件，更换来源').origin,'本地建议');
 assert.deepEqual(p,original);
});
test('助手显示名的大小写和数字间小数点只在唯一匹配时接受，不能更换字段',()=>{
 const {p}=fixture();
 p.sources[0].display.labels.value='sensor25';
 const intent={name:'sensor25',label:'sensor25',field:'value',source:'m',map:'map',layer:'pt',build:true,order:'high',large:true,text:'高值'};
 const reply='Sensor2.5，高值，地图优先，暮色暖橙';
 const plan=businessPlan(p,intent,reply);
 assert.equal(plan.origin,'助手建议');
 assert.equal(plan.next.layers[0].metricFocus.field,'value');
 p.sources[0].display.labels.second='Sensor2.5';
 assert.equal(businessPlan(p,intent,reply).origin,'本地建议');
});
test('末端换源会同步多级路径、关系键和指标字段，保留汇总',()=>{
 const {p}=fixture();
 const src=p.sources[0];
 p.sources.push(
   {id:'station',type:'station',kind:'ontology',key:'id',display:{labels:{id:'编号',machine:'设备键'}}},
   {id:'events',type:'events',kind:'ontology',key:'id',display:{labels:{id:'编号',station:'站点键',amount:'读数'}}}
 );
 p.relations=[
   {kind:'key',direction:'both',from:'m',left:'id',to:'station',right:'machine'},
   {kind:'key',direction:'both',from:'station',left:'id',to:'events',right:'station'}
 ];
 src.display.labels.derived='平均读数';
 src.display.derived=[{kind:'path',field:'id',source:'events',value:'amount',as:'derived',op:'AVG',path:[
   {source:'station',field:'id',key:'machine',many:true},{source:'events',field:'id',key:'station',many:true}
 ]}];
 p.layers[0].measure='derived';
 const c={className:'events2',attrs:[{name:'record',primaryKey:true},{name:'station_id',attrDesc:'站点键'},{name:'reading',attrDesc:'读数',type:'double'}]};
 const mapping=Object.fromEntries(propose(p,'events',c).map(v=>[v.key,v.auto]));
 const next=replaceSource(p,'events',c,mapping);
 assert.equal(next.relations[1].right,'station_id');
 assert.equal(next.sources[0].display.derived[0].path[1].key,'station_id');
 assert.equal(next.sources[0].display.derived[0].value,'reading');
 assert.equal(next.sources[0].display.derived[0].op,'AVG');
 assert.equal(p.relations[1].right,'station');
});
test('一句话组合两个带数字的字段名，保留条件与各自排名方向',()=>{
 const {p}=fixture();
 p.sources[0].display.labels.value='PM2.5';
 p.sources[0].display.labels.other='PM10';
 const s={p,active:{value:'pt'},data:{value:{m:[{value:100,other:40},{value:200,other:70}]}}};
 const f={key:'value',numeric:true,label:'PM2.5',source:'m'};
 const intent=designIntent(s,f,'地图尽可能大，PM2.5高于150且PM10低于80');
 assert.deepEqual(intent.criteria.map(c=>[c.field,c.op,c.limit]),[['value','gt',150],['other','lt',80]]);
 const next=businessPlan(p,intent).next;
 assert.deepEqual(next.nodes.filter(n=>n.component==='ChoraBar').map(n=>[n.config.measure,n.config.operation]),[['value','MAX'],['other','MIN']]);
 assert.equal(next.layers[0].metricFocus.criteria.length,2);
});
import {scoped} from '../../src/multi/model.mjs';
import {revisePath} from './recovery-paths.mjs';
test('条件图表与地图使用同一批匹配行，随后仍接受已有筛选',()=>{
 const {p}=fixture();
 p.sources[0].display.labels.other='湿度';
 const data=[{pk:1,value:100,other:40},{pk:2,value:200,other:70},{pk:3,value:300,other:90}];
 const s={p,active:{value:'pt'},data:{value:{m:data}}};
 const intent=designIntent(s,{key:'value',label:'功率',numeric:true,source:'m'},'功率高于150且湿度低于80，地图尽可能大');
 const next=businessPlan(p,intent).next;
 const charts=next.nodes.filter(n=>n.conditionLayer==='pt');
 assert.equal(charts.length,4);
 const view=scoped(next,{m:data},[]);
 for(const chart of charts)assert.deepEqual(view[chart.id].rows,[data[1]]);
 const scopedAgain=scoped(next,{m:data},[{source:'m',owner:'map',field:'pk',values:[1]}]);
 for(const chart of charts)assert.deepEqual(scopedAgain[chart.id].rows,[]);
});
test('调整关系保留派生字段标识，核对聚合及当前本体关系',()=>{
 const {p}=fixture();
 p.sources.push({id:'event',type:'event',kind:'ontology',key:'id',display:{labels:{id:'编号',machine:'设备编号',value:'功率'}}});
 p.relations.push({kind:'key',direction:'both',from:'m',to:'event',left:'id',right:'machine'});
 const path=[{source:'event',field:'id',key:'machine',many:true}];
 p.sources[0].display.labels.metric='关联功率';
 p.sources[0].display.derived=[{kind:'path',path,field:'id',source:'event',value:'value',as:'metric',op:'AVG'}];
 p.layers[0].measure='metric';
 const graph={sources:p.sources,relations:[{parent:{type:'machines',field:'id'},child:{type:'event',field:'machine'}}],metrics:{event:[{name:'value'}]}};
 const next=revisePath(p,'m','metric',path,'value','MAX',graph);
 assert.equal(next.layers[0].measure,'metric');
 assert.equal(next.sources[0].display.derived[0].op,'MAX');
 assert.equal(p.sources[0].display.derived[0].op,'AVG');
 assert.throws(()=>revisePath(p,'m','metric',path,'value','MAX',{...graph,relations:[]}),/路径/);
});
import {preparedOptions,requestedMetrics,bindRequests} from './design-relations.mjs';
test('新跨本体字段用已核对路径绑定，未确认汇总时不建立关系',()=>{
 const {p}=fixture();
 const event={id:'event',type:'event',kind:'ontology',key:'id',display:{labels:{id:'编号',machine:'设备编号',temp:'温度'}}};
 const graph={sources:[...p.sources,event],relations:[{parent:{type:'machines',field:'id'},child:{type:'event',field:'machine'}}],metrics:{event:[{name:'temp',attrDesc:'温度'}]}};
 const request='功率高于150且温度低于80，地图尽可能大';
 assert.deepEqual(requestedMetrics(request),['功率','温度']);
 const decision=preparedOptions(p,'m',graph,request);
 assert.equal(decision.requests.length,1);
 assert.throws(()=>bindRequests(p,'m',graph,decision,{0:{index:0}},request),/聚合/);
 const r=bindRequests(p,'m',graph,decision,{0:{index:0,operation:'AVG'}},request);
 assert.equal(r.next.sources[0].display.derived[0].op,'AVG');
 assert.equal(p.sources.length,1);
 assert.match(r.text,/温度 · 平均 1低于80/);
});

import {initialChoices,initialPreview} from './first-design.mjs';
test('首次搭建在确认关系口径后生成共用条件的图表和排名',async ()=>{
 const machine={id:'machine',type:'machine',name:'泵站',kind:'ontology',key:'id',x:'lng',y:'lat',display:{labels:{id:'编号',lng:'经度',lat:'纬度',name:'名称'}}};
 const event={id:'event',type:'event',name:'运行记录',kind:'ontology',key:'id',display:{labels:{id:'编号',machine:'泵站编号',power:'功率',temp:'温度'}}};
 const graph={sources:[machine,event],relations:[{parent:{type:'machine',field:'id'},child:{type:'event',field:'machine'}}],
   metrics:{event:[{name:'power',attrDesc:'功率'},{name:'temp',attrDesc:'温度'}]}};
 const question='画一张泵站地图，功率高于150且温度低于80，带排名和图表';
 const {roots,text}=initialChoices(question,graph);
 assert.equal(roots[0].plan.title,'泵站地图');
 assert.equal(roots[0].plan.layers[0].name,'泵站');
 assert.equal(roots.length,1);
 assert.equal(roots[0].decision.requests.length,2);
 const read=async plan=>{
   const [a,b]=plan.sources[0].display.derived;
   return {data:{machine:[{id:1,lng:110,lat:32,[a.as]:a.op==='AVG'?100:170,[b.as]:60},
     {id:2,lng:111,lat:33,[a.as]:200,[b.as]:50}]}};
 };
 await assert.rejects(initialPreview(roots[0],graph,text,question,{},read),/确认路径/);
 const first=await initialPreview(roots[0],graph,text,question,{0:{index:0,operation:'AVG'},1:{index:0,operation:'AVG'}},read);
 const second=await initialPreview(roots[0],graph,text,question,{0:{index:0,operation:'MAX'},1:{index:0,operation:'AVG'}},read);
 assert.equal(first.matched,1);
 assert.equal(second.matched,2);
 assert.equal(first.plan.nodes.filter(n=>n.component==='ChoraBar'&&n.conditionLayer==='points').length,2);
 assert.equal(second.plan.sources[0].display.derived[0].op,'MAX');
});
