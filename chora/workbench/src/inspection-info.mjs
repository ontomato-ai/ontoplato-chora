import {featureCards} from '../../src/info-card-data.mjs';
import {reportTime} from '../../src/device-crossfilter.mjs';

function localTime(value,utc){
  if(!value)return null;
  if(utc||/(Z|[+-]\d\d:\d\d)$/.test(value))return reportTime(value);
  return String(value).replace('T',' ');
}

// Summary fields are derived only from inspection rows in the active time and spatial scope.
export function inspectionCards(metric,config,rows,f,utc=false){
  const byId=new Map();
  for(const row of rows){
    const id=String(row[f.device]);
    if(!byId.has(id))byId.set(id,{orders:new Set(),count:0,time:null,note:null});
    const summary=byId.get(id);
    summary.count++;
    if(row[f.order])summary.orders.add(row[f.order]);
    const time=localTime(row[f.time],utc);
    if(time&&(!summary.time||summary.time<time)){
      summary.time=time;
      summary.note=row[f.note];
    }
  }
  const keys=new Set(metric.columns.map(c=>c.key));
  const title=config.infoTitle??['device_name','name'].find(key=>keys.has(key));
  const extras=['alarm_state',config.latitude,config.longitude].filter(key=>keys.has(key));
  const fields=config.infoFields??JSON.stringify([config.device,...extras]);
  const cards=featureCards(metric,{...config,infoTitle:title,infoFields:fields});
  for(const [id,card] of cards){
    const s=byId.get(id);
    const entry=(key,category,value)=>({key,category,value});
    const base=card.items;
    card.items=[
      ...base.filter(i=>i.key===config.device),
      entry('ix-count','巡检上报',(s?.count??0)+' 条'),
      entry('ix-orders','关联工单',(s?.orders.size??0)+' 张'),
      entry('ix-time','最近上报',s?.time?.slice(0,16)??'暂无上报'),
      entry('ix-note','巡检说明',s?.note||'—'),
      ...base.filter(i=>i.key!==config.device)
    ];
  }
  return cards;
}
