import {samplesOf} from './observations.mjs';
import {mobileProfile} from './globe/mobility.mjs';

function check(ok){if(!ok)throw Error('场景字段、时间或镜头参数无效，请检查本体记录。')}
const valid=(n,max)=>Number.isFinite(n)&&Math.abs(n)<=max;
const pair=p=>Array.isArray(p)&&p.length===2&&valid(p[0],180)&&valid(p[1],85);
function list(raw){
  let a;
  try{a=JSON.parse(raw)}catch{check(false)}
  check(Array.isArray(a));
  return a;
}
export function validateView(v){
  check(Array.isArray(v)&&v.length===5&&pair(v.slice(0,2))&&valid(v[2],16)&&v[2]>=2&&valid(v[3],60)&&v[3]>=0&&valid(v[4],180));
  return v;
}
function events(source,rows){
  const ordered=[...rows].sort((a,b)=>a.atsec-b.atsec);
  const {duration,freeze}=ordered[0];
  check(ordered.length<=100&&ordered[0].atsec===0&&valid(duration,3600)&&valid(freeze,duration)&&freeze>=0);
  const groups=[];
  const cues=ordered.map((r,i)=>{
    check(r.duration===duration&&r.freeze===freeze&&Number.isFinite(r.atsec)&&r.atsec<duration&&(!i||r.atsec>ordered[i-1].atsec));
    const stats=list(r.stats);
    check([r.title,r.whenlabel,r.detail,r.source,...stats].every(s=>typeof s==='string'&&s.length<=2000));
    check(r.url===''||typeof r.url==='string'&&/^https:\/\/[^\s]+$/.test(r.url));
    for(const g of list(r.illustrations)){
      check(groups.length<32&&pair(g.center)&&pair(g.radius)&&g.radius.every(x=>x>0&&x<=10)&&Number.isFinite(g.phase)&&typeof g.air==='boolean'&&Number.isInteger(g.count)&&g.count>0&&g.count<=50&&typeof g.label==='string');
      check(!groups.some(other=>other.label===g.label));
      groups.push({...g,start:r.atsec});
    }
    return {at:r.atsec,time:r.whenlabel,title:r.title,source:r.source,url:r.url,detail:r.detail,stats:stats.length?stats:null,
      view:validateView([r[source.x],r[source.y],...list(r.camera)])};
  });
  return {title:source.name,groups,duration,freeze,cues,kind:'events',note:'公开事件 · 编队、镜头和航迹为示意'};
}
export const utc=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')+' UTC';
function tracks(source,rows,layer,field){
  const times=new Set(),series=[];
  let west=180,east=-180,south=90,north=-90;
  const type=mobileProfile(source.display?.labels??{},rows)?.model;
  const vessel=layer?.voyage?.typeField||Object.values(source.display?.labels??{}).some(l=>/mmsi|船型/i.test(l));
  for(const r of rows){
    if(!r[field])continue;
    const points=samplesOf(r[field]);
    series.push(points);
    for(const [time,x,y] of points){
      times.add(time);west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y);
    }
  }
  check(times.size>1);
  const clock=[...times].sort((a,b)=>a-b),duration=60;
  const zoom=Math.max(2,Math.min(13,Math.log2(360/Math.max(.01,east-west,2*(north-south)))));
  const cx=(west+east)/2,cy=(south+north)/2;
  const cues=Array.from({length:Math.min(clock.length,4)},(_,i)=>{
    const part=i/Math.min(clock.length,4),t=clock[Math.floor(part*clock.length)];
    return {at:duration*(t-clock[0])/(clock.at(-1)-clock[0]),time:utc(t).slice(11,16),title:'采样 '+(i+1),
      detail:utc(clock[0])+' 至 '+utc(clock.at(-1))+'。仅展示当前采样批次，缺测不补位。',source:source.name,
      view:validateView([cx,cy,zoom+(i%2)*.55,20+i%2*18,(i%3-1)*10])};
  });
  return {kind:'samples',title:source.name,cues,groups:[],duration,clock,series,model:type||(vessel?'ship':'point'),
    gap:layer?.voyage?.gapMs,note:'本体采样 · '+series.length+' 个对象 · '+clock.length+' 个时间点'};
}
export function fromDesign({plan,data}){
  const candidates=[];
  for(const source of plan.sources){
    const rows=data[source.id],layer=plan.layers.find(l=>l.source===source.id);
    if(!rows?.length)continue;
    const field=layer?.voyage?.samples??(rows.some(r=>r.samples)?'samples':null);
    if(field)candidates.push(tracks(source,rows,layer,field));
    else if(Object.hasOwn(rows[0],'atsec'))candidates.push(events(source,rows));
  }
  if(candidates.length!==1)throw Error('请选择一个具有时序采样或事件分镜字段的本体。');
  return candidates[0];
}
function floorIndex(values,t,at){
  let lo=-1,hi=values.length;
  while(hi-lo>1){const i=(hi+lo)>>1;if(at(values[i])<=t)lo=i;else hi=i}
  return lo;
}
export function measured(scene,t){
  const {clock,series,gap}=scene;
  const when=clock[0]+Math.round((clock.at(-1)-clock[0])*Math.max(0,Math.min(1,t/scene.duration)));
  const time=clock[floorIndex(clock,when,x=>x)],items=[];
  for(const [key,points] of series.entries()){
    const i=floorIndex(points,time,p=>p[0]);
    if(i<0||points[i][0]!==time)continue;
    let j=i;
    while(j>0&&j>i-32&&(!gap||points[j][0]-points[j-1][0]<=gap)&&Math.abs(points[j][1]-points[j-1][1])<180)j--;
    const path=points.slice(j,i+1).map(p=>[p[1],p[2],p[5]??0]);
    items.push({key,position:path.at(-1),path,yaw:90-(points[i][3]??0)});
  }
  return {time,items};
}

// Focus only on an observed moving object. Release focus on a missing report.
export function tourView(scene,t,batch,camera){
  const chapter=scene.cues.findLastIndex(c=>c.at<=t);
  if(chapter<1)return camera;
  const start=scene.cues[chapter].at,end=scene.cues[chapter+1]?.at??scene.duration;
  const u=(t-start)/(end-start);
  const ease=Math.min(1,Math.min(u,1-u)*4);
  const amount=ease*ease*(3-2*ease);
  const key=scene.targets[chapter];
  const target=batch.items.find(d=>d.key===key);
  if(!target)return camera;
  return {...camera,center:camera.center.map((x,i)=>x+(target.position[i]-x)*amount),
    zoom:camera.zoom+Math.max(0,9-camera.zoom)*amount,bearing:camera.bearing+amount*(u-.5)*105};
}

export function tourTargets(scene){
  const used=new Set();
  return scene.cues.map((c,i)=>{
    if(!i)return null;
    const next=scene.cues[i+1]?.at??scene.duration;
    const byMovement=measured(scene,(c.at+next)/2).items.map(({key,path})=>{
      const [x,y]=path[0],last=path.at(-1);
      return {key,distance:Math.hypot(last[0]-x,last[1]-y)};
    }).filter(d=>d.distance>0).sort((a,b)=>b.distance-a.distance);
    const chosen=byMovement.find(d=>!used.has(d.key))??byMovement[0];
    if(chosen)used.add(chosen.key);
    return chosen?.key??null;
  });
}
