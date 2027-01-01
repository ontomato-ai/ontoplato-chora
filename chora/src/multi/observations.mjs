// A row is the current object. Samples are reports, never additional objects to count.
const near=(value,bound)=>Number.isFinite(value)&&Math.abs(value)<=bound;
export const angle=value=>Number.isFinite(value)&&value>=0&&value<360;
const invalid=()=>{throw Error('请核对有序的时间、经纬度和方向采样列')};
export function samplesOf(value){
  if(typeof value!=='string'||!value.startsWith('[['))invalid();
  let items;
  try{items=JSON.parse(value)}catch{invalid()}
  if(!Array.isArray(items)||!items.length)invalid();
  let previous=-Infinity;
  for(const item of items){
    if(!Array.isArray(item)||item.length<3||item.length>6||item.length===6&&!Number.isFinite(item[5]))invalid();
    const [t,x,y,bearing,speed]=item;
    if(!Number.isSafeInteger(t)||!Number.isFinite(new Date(t).getTime())||t<=previous||
      !near(x,180)||!near(y,90)||bearing!=null&&!angle(bearing)||speed!=null&&!Number.isFinite(speed))invalid();
    previous=t;
  }
  return items;
}
export function checkSamples(rows,source,cfg){
  if(!source.x||!source.y||!source.key||source.key!==cfg.track)invalid();
  for(const row of rows){
    const [t,x,y]=samplesOf(row[cfg.samples]).at(-1);
    if(t!==Date.parse(row[cfg.period])||x!==row[source.x]||y!==row[source.y])invalid();
  }
}
export function chosenTrack(rows,cfg,pick){
  const row=pick?.field===cfg.track&&pick.values?.length===1?
    rows.find(r=>r[cfg.track]===pick.values[0]):rows.length===1?rows[0]:null;
  return row?{row,key:row[cfg.track],samples:samplesOf(row[cfg.samples])}:null;
}
export function replayPoints(scene,selection,cursor){
  if(!selection)return;
  const {key,samples}=selection;
  const item=scene.data.find(d=>d.key===key);
  if(!item)return;
  const i=cursor?.key===key?samples.findIndex(r=>r[0]===cursor.time):-1;
  // A transient marker moves independently from current measurements and totals.
  if(i>=0){
    const [,x,y,bearing]=samples[i];
    item.position=[x,y];
    item.observedBearing=bearing??null;
  }
  const points=(i<0?samples:samples.slice(0,i+1)).map(r=>r.slice(1,3));
  if(points.length>=2)scene.trails=[points];
}
export function timestamp(rows,key){
  const s=rows?.[0]?.[key];
  if(typeof s!=='string'||!Number.isFinite(Date.parse(s))||new Date(s).toISOString()!==s||
    !rows.every(r=>r[key]===s))throw Error('请核对同一批次的 UTC 快照时间');
  return s;
}
export function liveStamp(plan,data){
  const layer=plan.layers.find(l=>l.live);
  if(!layer)return;
  if(plan.layers.length!==1||plan.sources.length!==1||layer.type!=='Point')throw Error('请核对实时点图，只允许单一来源');
  return timestamp(data[layer.source],layer.live);
}
export function checkNext(previous,stamp){
  if(!Number.isFinite(Date.parse(stamp))||!Number.isFinite(Date.parse(previous)))throw Error('快照时间无效');
  if(Date.parse(stamp)<Date.parse(previous))throw Object.assign(Error('快照时间倒退'),{code:'CHORA_SNAPSHOT_BEHIND'});
  return stamp!==previous;
}
