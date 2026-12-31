// Horizontal coordinates are thousandths of the canvas. Vertical units are CSS pixels.
export const span=1000;
export const gap=12;
export const maxFrameHeight=1600;
export const snap=8;
export const parts=p=>[...p.maps,...p.nodes];
const minWidgetHeight=100,minWidgetWidth=160;
export const minimum=item=>item.component?{w:minWidgetWidth,h:minWidgetHeight}:{w:300,h:320};
const clamp=(v,min,max)=>Math.min(max,Math.max(min,Math.round(v)));
export function checkFrame(item){
 const f=item.freeBox;
 if(f===undefined)return;
 if(!f||typeof f!=='object'||Object.keys(f).some(k=>!['x','y','w','h','z','locked','group'].includes(k))||
   ('locked' in f&&typeof f.locked!=='boolean')||
   ('group' in f&&(typeof f.group!=='string'||!/^[a-f0-9-]{36}$/.test(f.group)))||
   ('z' in f&&(!Number.isSafeInteger(f.z)||f.z<0||f.z>100000))||
   !['x','y','w','h'].every(k=>Number.isSafeInteger(f[k]))||
   f.x<0||f.y<0||f.x+f.w>span||f.w<minimum(item).w||f.h<minimum(item).h||f.h>maxFrameHeight||f.y>100000)
   throw Error('自由布局的组件位置或尺寸超出画布范围。');
}
export function frames(p){
 const saved=parts(p).filter(i=>i.freeBox);
 let y=Math.max(0,...saved.map(i=>i.freeBox.y+i.freeBox.h+gap));
 const result=new Map(saved.map(i=>[i.id,i.freeBox]));
 const row=(items,n,height)=>{
   for(let i=0;i<items.length;i+=n){
     const batch=items.slice(i,i+n);
     const w=Math.floor((span-gap*(batch.length-1))/batch.length);
     batch.forEach((item,j)=>result.set(item.id,{x:j*(w+gap),y,w,h:height}));
     y+=height+gap;
   }
 };
 const pending=p.nodes.filter(i=>!i.freeBox);
 const cards=pending.filter(i=>/Formula$/.test(i.component));
 row(cards,3,140);
 row(p.maps.filter(i=>!i.freeBox),2,480);
 row(pending.filter(i=>!cards.includes(i)),2,300);
 return result;
}
export function materialize(p){
 const boxes=frames(p);
 for(const item of parts(p))item.freeBox={...boxes.get(item.id)};
 p.freeBoard=true;
}
export function shifted(items,dx,dy){
 const x=clamp(dx,-Math.min(...items.map(f=>f.x)),span-Math.max(...items.map(f=>f.x+f.w)));
 const y=clamp(dy,-Math.min(...items.map(f=>f.y)),100000-Math.max(...items.map(f=>f.y)));
 return items.map(f=>({...f,x:f.x+x,y:f.y+y}));
}
export function resized(item,f,dx,dy){
 const limit=minimum(item);
 return {...f,w:clamp(f.w+dx,limit.w,span-f.x),h:clamp(f.h+dy,limit.h,maxFrameHeight)};
}
export function aligned(list,op){
 const a=list[0];
 return list.map(b=>{
   const f={...b};
   if(op==='左对齐')f.x=a.x;
   else if(op==='右对齐')f.x=a.x+a.w-b.w;
   else if(op==='顶对齐')f.y=a.y;
   else if(op==='底对齐')f.y=a.y+a.h-b.h;
   else if(op==='水平居中')f.x=Math.round(a.x+(a.w-b.w)/2);
   else if(op==='垂直居中')f.y=Math.round(a.y+(a.h-b.h)/2);
   else if(op==='等宽')f.w=a.w;
   else if(op==='等高')f.h=a.h;
   else throw Error('请选择对齐方式。');
   return f;
 });
}
export function updateFrames(p,edits){
 const all=parts(p);
 for(const item of all){
   const old=item.freeBox,box=edits.get(item.id);
   if(old?.locked&&box&&['x','y','w','h'].some(k=>old[k]!==box[k]))throw Error('位置已锁定，请先解锁或选择其他位置。');
 }
 const next=all.map(item=>({...item,freeBox:edits.get(item.id)??item.freeBox}));
 next.forEach(checkFrame);
 materialize(p);
 for(const item of all)if(edits.has(item.id))item.freeBox={...edits.get(item.id)};
}

