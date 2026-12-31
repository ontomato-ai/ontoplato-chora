import {gap,minimum} from './free-geometry.mjs';

// Only shrink complete horizontal bands. Preserve the original column boundaries,
// gaps and relative order. Tall content can still scroll inside its own widget.
export function compactView(items,boxes,available){
 if(!items.length||!Number.isFinite(available)||available<=0)return boxes;
 const frames=items.map(item=>({item,f:boxes.get(item.id)}));
 if(frames.some(({f})=>!f||f.locked||f.group))return boxes;
 const bands=[];
 for(const entry of frames.sort((a,b)=>a.f.y-b.f.y)){
   const end=entry.f.y+entry.f.h,last=bands.at(-1);
   if(!last||last.end<=entry.f.y)bands.push({start:entry.f.y,end,entries:[entry]});
   else{last.entries.push(entry);last.end=Math.max(last.end,end)}
 }
 let excess=bands.at(-1).end+gap-Math.floor(available);
 if(excess<=0)return boxes;
 const result=new Map(boxes);
 let offset=0;
 for(const {entries,start,end} of bands){
   const stacks=new Map();
   for(const entry of entries){
     const key=entry.f.x;
     if(!stacks.has(key))stacks.set(key,[]);
     stacks.get(key).push(entry);
   }
   const columns=[...stacks.values()].sort((a,b)=>a[0].f.x-b[0].f.x);
   const regular=columns.every((col,i)=>col[0].f.y===start&&col.at(-1).f.y+col.at(-1).f.h===end&&
     col.every(({f},j)=>f.w===col[0].f.w&&(!j||f.y>=col[j-1].f.y+col[j-1].f.h)&&
       (!i||f.x>=columns[i-1][0].f.x+columns[i-1][0].f.w)));
   const slack=({item,f})=>{
     const small=['ChoraFormula','ChoraNumericControl'].includes(item.component);
     // Data tables are pageable. Charts, unlike tables, need their axis extent.
     if(item.component&&!small&&item.component!=='ChoraTable')return 0;
     const floor=item.component==='ChoraTable'?Math.max(minimum(item).h,200):minimum(item).h;
     return Math.max(0,f.h-floor);
   };
   const cut=regular?Math.min(excess,...columns.map(col=>col.reduce((s,v)=>s+slack(v),0))):0;
   for(const col of columns){
     let taken=0;
     for(const entry of col){
       const {item,f}=entry,shrink=Math.min(cut-taken,slack(entry));
       result.set(item.id,{...f,y:f.y-offset-taken,h:f.h-shrink});
       taken+=shrink;
     }
   }
   excess-=cut;offset+=cut;
 }
 return result;
}
