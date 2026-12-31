// Visual levels refer to the map zoom, never a reported business state.
export const detailZoom=11,overviewZoom=8;
export function glyph(layer,row){
  const speed=row[layer.velocity];
  return layer.velocity&&speed===0?'rest':Number.isFinite(row[layer.bearing])?'arrow':'diamond';
}
export function age(row,layer,at){
  const delta=at-Date.parse(row[layer.observed]);
  return Number.isFinite(delta)&&delta>=0?delta:null;
}
export function ageText(ms){
  if(ms==null)return '时差未知';
  return ms<60000?Math.floor(ms/1000)+' 秒前':ms<3600000?Math.floor(ms/60000)+' 分钟前':Math.floor(ms/3600000)+' 小时前';
}
export function groupSeries(rows,binding,source,layer,period){
  const groups=new Map(),times=new Set();
  for(const r of rows){
    const id=r[binding.foreign],t=Date.parse(r[period]),x=r[source.x],y=r[source.y];
    if(id==null||id===''||!Number.isFinite(t)||!Number.isFinite(x)||Math.abs(x)>180||
       !Number.isFinite(y)||Math.abs(y)>90)throw Error('历史编号、时间或位置无效');
    const b=r[layer.bearing],v=r[layer.velocity];
    if(b!=null&&(!Number.isFinite(b)||b<0||b>=360)||v!=null&&(!Number.isFinite(v)||v<0))throw Error('历史速度或方向无效');
    if(!groups.has(id))groups.set(id,[]);
    const values=Object.fromEntries(binding.fields.map(k=>[k,r[k]??null]));
    groups.get(id).push({t,x,y,values});
    times.add(t);
  }
  for(const list of groups.values()){
    list.sort((a,b)=>a.t-b.t);
    if(list.some((r,i)=>list[i-1]?.t===r.t))throw Error('同一对象同一时刻存在多条观测');
  }
  return {groups,times:[...times].sort((a,b)=>a-b),total:rows.length};
}
// Last actual observation at or before the cursor. Never extrapolate positions.
export function until(points,time){
  let l=0,r=points.length;
  while(l<r){
    const m=(l+r)>>>1;
    if(points[m].t<=time)l=m+1;else r=m;
  }
  return l;
}
export function historyFrame(session,source,layer,identity){
  const rows=[],at=session.times[session.index];
  for(const [key,series] of session.groups){
    const p=series[until(series,at)-1];
    if(!p)continue;
    const current=identity.get(key);
    const row={[source.key]:key,...p.values};
    // Only stable identifying labels accompany observations. Current dynamic
    // fields, samples and timestamps are never copied into the historical frame.
    for(const k of [layer.category,layer.nameField])if(k&&current)row[k]=current[k];
    rows.push(row);
  }
  return rows;
}
export function trailPaths(groups,time,items,format=points=>points){
  const paths=[];
  for(const d of items){
    const points=groups.get(d.key);
    if(!points)continue;
    const n=until(points,time);
    if(n>1)paths.push(format(points.slice(0,n).map(p=>[p.x,p.y]),d.key));
  }
  return paths;
}
export function withinView(point,bounds){
  if(!bounds)return true;
  const [x,y]=point,[west,south,east,north]=bounds;
  return y>=south&&y<=north&&((x-west)%360+360)%360<=east-west;
}
