import {meets} from './condition-groups.mjs';
// Only comparable complete records enter each median. Equality never satisfies a strict condition.
function median(values){
 values.sort((a,b)=>a-b);
 const i=Math.floor(values.length/2);
 return values.length%2?values[i]:values[i-1]/2+values[i]/2;
}
export function compareRows(rows,criteria,logic){
 const valid=rows.filter(row=>criteria.every(c=>Number.isFinite(row[c.field])));
 if(!valid.length)return {valid,hits:[],references:[],limits:[]};
 const limits=criteria.map(c=>c.op?c.limit:c.baseline==='mean'?
   valid.reduce((total,row)=>total+row[c.field]/valid.length,0):median(valid.map(row=>row[c.field])));
 const hits=valid.filter(row=>meets(criteria.map(({field,order,op},i)=>op==='ge'?row[field]>=limits[i]:op==='le'?row[field]<=limits[i]:order==='high'?row[field]>limits[i]:row[field]<limits[i]),logic));
 const references=[];
 if(!hits.length)for(const {field,order} of criteria){
   const best=valid.reduce((a,b)=>(order==='high'?a[field]>b[field]:a[field]<b[field])?a:b);
   const tied=valid.filter(row=>row[field]===best[field]);
   if(tied.length<valid.length)for(const row of tied)if(!references.includes(row))references.push(row);
 }
 return {valid,hits,references,limits};
}
export const numberText=value=>value.toLocaleString('zh-CN',{maximumFractionDigits:12});
export function arrangeLabels(points,width,height){
 const boxes=[],pad=6;
 // Allow for the 205px comparison line measured in Edge, padding and accent border.
 const w=Math.min(232,width-2*pad);
 if(w<150)return boxes;
 for(const point of points){
   if(!point.label)continue;
   const {x,y,label}=point,h=28+20*label.length;
   for(const [dx,dy] of [[-w/2,23],[-w/2,-h-23],[23,-h/2],[-w-23,-h/2],[23,23],[-w-23,23],[23,-h-23],[-w-23,-h-23]]){
     const left=Math.max(pad,Math.min(width-w-pad,x+dx)),top=y+dy;
     if(top<pad||top+h>height-36)continue;
     if(boxes.some(b=>left<b.left+w+pad&&left+w+pad>b.left&&top<b.top+b.h+pad&&top+h+pad>b.top))continue;
     if(points.some(p=>p.x>left-20&&p.x<left+w+20&&p.y>top-20&&p.y<top+h+20))continue;
     boxes.push({left,top,w,h,point});break;
   }
 }
 return boxes;
}
