// Field mappings belong to this application template, never to the widget catalogue.
export function campusDisplay(source,plan){
  if(source.kind!=='ontology')return source;
  if(source.type==='pump_demo_device')return {...source,display:{labels:{alarm_state:'告警状态'},
    derived:[{kind:'label',field:'alarm_state',as:'alarm_label',values:{NORMAL:'正常',ALARM:'告警中',CLEARED:'已恢复'}}]}};
  if(source.type==='pump_demo_order')return {...source,display:{labels:{pump_id:'设备',created_at:'创建时间'}}};
  if(source.type!=='pump_demo_inspection')return source;
  const parents=plan.sources.filter(s=>s.kind==='ontology'&&s.type==='pump_demo_device');
  return {...source,display:{
    labels:{pump_id:'设备',created_at:'创建时间',order_id:'工单'},
    summary:{count:'巡检上报',unique:'关联工单',unit:' 张',time:'最近上报',empty:'暂无上报',note:'巡检说明'},
    derived:[{kind:'hour',field:'created_at',as:'period'},
      ...parents.length===1?[{kind:'lookup',field:'pump_id',as:'device_name',source:parents[0].id,key:'id',value:'name'}]:[]]
  }};
}
