import {pointFromReport,unknownProfile} from '../ais.mjs';
const day=24*60*60*1000;

// The provider transmits whole seconds on the push channel and milliseconds on REST.
export function decode(topic,body){
  const m=topic.match(/^vessels-v2\/([2-7][0-9]{8})\/locations?$/);
  if(!m||body.length>4096)return;
  let x;
  try{x=JSON.parse(body)}catch{return}
  if(!Number.isSafeInteger(x?.time))return;
  return pointFromReport({type:'Feature',geometry:{type:'Point',coordinates:[x.lon,x.lat]},
    properties:{...x,mmsi:Number(m[1]),timestampExternal:x.time*1000}});
}
export function combine(frame,updates,now){
  const rows=new Map(frame.rows.filter(r=>r.reported>=now-day).map(r=>[r.mmsi,r]));
  let received=0,time=frame.time;
  for(const r of updates){
    const old=rows.get(r.mmsi);
    if(r.reported>now||r.reported<now-day||old&&old.reported>=r.reported)continue;
    rows.set(r.mmsi,{...unknownProfile,...old,...r});
    time=Math.max(time,r.reported);
    received++;
  }
  return {time,rows:[...rows.values()],received};
}
