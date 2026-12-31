// Read-only conversion for archived declarations. New authors use ChoraTable.
export function reportColumns(cfg,{map=true,zh=true}={}){
  const text=(cn,en)=>zh?cn:en;
  const fields=[
    {field:cfg.report,title:text('上报编号','Report ID')},
    {field:cfg.time,title:text('上报时间','Reported at'),...map?{type:'datetime',timeZone:'Asia/Shanghai'}:{}},
    {field:cfg.device,title:text('设备','Device')}
  ];
  if(cfg.note)fields.push({field:cfg.note,title:text('说明','Notes'),empty:'—'});
  if(cfg.order){
    const reference=cfg.objectType?{type:'object',objectType:cfg.objectType}:
      cfg.orderType&&cfg.orderType!=='$orderType'?{type:'object',objectTypeField:cfg.orderType}:{type:'text'};
    fields.push({field:cfg.order,title:text('关联工单','Work order'),empty:text('无关联工单','No linked order'),...reference});
  }
  return JSON.stringify(fields);
}

export function upgradeReport(node){
  if(!['InspectionReports','chora:InspectionReports','local-carto-lab:InspectionReports'].includes(node.component))return node;
  const {report,time,device,note,order,orderType,objectType,period,...rest}=node.config;
  return {...node,component:'ChoraTable',config:{...rest,displayColumns:reportColumns(node.config)}};
}

export function upgradeReports(plan){
  if(!plan?.nodes?.some(n=>['InspectionReports','chora:InspectionReports','local-carto-lab:InspectionReports'].includes(n.component)))return plan;
  return {...plan,sources:plan.sources.map(s=>s.display?s:campusDisplay(s,plan)),nodes:plan.nodes.map(upgradeReport)};
}
import {campusDisplay} from '../templates/campus-display.mjs';
