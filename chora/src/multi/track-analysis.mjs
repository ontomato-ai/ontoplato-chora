import inside from '@turf/boolean-point-in-polygon';
import distance from '@turf/distance';
import {until} from './motion.mjs';

const position=p=>[p.x,p.y];
const missing='#8295a8';
export function rangeOf(values){
  let lo=Infinity,hi=-Infinity;
  for(const v of values)if(Number.isFinite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v)}
  return lo<=hi?[lo,hi]:null;
}
export function ramp(v,range){
  if(!Number.isFinite(v)||!range)return missing;
  const [lo,hi]=range,f=hi===lo?0:(v-lo)/(hi-lo);
  return '#'+[25+210*f,146-71*f,190-140*f].map(n=>Math.round(n).toString(16).padStart(2,'0')).join('');
}
export function transitions(a,b,l,{gap,zones=[],events=false}){
  const delta=b.t-a.t;
  if(delta<=0)return [];
  if(gap>0&&delta>gap)return [{kind:'断档',duration:delta}];
  const list=[];
  for(const z of zones){
    const before=inside(position(a),z.geometry),after=inside(position(b),z.geometry);
    if(before!==after)list.push({kind:after?'进入':'离开',detail:z.name});
  }
  if(events)for(const [field,kind] of [[l.velocity,'速度'],[l.stateField,'状态']]){
    const prev=a.values[field],next=b.values[field];
    if(field&&prev!=null&&next!=null&&prev!==next)list.push({kind,detail:prev+' → '+next});
  }
  return list;
}
function stationary(start,p,l,radius){
  return radius!=null?distance(position(start),position(p),{units:'meters'})<=radius:
    !!l.velocity&&p.values[l.velocity]===0;
}
function scan(list,key,l,options,at,add){
  let start,last;
  function finish(){
    if(start&&last.t>start.t&&last.t-start.t>=options.minimum)
      add({kind:'停留',key,t:last.t,duration:last.t-start.t,point:position(start),from:start.t});
    start=null;
  }
  for(const p of list){
    if(p.t>at)break;
    const changes=last?transitions(last,p,l,options):[];
    for(const change of changes)add({...change,key,t:p.t,point:position(p)});
    if(options.stays){
      if(start&&(changes[0]?.kind==='断档'||!stationary(start,p,l,options.radius)))finish();
      if(!start&&stationary(p,p,l,options.radius))start=p;
    }
    last=p;
  }
  finish();
}
export function timeline(groups,l,options,at){
  const result=[];
  for(const [key,list] of groups)scan(list,key,l,options,at,event=>result.push(event));
  return result.sort((a,b)=>b.t-a.t);
}
export function segments(groups,at,items,{gap,field,paint},color){
  const paths=[];
  for(const {key} of items){
    const list=groups.get(key);
    if(!list)continue;
    let tail;
    const end=until(list,at);
    for(let i=1;i<end;i++){
      const a=list[i-1],b=list[i];
      if(gap>0&&b.t-a.t>gap){tail=null;continue}
      const ink=field?paint(b.values[field]):color(key);
      if(tail?.color===ink)tail.path.push(position(b));
      else{tail={path:[position(a),position(b)],color:ink};paths.push(tail)}
    }
  }
  return paths;
}
export function contextFrame(groups,at){
  const points=[];
  for(const list of groups.values()){
    const p=list[until(list,at)-1];
    if(p)points.push(p);
  }
  return points;
}
