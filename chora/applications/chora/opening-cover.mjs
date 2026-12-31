import {h} from 'vue';
import {sameConfig} from '../../src/spatial-assets.mjs';

// Only a previously authorized image can be offered. The preview reader must
// independently derive the same key from this click's receipt and draft.
export function sameImage(hit,key){
 return !!hit?.image&&!hit.deferred&&!!key?.digest&&sameConfig(hit.key,key);
}
export function existingImage(hit){
 return {getRound:async(session,stepId,digest)=>
   sameImage(hit,{session,stepId,digest})?{image:hit.image}:null};
}
export function currentCover(cached,checked,signal){
 if(signal.aborted||!sameImage(checked,cached?.key)||!sameConfig(checked.owner,cached.owner)||
    checked.ref!==cached.ref||checked.artifact!==cached.artifact)return;
 return checked;
}
export function openingCover(src,close){
 return h('div',{class:'xp-transition'},[
   h('img',{src,alt:'保存时的应用预览',onError:e=>{e.target.hidden=true}}),
   h('div',{class:'xp-head'},[
     h('strong',{role:'status'},'已保存的预览 · 正在加载最新数据…'),
     h('button',{type:'button',onClick:close},'收起地图')
   ])
 ]);
}
