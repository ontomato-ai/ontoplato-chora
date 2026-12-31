import {span,gap,frames,parts,shifted,resized} from './free-geometry.mjs';

export function arrange(p,mode='自动',richMetrics=false){
 const result=new Map(),maps=p.maps,widgets=p.nodes;
 const metrics=widgets.filter(v=>/Formula$/.test(v.component)&&!(richMetrics&&/Comparative/.test(v.component)));
 const filters=widgets.filter(v=>/Control$/.test(v.component));
 const other=widgets.filter(v=>!filters.includes(v)&&!metrics.includes(v));
 const tables=other.filter(v=>/Table$/.test(v.component));
 const charts=other.filter(v=>!tables.includes(v));
 function rows(items,y,columns,h,x=0,w=span){
   for(let i=0;i<items.length;i+=columns){
     const run=items.slice(i,i+columns);
     const width=Math.floor((w-gap*(run.length-1))/run.length);
     run.forEach((v,j)=>result.set(v.id,{x:x+j*(width+gap),w:width,y,h}));
     y+=h+gap;
   }
   return y;
 }
 if(mode==='自动'&&metrics.length+filters.length<=3&&!charts.length){
   const top=rows([...metrics,...filters],0,3,156);
   const end=rows(maps,top,2,456);
   rows(tables,end,1,300);
   return retainGroups(p,result);
 }
 const split=mode==='左右分栏'||mode==='自动'&&maps.length===1&&filters.length+charts.length>0;
 const head=mode==='地图优先'?0:rows(metrics,0,4,128);
 const side=split?[...filters,...charts]:[];
 const right=side.length?300:0;
 const top=split||mode==='地图优先'?head:rows(filters,head,3,160);
 let y=rows(maps,top,2,480,0,span-right);
 if(mode==='地图优先'){
   y=rows(metrics,y,4,128);
   y=rows(filters,y,3,160);
 }
 if(split){
   const end=rows(filters,top,1,164,712,288);
   y=Math.max(y,rows(charts,end,1,300,712,288));
 }else y=rows(charts,y,2,300);
 rows(tables,y,1,340);
 return retainGroups(p,result);
}
function retainGroups(p,result){
 for(const item of parts(p))if(item.freeBox?.group)result.get(item.id).group=item.freeBox.group;
 return result;
}

export function distribute(list,axis){
 const size=axis==='x'?'w':'h';
 const ordered=[...list].sort((a,b)=>a[axis]-b[axis]);
 const first=ordered[0],last=ordered.at(-1);
 const space=last[axis]+last[size]-first[axis]-ordered.reduce((v,b)=>v+b[size],0);
 if(space<0)throw Error('可用空间不足，请先拉开两端的组件。');
 let start=first[axis];
 const positions=new Map();
 ordered.forEach((b,i)=>{
   positions.set(b,{...b,[axis]:start+Math.round(space*i/(list.length-1))});
   start+=b[size];
 });
 return list.map(b=>positions.get(b));
}

const magnetPixels=6;
function magnet(box,others,axis,scale,size){
 const dim=axis==='x'?'w':'h';
 const marks=b=>[b[axis],b[axis]+b[dim]/2,b[axis]+b[dim]];
 const points=others.flatMap(marks);
 if(axis==='x')points.push(0,span/2,span);
 let best=null;
 for(const from of size?[marks(box)[2]]:marks(box)){
   for(const at of points){
     const diff=at-from;
     if(Math.abs(diff)*scale<=magnetPixels&&(!best||Math.abs(diff)<Math.abs(best.diff)))best={axis,at,diff};
   }
 }
 return best;
}
export function smartMove(item,start,others,dx,dy,width,zoom,size){
 const move=(x,y)=>size?[resized(item,start[0],x,y)]:shifted(start,x,y);
 const tentative=move(dx,dy);
 const x=magnet(tentative[0],others,'x',width/span,size);
 const y=magnet(tentative[0],others,'y',zoom,size);
 const box=tentative[0],base=start[0];
 const final=move(box[size?'w':'x']-base[size?'w':'x']+(x?.diff??0),box[size?'h':'y']-base[size?'h':'y']+(y?.diff??0));
 const lines=[x,y].filter(m=>{
   if(!m)return false;
   const key=size?(m.axis==='x'?'w':'h'):m.axis;
   return Math.abs(final[0][key]-box[key]-m.diff)<=0.5;
 });
 return {final,lines};
}

export function positionNames(p){
 const boxes=frames(p),names=new Map();
 if(!p.freeBoard)return names;
 for(const [name,test] of [['地图',v=>!v.component],['数字',v=>/Formula$/.test(v.component)],['表格',v=>/Table$/.test(v.component)],
   ['图表',v=>v.component&&!/(Formula|Table|Control)$/.test(v.component)],['筛选器',v=>/Control$/.test(v.component)]]){
   const group=parts(p).filter(test);
   for(const [word,score] of [['上面',b=>b.y],['下面',b=>-b.y-b.h],['左边',b=>b.x],['右边',b=>-b.x-b.w]]){
     const sorted=group.map(i=>[i.id,score(boxes.get(i.id))]).sort((a,b)=>a[1]-b[1]);
     if(!sorted.length||sorted[0][1]===sorted[1]?.[1])continue;
     const id=sorted[0][0];
     names.set(id,[...names.get(id)??[],...['的','那个','那张','这个',''].map(a=>word+a+name)]);
   }
 }
 return names;
}
