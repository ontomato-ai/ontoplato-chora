import {campusDisplay} from '../templates/campus-display.mjs';
import {emptyPlan} from './model.mjs';
const reportDisplay=JSON.stringify([
  {field:'id',title:'上报编号'},
  {field:'created_at',title:'上报时间',type:'datetime',timeZone:'Asia/Shanghai'},
  {field:'pump_id',title:'设备'},
  {field:'note',title:'说明',empty:'—'},
  {field:'order_id',title:'关联工单',empty:'无关联工单',type:'object',objectType:'pump_demo_order'}
]);
export function campus(title='园区泵组多图层分析'){
  const p=emptyPlan(title);
  p.maps[0].center=[116.305,39.98];p.maps[0].zoom=13;
  p.sources=[
    {id:'pumps',name:'设备',kind:'ontology',type:'pump_demo_device',key:'id',x:'longitude',y:'latitude'},
    {id:'reports',name:'巡检',kind:'ontology',type:'pump_demo_inspection',key:'id',time:'created_at'},
    {id:'orders',name:'工单',kind:'ontology',type:'pump_demo_order',key:'id'},
    {id:'zones',name:'园区分区',kind:'zones',key:'id',geometry:'geometry'}
  ];
  p.relations=[
    {from:'pumps',to:'reports',kind:'key',left:'id',right:'pump_id',direction:'both'},
    {from:'reports',to:'orders',kind:'key',left:'order_id',right:'id',direction:'both'},
    {from:'zones',to:'pumps',kind:'intersects',direction:'both'}
  ];
  const layer=(id,type,name,opts={})=>({id,type,map:'map',name,source:'pumps',visible:true,...opts});
  const info={infoTitle:'name',infoFields:JSON.stringify([{field:'id',label:'设备编号'},{field:'alarm_state',label:'告警状态'}]),
    summary:{source:'reports',left:'id',right:'pump_id',unique:'order_id',time:'created_at',note:'note'}};
  const area={source:'zones',infoTitle:'name',infoFields:'["name"]',action:'filter'};
  p.layers=[
    layer('shade','Choropleth','分区巡检统计',{...area,aggregate:'pumps',measure:'$count',palette:'TealRose',opacity:0.2}),
    layer('outline','Polygon','园区边界',{...area,fill:false,label:'name',stroke:'#376683',width:2}),
    layer('density','Heatmap','巡检热力',{measure:'$count',opacity:0.52,radius:48,palette:'Sunset',click:false}),
    layer('hexagons','H3','H3 网格',{visible:false,resolution:9}),
    layer('squares','Quadbin','Quadbin 网格',{visible:false,resolution:14}),
    layer('bars','Column','三维巡检柱状',{visible:false,measure:'$count',color:'#5d51c1',height:25}),
    layer('groups','Cluster','设备点聚合',{visible:false}),
    layer('equipment','Point','全部设备',{...info,color:'#186caa',size:7}),
    layer('alarms','Point','告警设备',{...info,color:'#e35232',size:9,where:'alarm_state',equals:'ALARM'})
  ];
  const node=(id,component,name,config,source='reports')=>({id,component,name,config,source});
  p.nodes=[
    node('trend','ChoraTimeSeries','每小时巡检',{dimension:'created_at',stepSize:'hour'}),
    node('rank','ChoraCategory','设备上报排行',{dimension:'pump_id'}),
    node('alarm','ChoraPie','设备告警分类',{dimension:'alarm_state'},'pumps'),
    node('details','ChoraTable','巡检记录',{displayColumns:reportDisplay}),
    node('work','ChoraTable','关联工单',{related:{source:'reports',field:'order_id',key:'id'},displayColumns:'["id","pump_id","status","note"]'},'orders')
  ];
  p.filterBindings=[{from:'equipment',scope:'global'},{from:'alarms',scope:'global'}];
  p.sources=p.sources.map(s=>campusDisplay(s,p));
  return p;
}

// The original two-port desk has no work-order or boundary source.
export function deviceDesk(){
  const p=emptyPlan('本体设备地图');
  p.sources=[
    {id:'devices',name:'设备',kind:'ontology',type:'pump_demo_device',key:'id',x:'longitude',y:'latitude'},
    {id:'inspections',name:'巡检',kind:'ontology',type:'pump_demo_inspection',key:'id',time:'created_at'}
  ];
  p.maps[0].source='devices';
  p.relations=[{from:'devices',to:'inspections',kind:'key',left:'id',right:'pump_id',direction:'both'}];
  p.layers=[{id:'equipment',map:'map',type:'Point',name:'设备',source:'devices',category:'alarm_state',
    infoTitle:'name',summary:{source:'inspections',left:'id',right:'pump_id',unique:'order_id',time:'created_at',note:'note'}}];
  p.nodes=[
    {id:'alarm',component:'ChoraPie',name:'设备告警分类',source:'devices',side:'right',config:{dimension:'alarm_state'}},
    {id:'trend',component:'ChoraTimeSeries',name:'每分钟巡检',source:'inspections',config:{dimension:'created_at',stepSize:'minute'}},
    {id:'details',component:'ChoraTable',name:'巡检记录',source:'inspections',
      config:{displayColumns:reportDisplay}}
  ];
  p.sources=p.sources.map(s=>campusDisplay(s,p));
  return p;
}
