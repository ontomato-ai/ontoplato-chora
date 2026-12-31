// Measurements belong only to this edit surface and the applied node array.
const anchors=new WeakMap();
const topSelector=':scope > .mc-above .mx-top .mx-bar > .mx-panel-body';
const sideSelector=':scope > .mx-region > .mx-stack';
const cards=parent=>[...parent.children].filter(w=>w.dataset.widget&&w.offsetWidth);
function region(parent){
 const column=parent.closest('.mx-region');
 return column?.classList.contains('mx-left')?'left':column?.classList.contains('mx-right')?'right':'top';
}

export function captureDocks(work){
 const result=new Map();
 if(!work)return result;
 const origin=work.getBoundingClientRect();
 for(const parent of work.querySelectorAll(topSelector+','+sideSelector)){
   const side=region(parent);
   const top=parent.getBoundingClientRect().top;
   for(const card of cards(parent)){
     const r=card.getBoundingClientRect();
     result.set(card.dataset.widget,{side,x:r.left-origin.left,y:r.top-top,w:r.width,h:r.height});
   }
 }
 return result;
}

export function rememberDocks(nodes,measurements){
 if(measurements?.size)anchors.set(nodes,measurements);
}

export function rowOffsets(boxes,start,width,gap){
 const sorted=[...boxes].sort((a,b)=>a.x-b.x);
 if(!sorted.length||sorted.some(b=>b.y!==sorted[0].y))return;
 let cursor=start;
 const offsets=new Map();
 for(const box of sorted){
   const x=Math.max(cursor,box.x);
   offsets.set(box,x-cursor);
   cursor=x+box.w+gap;
 }
 if(cursor-gap<=start+width)return offsets;
}

// Use the vacant interval above a retained card, or append after it.
export function tableSlot(above,below,gap,minimum){
 const before=above-gap,after=below-gap;
 if(before>=minimum)return {order:-1,limit:Math.floor(before)};
 if(after>=minimum)return {order:1};
}

function fitRow(parent,measurements,origin,view){
 const items=cards(parent);
 if(!items.length||items.length!==parent.children.length)return;
 const boxes=items.map(w=>measurements.get(w.dataset.widget));
 if(boxes.some(b=>b?.side!=='top'))return;
 const bounds=parent.getBoundingClientRect();
 const style=view.getComputedStyle(parent);
 if(style.display!=='flex')return;
 const padding=parseFloat(style.paddingLeft)+parent.clientLeft;
 const offsets=rowOffsets(boxes,bounds.left-origin+padding,
   parent.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight),parseFloat(style.columnGap)||0);
 if(!offsets)return;
 items.forEach((w,i)=>{
   w.style.setProperty('--anchor-width',boxes[i].w+'px');
   w.style.setProperty('--anchor-height',boxes[i].h+'px');
   w.style.setProperty('--anchor-gap',offsets.get(boxes[i])+'px');
   w.dataset.dockAnchor='row';
 });
}

export function fitAnchors(work,nodes,view){
 const measurements=anchors.get(nodes);
 const origin=work.getBoundingClientRect().left;
 for(const w of work.querySelectorAll(':scope > .mc-above [data-dock-anchor]'))delete w.dataset.dockAnchor;
 if(!measurements)return;
 for(const parent of work.querySelectorAll(topSelector))fitRow(parent,measurements,origin,view);
}

export function openSlot(table,nodes,minimum,limit,view){
 const measurements=anchors.get(nodes);
 const parent=table.parentElement;
 if(!measurements||!parent.classList.contains('mx-stack'))return;
 const side=region(parent);
 if(measurements.get(table.dataset.widget)?.side===side)return;
 const others=cards(parent).filter(w=>w!==table);
 const boxes=others.map(w=>measurements.get(w.dataset.widget));
 if(!boxes.length||boxes.some(b=>b?.side!==side))return;
 const gap=parseFloat(view.getComputedStyle(parent).rowGap)||0;
 const above=Math.min(...boxes.map(b=>b.y));
 const bottom=Math.max(...boxes.map(b=>b.y+b.h));
 return tableSlot(above,limit-bottom,gap,minimum);
}
