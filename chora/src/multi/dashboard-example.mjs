import {campus} from './campus.mjs';
export function dashboardExample(){
  const p=campus();
  p.panels=[
    {id:'criteria',component:'ChoraControlBar',side:'top'},
    {id:'metrics',component:'ChoraWidgetPanel',side:'right',columns:1},
    {id:'legendBox',component:'ChoraFloatingPanel',map:'map',corner:'bottom-right'},
    {id:'timeline',component:'ChoraDockPanel',side:'bottom'}
  ];
  p.controls=[
    {id:'filters',component:'ChoraFilterControl',side:'top'},
    {id:'tools',component:'ChoraMapControls',map:'map',side:'top',tools:['box','polygon','clear','view','fit','pitch','base','zoom']},
    {id:'layers',component:'ChoraLayerManager',map:'map',side:'left'},
    {id:'legend',component:'ChoraMapLegend',map:'map',panel:'legendBox'}
  ];
  p.nodes.find(n=>n.id==='trend').panel='timeline';
  p.nodes.find(n=>n.id==='rank').panel='metrics';
  p.nodes.find(n=>n.id==='alarm').side='left';
  p.nodes.find(n=>n.id==='work').config.targetLayer='equipment';
  p.nodes.unshift({id:'info',component:'ChoraInfoCard',name:'设备信息',source:'pumps',panel:'metrics',
    config:{device:'id',infoTitle:'name',infoFields:'["id","alarm_state"]'}});
  p.nodes.push(
    {id:'query',component:'ChoraTextControl',source:'pumps',name:'设备编号',panel:'criteria',config:{dimension:'id'}},
    {id:'status',component:'ChoraCategoryControl',source:'pumps',name:'运行状态',panel:'criteria',config:{dimension:'alarm_state'}},
    {id:'period',component:'ChoraDateRangeControl',source:'reports',name:'巡检日期',panel:'criteria',config:{dimension:'created_at'}});
  p.filterBindings.push({from:'query',scope:'global'},{from:'period',scope:'global'});
  return p;
}
