import {WebMercatorViewport} from '@deck.gl/core';
import {columnDimensions} from '../style-values.mjs';

// The same 14 CSS pixels used by the capture edge check. A single enclosing
// box per layer keeps projection work independent of the number of records.
const margin=14;
export function envelope(data){
 let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity,maximum=0;
 for(const {position,value} of data){
   if(!position||!Number.isFinite(value))continue;
   west=Math.min(west,position[0]);east=Math.max(east,position[0]);
   south=Math.min(south,position[1]);north=Math.max(north,position[1]);
   maximum=Math.max(maximum,value);
 }
 return east<west?null:{west,east,south,north,maximum};
}
export function frameColumns(view,boxes,minZoom=0){
 const {width,height}=view;
 if(!boxes.length||Math.min(width,height)<=margin*2)return null;
 function bounds(zoom,scale){
   const vp=new WebMercatorViewport({...view,zoom});
   let edge=Infinity;
   for(const b of boxes){
     const auto=b.autoScale?columnDimensions(view.latitude,zoom,b.maximum):{};
     const radius=b.radius??auto.radius??35;
     const top=b.maximum*(b.height??auto.height??12)*scale;
     for(const dx of [-1,1])for(const dy of [-1,1]){
       const xy=vp.addMetersToLngLat([dx<0?b.west:b.east,dy<0?b.south:b.north],[dx*radius,dy*radius,0]);
       for(const z of [0,top]){
         const [x,y,depth]=vp.project([xy[0],xy[1],z]);
         if(!Number.isFinite(x+y+depth)||Math.abs(depth)>1)return -Infinity;
         edge=Math.min(edge,x,width-x,y,height-y);
       }
     }
   }
   return edge;
 }
 // Reserve headroom while fitting the footprint. A base-only fit can leave
 // the nearest column exactly on an edge, collapsing every column to a disk.
 const target=Math.min(height/3, width/2);
 function preferred(z){
   const size=columnDimensions(view.latitude,z,1);
   const max=boxes.reduce((m,b)=>Math.max(m,b.maximum*(b.height??(b.autoScale?size.height/(b.maximum||1):12))),0);
   return max?Math.min(1,target*(size.radius/8)/max):1;
 }
 let zoom=view.zoom;
 if(bounds(zoom,1)>=margin)return {zoom,scale:1,edge:bounds(zoom,1)};
 const fits=z=>bounds(z,preferred(z))>=margin;
 if(!fits(zoom)){
   if(minZoom>zoom||!fits(minZoom))return null;
   zoom=maxFit(minZoom,zoom,fits);
 }
 const low=preferred(zoom);
 const scale=bounds(zoom,1)>=margin?1:maxFit(low,Math.min(1,low*1.5),k=>bounds(zoom,k)>=margin);
 return {zoom,scale,edge:bounds(zoom,scale)};
}
function maxFit(lo,hi,ok){
 for(let i=0;i<18;i++){
   const mid=(hi+lo)/2;
   if(ok(mid))lo=mid;else hi=mid;
 }
 return lo;
}
