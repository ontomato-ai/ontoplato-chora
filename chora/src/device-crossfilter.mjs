import {beijingTime as reportTime} from './beijing-time.mjs';
export {reportTime};
export const reportMinute=value=>reportTime(value)?.slice(0,16)??null;
export function deviceView(rows,reports,status,start,end){
  const byId=new Map(rows.map(row=>[row.id,row]));
  const matches=row=>status===null||String(row.status??'')===status;
  const inRange=minute=>(!start||minute>=start)&&(!end||minute<=end);
  const activeIds=new Set(),timeline=new Map(),states=new Map();
  let count=0;
  for(const {device,minute} of reports){
    const row=byId.get(device);
    if(!row||!minute)continue;
    if(inRange(minute))activeIds.add(device);
    if(matches(row)){
      timeline.set(minute,(timeline.get(minute)||0)+1);
      if(inRange(minute))count++;
    }
  }
  const timed=rows.filter(row=>!(start||end)||activeIds.has(row.id));
  for(const row of rows)states.set(String(row.status??''),0);
  for(const row of timed){const key=String(row.status??'');states.set(key,states.get(key)+1)}
  return {visible:timed.filter(matches),states,timeline,count};
}