export const intersects=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
export function collisions(boxes){
 const ids=new Set(), prior=[];
 for(const [id,f] of boxes){
   for(const [other,b] of prior)if(intersects(f,b)){ids.add(id);ids.add(other)}
   prior.push([id,f]);
 }
 return ids;
}
// Move the requested objects first. Only push neighbours affected by this edit.
export function avoidOverlap(base,edits,axis='y'){
 const next=new Map(edits),fixed=[];
 const rest=[...base].filter(([id])=>!edits.has(id)).sort((a,b)=>a[1].y-b[1].y||a[1].x-b[1].x);
 for(const [id,initial] of [...edits,...rest]){
   let f=initial;
   const horizontal=axis==='x'&&edits.has(id);
   const blocks=fixed.filter(b=>edits.has(id)||b.moved);
   for(let attempt=0;attempt<blocks.length;attempt++){
     const hits=blocks.filter(b=>intersects(f,b.frame));
     if(!hits.length)break;
     if(horizontal){
       const x=Math.max(...hits.map(({frame:b})=>b.x+b.w+gap));
       if(x+f.w>span)throw Error('横向空间不足，请先缩小组件或关闭自动避让。');
       f={...f,x};
     }else f={...f,y:Math.max(...hits.map(({frame:b})=>b.y+b.h+gap))};
   }
   if(f!==initial)next.set(id,f);
   fixed.push({frame:f,moved:next.has(id)});
 }
 return next;
}
export function stack(boxes,id,front){
 const order=[...boxes].sort((a,b)=>(a[1].z??0)-(b[1].z??0)).map(([key])=>key).filter(k=>k!==id);
 if(front)order.push(id);else order.unshift(id);
 return new Map(order.map((key,z)=>[key,{...boxes.get(key),z}]));
}

// Auto-placement only. Keep the original order, gaps and independent columns.
// Reflow from the immutable proposal, so late data and repeated measures do not accumulate offsets.
export function fitContent(base,heights,preservePositions=false){
 const fitted=new Map();
 for(const [id,box] of [...base].sort((a,b)=>a[1].y-b[1].y)){
   const measured=heights.get(id);
   const h=measured>0&&!box.locked?clamp(Math.ceil(measured),minWidgetHeight,maxFrameHeight):box.h;
   let oldBottom=0,newBottom=0;
   for(const [priorId,prior] of fitted){
     const old=base.get(priorId);
     if(old.y+old.h<=box.y&&old.x<box.x+box.w&&box.x<old.x+old.w){
       oldBottom=Math.max(oldBottom,old.y+old.h);
       newBottom=Math.max(newBottom,prior.y+prior.h);
     }
   }
   const y=box.y+Math.max(preservePositions?0:-oldBottom,newBottom-oldBottom);
   fitted.set(id,{...box,y,h});
 }
 return fitted;
}

// Reserve only missing space beside the existing map group. Keep other columns intact.
export function moveWidgets(plan,moves){
 const base=frames(plan),maps=plan.maps.map(m=>base.get(m.id));
 const left=Math.min(...maps.map(b=>b.x)),right=Math.max(...maps.map(b=>b.x+b.w));
 const top=Math.min(...maps.map(b=>b.y));
 const edits=new Map();
 const available={left:left-gap,right:span-right-gap};
 const inset={left:0,right:0};
 for(const [id,side] of moves){
   const old=base.get(id);
   if(old.locked||old.group)throw Error('请先解锁或取消编组再移动组件。');
   if(side==='top'||side==='bottom'){
     const y=side==='top'?0:Math.max(...[...base].filter(([k])=>!moves.has(k)).map(([,b])=>b.y+b.h+gap));
     edits.set(id,{...old,y});
   }else{
     const w=Math.min(old.w,available[side]>=minWidgetWidth?available[side]:248);
     inset[side]=Math.max(inset[side],w-available[side]);
     edits.set(id,{...old,x:side==='left'?0:span-w,y:top,w});
   }
 }
 if(inset.left||inset.right){
   const scale=x=>left+inset.left+Math.round((x-left)*(right-left-inset.left-inset.right)/(right-left));
   for(const m of plan.maps){
     const b=base.get(m.id);
     const resized={...b,x:scale(b.x),w:scale(b.x+b.w)-scale(b.x)};
     checkFrame({...m,freeBox:resized});
     base.set(m.id,resized);
   }
 }
 const placed=avoidOverlap(base,edits);
 for(const m of plan.maps)if(!placed.has(m.id))placed.set(m.id,base.get(m.id));
 updateFrames(plan,placed);
}
