import {sameConfig} from '../src/spatial-assets.mjs';

function counted(expr,depth=0){
 if(!expr||depth>10)return false;
 if(Array.isArray(expr.all))return Object.keys(expr).length===1&&expr.all.length>=2&&expr.all.every(t=>counted(t,depth+1));
 return Object.keys(expr).length===3&&expr.field==='matchCount'&&['gt','gte','lt','lte','eq'].includes(expr.op)&&Number.isSafeInteger(expr.value)&&expr.value>=0;
}
function appended(before,after,depth=0){
 if(sameConfig(before,after))return true;
 if(!before&&counted(after))return true;
 return depth<10&&Array.isArray(after?.all)&&Object.keys(after).length===1&&after.all.length===2&&
   appended(before,after.all[0],depth+1)&&counted(after.all[1]);
}
function compatible(before,after){
 if(sameConfig(before,after))return true;
 const {join,filter,...old}=before,{join:next,filter:applied,...layer}=after;
 if(!sameConfig(old,layer)||!next||!appended(filter,applied))return false;
 if(sameConfig(join,next))return true;
 if(!join&&['within','nearest','intersects','crosses'].includes(next.op))return next.type!==old.type&&!!next.type&&!!next.cue&&next.keep==='all'&&Object.keys(next).length===4;
 if(next.op!=='radius'||!Number.isFinite(next.meters)||next.meters<=0)return false;
 if(join)return join.op==='radius'&&sameConfig({...join,meters:next.meters},next);
 return next.keep==='all'&&next.type!==old.type&&!!next.type&&!!next.cue&&
   Object.keys(next).every(k=>['type','cue','keep','op','meters'].includes(k));
}
export function sourceExtension(before,after){
 if(before.analysisRecipe||after.analysisRecipe||!sameConfig(before.relations,after.relations))return false;
 const old=before.choraLayers,layers=after.choraLayers;
 if(!Array.isArray(old)||!old.length||!Array.isArray(layers)||old.length>layers.length||
   old.length!==before.sources.length||layers.length!==after.sources.length)return false;
 return layers.every((layer,i)=>{
   if(!layer)return false;
   if(i>=old.length)return !!layer.type&&!!layer.cue&&!layers.slice(0,i).some(c=>c.type===layer.type)&&
     compatible({type:layer.type,cue:layer.cue,widgets:[]},layer);
   if(!compatible(old[i],layer))return false;
   const a=before.sources[i],b=after.sources[i];
   if(!b)return false;
   if(!old[i].join&&layer.join){
     const labels={...a.display.labels,matchCount:'关联数量'};
     if(layer.join.op==='nearest')Object.assign(labels,{distanceM:'最近距离（米）',nearestX:'最近目标经度',nearestY:'最近目标纬度'});
     return sameConfig({...a,display:{...a.display,labels}},b);
   }
   return sameConfig(a,b);
 });
}
