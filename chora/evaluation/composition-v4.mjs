// Frozen inputs at the model/tool boundary. No network or model inference.
export const readings=Array.from({length:12},(_,index)=>({
  id:'S'+String(index+1).padStart(2,'0'),name:'站点 '+(index+1),
  x:116.31+index%4*.018,y:39.95+Math.floor(index/4)*.015,
  status:index%3?'正常':'异常',day:'2026-01-0'+(1+index%4)+'T01:10:00Z'
}));
const labels={id:'编号',name:'站点',x:'经度',y:'纬度',status:'状态',day:'记录时间'};
const source={id:'sites',name:'站点',type:'sites',key:'id',kind:'ontology',x:'x',y:'y',time:'day',display:{labels}};
export const loaded={sources:[source],data:{sites:readings},warnings:[]};
export const datasets={sites:{rows:readings,columns:Object.entries(labels).map(([key,label])=>({key,label})),truncation:null}};
export const bindings={sources:[source],relations:[],predicates:[
  {type:'sites',title:'异常站点',field:'status',equals:'异常',values:['正常','异常']}]};
const pins={id:'pins',type:'Point',source:'sites',name:'站点位置'};
const base={sources:['sites'],app:{},layers:[pins]};
const table={id:'records',source:'sites',name:'站点明细',component:'ChoraTable',side:'left',
  config:{displayColumns:JSON.stringify(['id','name','status','day'])}};
const trend={id:'trend',source:'sites',name:'每日记录数',component:'ChoraTimeSeries',side:'right',
  config:{dimension:'day',stepSize:'day',operation:'COUNT'}};
const status={id:'status',source:'sites',name:'状态',component:'ChoraCategoryControl',side:'top',config:{dimension:'status'}};
const maps=['before','after'].map((id,i)=>({id,source:'sites',name:i?'时段 B':'时段 A',syncGroup:'pair'}));
export const cases={
  map:{...base,title:'查看全部站点，只突出异常位置',app:{highlight:['异常站点']},nodes:[],
    controls:[{id:'nav',component:'ChoraMapControls',side:'top',map:'map',tools:['fit','zoom']}]},
  chart:{...base,title:'以每天的记录变化为主，按状态筛选趋势',nodes:[{...trend,layout:'primary'},status],
    filterBindings:[{from:'status',scope:'targets',targets:['trend']}]},
  table:{...base,title:'优先核对逐条记录，点选明细查看站点位置',nodes:[{...table,layout:'primary'}]},
  split:{...base,title:'左右等宽核对站点与地图，按状态筛选',nodes:[{...table,layout:'split',panel:'review'},status],
    panels:[{id:'review',component:'ChoraDockPanel',side:'left',columns:1}],
    filterBindings:[{from:'status',scope:'targets',targets:['records','pins']}]},
  compare:{...base,title:'对照两个日期范围的站点分布，分别计数',maps,
    layers:maps.map(m=>({...pins,id:m.id+'Pins',map:m.id})),
    nodes:maps.map(m=>({id:m.id+'Count',component:'ChoraFormula',config:{operation:'COUNT'},source:'sites',name:m.name+' 记录数',panel:m.id+'Box'})),
    panels:maps.map(m=>({id:m.id+'Box',component:'ChoraWidgetPanel',side:'top',columns:2})),
    app:{filters:maps.map(m=>({id:m.id+'Date',source:'sites',name:m.name+' 日期',kind:'dates',panel:m.id+'Box'}))},
    filterBindings:maps.map(m=>({from:m.id+'Date',scope:'targets',targets:[m.id+'Pins',m.id+'Count']}))},
};
