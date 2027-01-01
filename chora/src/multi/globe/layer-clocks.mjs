import {shallowReactive,watch} from 'vue';
import {playback} from './ais-clock.mjs';
import {mobileModels} from './mobility.mjs';
import {batches,mobileFrames} from './voyage.mjs';

export function layerClocks(plan,data){
  const clocks=shallowReactive(new Map());
  const stop=watch(()=>plan.layers.filter(l=>l.type==='Point'&&l.visible!==false&&l.voyage?.samples&&
    (l.voyage.timeline||l.voyage.trail)).map(l=>({
      id:l.id,source:plan.sources.find(s=>s.id===l.source),field:l.voyage.samples,rows:data.value[l.source],
      model:l.voyage.model,gapMs:l.voyage.gapMs,timeline:l.voyage.timeline,settings:l.voyage,cursor:l.voyage.cursor,rate:l.voyage.rate
    })),entries=>{
    for(const [id,previous] of clocks){
      const entry=entries.find(e=>e.id===id);
      if(!entry||['source','field','rows','timeline','gapMs','model'].some(k=>previous[k]!==entry[k])){
        previous.clock?.pause();clocks.delete(id);
      }
    }
    for(const entry of entries){
      const {rows,field,settings,source,id,timeline}=entry;
      if(!rows?.length||!source)continue;
      if(clocks.has(id)){
        const old=clocks.get(id);
        if(old.clock&&timeline&&old.cursor!==entry.cursor){
          old.clock.pause();
          old.clock.seek(entry.cursor??old.clock.start);
          old.cursor=entry.cursor;
        }
        if(old.clock&&old.rate!==entry.rate){
          old.clock.rate.value=entry.rate??20;
          old.rate=entry.rate;
        }
        continue;
      }
      try{
        const frames=mobileModels[entry.model]?mobileFrames(rows,source,field,entry.gapMs??Infinity):batches(rows,source,field);
        if(!frames.length)throw Error('所选字段没有可用的位置采样');
        const clock=playback({frames,gapMs:entry.gapMs,initial:timeline?0:frames.length-1},source);
        if(timeline&&settings.cursor!=null)clock.seek(settings.cursor);
        clock.rate.value=settings.rate??20;
        clocks.set(id,{...entry,clock});
      }catch(error){clocks.set(id,{...entry,error:error.message})}
    }
  },{immediate:true});
  // The directory unmounts MapCanvas but keeps the Composer and its clock alive.
  function restore(mapId){
    let restored=false;
    for(const layer of plan.layers){
      if(layer.map!==mapId||!layer.voyage?.timeline)continue;
      const clock=clocks.get(layer.id)?.clock;
      if(!clock)continue;
      clock.pause();
      clock.rate.value=layer.voyage.rate??20;
      clock.seek(layer.voyage.cursor??clock.start);
      restored=true;
    }
    return restored;
  }
  return {clocks,restore,dispose(){stop();for(const v of clocks.values())v.clock?.pause();clocks.clear()}};
}
