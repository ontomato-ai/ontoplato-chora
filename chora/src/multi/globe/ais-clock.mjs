import distance from '@turf/distance';
import {ref,computed} from 'vue';
import {checkedRows} from '../data.mjs';

// Only the past prefix contributes to a wake. Missing snapshots break a track.
export function indexFrames(frames,source,gapMs=Infinity){
  // AIS encodes SOG up to 102.2 kn (examples/ais/ais.mjs). Only use
  // this as a drawing cutoff for AIS rows, never to discard observations.
  const maxMps=102.2*1852/3600;
  let last=-Infinity,prior;
  return frames.map(({time,rows,positions,bearings})=>{
    if(!Number.isFinite(time)||time<=last)throw Error('AIS 快照时间须严格递增');
    const split=last!==-Infinity&&time-last>gapMs;
    const byKey=new Map(),jumps=new Set();
    for(const row of checkedRows(rows,source)){
      const x=row[source.x],y=row[source.y];
      if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>180||Math.abs(y)>90)throw Error('AIS 船位越界');
      const key=row[source.key],xy=[x,y],prev=prior?.get(key);
      if(positions&&prev&&Math.abs(prev[0]-x)>=180)jumps.add(key);
      if(!positions&&!split&&prev&&Object.hasOwn(row,'sog')&&Object.hasOwn(row,'cog')&&
        (prev[0]!==x||prev[1]!==y)&&distance(prev,xy,{units:'meters'})>maxMps*(time-last)/1000)jumps.add(key);
      byKey.set(key,positions?.get(key)??xy);
    }
    last=time;prior=byKey;
    return {time,rows,byKey,split,jumps,bearings};
  });
}
export function track(frames,index,key,fraction,limit=Infinity){
  const path=[];
  for(let i=index;i>=0;i--){
    const point=frames[i].byKey.get(key);
    if(!point)break;
    if(point[0]!==path.at(-1)?.[0]||point[1]!==path.at(-1)?.[1]||point[2]!==path.at(-1)?.[2])path.push(point);
    if(frames[i].split||frames[i].jumps?.has(key)||path.length>=limit)break;
  }
  path.reverse();
  const next=!frames[index+1]?.split&&!frames[index+1]?.jumps?.has(key)&&frames[index+1]?.byKey.get(key),p=path.at(-1);
  if(fraction&&p&&next&&Math.abs(next[0]-p[0])<180&&(next[0]!==p[0]||next[1]!==p[1]||next[2]!==p[2]))
    path.push(p.map((v,i)=>v+(next[i]-v)*fraction));
  return path;
}
export function aisClock(state,archive){
  const source=state.p.sources.find(s=>s.id===archive.source&&s.kind==='snapshot');
  if(!source?.key||!state.snapshot||!archive.frames.length)throw Error('AIS 回放需要有主键的快照来源及历史帧');
  return playback(archive,source,rows=>{state.rows[source.id]=rows});
}
export function playback(archive,source,apply){
  const frames=indexFrames(archive.frames,source,archive.gapMs),start=frames[0].time,end=frames.at(-1).time;
  if(!frames[archive.initial??0])throw Error('AIS 初始快照不存在');
  const time=ref(frames[archive.initial??0].time),playing=ref(false),rate=ref(20);
  const index=computed(()=>frames.findLastIndex(f=>f.time<=time.value));
  const fraction=computed(()=>index.value===frames.length-1?0:
    (time.value-frames[index.value].time)/(frames[index.value+1].time-frames[index.value].time));
  let task,previous;
  function pause(){
    playing.value=false;
    if(task!=null)cancelAnimationFrame(task);
    task=null;
  }
  function seek(t){
    time.value=Math.max(start,Math.min(end,t));
    apply?.(frames[index.value].rows);
    if(time.value===end)pause();
  }
  function step(now){
    if(now-previous>=40){
      seek(time.value+(now-previous)*rate.value);
      previous=now;
    }
    if(playing.value)task=requestAnimationFrame(step);
  }
  function play(){
    if(playing.value)return;
    if(time.value===end)seek(start);
    playing.value=true;
    previous=performance.now();
    task=requestAnimationFrame(step);
  }
  return {source,frames,start,end,time,index,fraction,playing,rate,play,pause,seek};
}

// The full-window overlay is separate from the cursor and never joins missing fixes.
const cache=new WeakMap();
export function routes(frames){
  if(cache.has(frames))return cache.get(frames);
  const last=new Map(),lines=[];
  frames.forEach(({byKey,split,jumps},index)=>{
    for(const [key,point] of byKey){
      let segment=last.get(key);
      const prev=segment?.path.at(-1);
      if(split||jumps?.has(key)||!segment||segment.index!==index-1||Math.abs(prev[0]-point[0])>180){
        segment={key,path:[point]};
        last.set(key,segment);
      }else if(prev[0]!==point[0]||prev[1]!==point[1]||prev[2]!==point[2]){
        segment.path.push(point);
        if(segment.path.length===2)lines.push(segment);
      }
      segment.index=index;
    }
  });
  cache.set(frames,lines);
  return lines;
}
