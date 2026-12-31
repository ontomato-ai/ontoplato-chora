// The last layer paints on top. Only exchange slots owned by the same map.
export function neighbor(layers,layer,direction){
 const i=layers.indexOf(layer);
 if(i<0||![-1,1].includes(direction))return -1;
 for(let j=i+direction;j>=0&&j<layers.length;j+=direction)
   if(layers[j].map===layer.map)return j;
 return -1;
}
export function reorder(layers,layer,direction){
 const j=neighbor(layers,layer,direction);
 if(j<0)return layers;
 const next=layers.slice();
 next[layers.indexOf(layer)]=next[j];
 next[j]=layer;
 return next;
}
const stackRank={
 RasterTile:0,VectorTile:0,
 Choropleth:1,Polygon:1,Heatmap:1,H3:1,Quadbin:1,
 Line:2,
 Point:3,Cluster:3,
 Column:4,
 Arc:5
};
export function layerRank(type){
 return stackRank[type]??3;
}
// Canonical cartographic Z-order (bottom -> top) per map: tiles -> areas/heat/grids -> lines -> points -> columns -> arcs on top.
export function defaultLayerOrder(plan){
 if(plan.analysisRecipe||!Array.isArray(plan.layers)||plan.layers.length<2)return plan;
 let changed=false;
 let layers=plan.layers;
 for(const map of plan.maps??[]){
   const local=layers.filter(l=>l.map===map.id);
   if(local.length<2)continue;
   const sorted=local.slice().sort((a,b)=>layerRank(a.type)-layerRank(b.type));
   if(sorted.some((l,i)=>l!==local[i])){
     changed=true;
     let idx=0;
     layers=layers.map(l=>l.map===map.id?sorted[idx++]:l);
   }
 }
 return changed?{...plan,layers}:plan;
}
export function columnPair(column,point){
 return column?.type==='Column'&&point?.type==='Point'&&column.source===point.source&&column.map===point.map&&
   !point.category&&!point.measure&&!point.label&&!point.aggregate&&!point.summary&&!point.palette;
}
// Only a fresh, unedited preview can adopt this default. Never re-sort during rendering.
export function previewOrder(plan){
 if(plan.analysisRecipe)return plan;
 let layers=plan.layers;
 for(const map of plan.maps){
   const pair=layers.filter(l=>l.map===map.id);
   if(pair.length===2&&pair.every(l=>l.visible!==false)&&columnPair(...pair)){
     layers=reorder(layers,pair[1],-1);
     continue;
   }
   // Always float visible Arc layers above non-Arc layers in fresh unedited previews.
   const hasArc=pair.some(l=>l.type==='Arc'&&l.visible!==false);
   if(hasArc&&pair.length>1){
     const sorted=[...pair.filter(l=>l.type!=='Arc'),...pair.filter(l=>l.type==='Arc')];
     if(sorted.some((l,i)=>l!==pair[i])){
       let idx=0;
       layers=layers.map(l=>l.map===map.id?sorted[idx++]:l);
     }
   }
 }
 return layers===plan.layers?plan:{...plan,layers};
}

// Move within the current map only. Other maps keep their original slots.
export function moveWithin(layers,from,to,locked){
 const source=layers.find(l=>l.id===from);
 if(!source||from===to)return layers;
 const local=layers.filter(l=>l.map===source.map);
 const a=local.indexOf(source),b=local.findIndex(l=>l.id===to);
 if(b<0||local.slice(Math.min(a,b),Math.max(a,b)+1).some(l=>locked?.has(l.id)))return layers;
 local.splice(b,0,...local.splice(a,1));
 let index=0;
 return layers.map(l=>l.map===source.map?local[index++]:l);
}
