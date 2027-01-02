import {inputs} from '../../src/multi/contract.mjs';
import {widgetKinds} from '../../src/multi/model.mjs';
import {counts} from './reading-widgets.mjs';

// Use the verified plan's components and source bindings. Never copy a
// dashboard's selected values or borrow pixels from a saved board.
export function previewFrame({nodes,layers}){
 const filters=nodes.filter(n=>Object.hasOwn(inputs,n.component));
 const panels=nodes.filter(n=>!filters.includes(n));
 const bottom=panels.filter(n=>n.side==='bottom');
 const side=panels.filter(n=>n.side!=='bottom');
 const width=1080,height=660,x=16,y=130+Math.ceil(filters.length/3)*70;
 const w=width-2*x-(side.length?308:0),h=height-y-(bottom.length?82:16);
 if(h<180)throw Error('筛选控件超出预览范围');
 const source=n=>layers.find(l=>l.source.id===n.source);
 return {width,height,map:{x,y,w,h},filters,side,bottom,source};
}
export function paintFrame(c,frame,scene){
 const {width,height,map,filters,side,bottom,source}=frame;
 const {x,y,w,h}=map;
 const box=(a,b,l,t,color='#fff')=>{c.fillStyle=color;c.fillRect(a,b,l,t)};
 const text=(s,a,b,l,size=17,color='#25394a',weight=500)=>{
   c.fillStyle=color;c.font=weight+' '+size+'px sans-serif';c.fillText(String(s),a,b,l);
 };
 box(0,0,width,y,'#f6f8fa');box(0,y+h,width,height-y-h,'#f6f8fa');
 box(0,y,x,h);box(x+w,y,width-w-x,h);
 box(0,0,width,84);box(x,16,5,27,'#2874ce');
 text(scene.title,32,38,width-54,23,'#162737',700);
 const main=scene.layers[0],groups=main.layer.category?counts(main.points,main.layer.category):[];
 text(scene.stamp?'快照  '+scene.stamp:'图层  '+scene.layers.length,x,70,300,15,'#546978');
 groups.slice(0,6).forEach(([key],i)=>{
   const a=336+i*120;
   box(a,58,12,12,main.points.find(p=>p.row[main.layer.category]===key).color);
   text(key,a+18,70,95,15);
 });
 filters.forEach((n,i)=>{
   const col=i%3,row=Math.floor(i/3),size=(width-24)/Math.min(3,filters.length-row*3);
   const a=x+col*size,b=90+row*70;
   box(a,b,size-8,64);
   const key=n.config.dimension,label=source(n)?.source.display?.labels?.[key];
   text(label||n.name||inputs[n.component],a+12,b+24,size-32,17,'#243648',600);
   text(inputs[n.component],a+12,b+49,size-32,15,'#607389');
 });
 box(x,y-39,width-2*x,32,'#edf7f7');
 const total=scene.layers.reduce((sum,l)=>sum+l.points.length,0);
 text('●  '+scene.layers.map(l=>l.layer.name).join(' · '),x+12,y-17,width-220,16,'#116e73',600);
 text(total+' 个点位',width-155,y-17,120,17,'#164658',600);
 text('Natural Earth',x+10,y+h-10,120,14);
 if(side.length){
   box(x+w,y,12,h,'#f6f8fa');
   const a=x+w+24;
   let b=y+22;
   for(const n of side){
     if(b>height-32)break;
     text(n.name||widgetKinds[n.component],a,b,252,18,'#213749',600);
     b+=29;
     const group=source(n);
     if(group)b=panel(n,group,a,b,height-24);
     b+=18;
   }
 }
 if(bottom.length)text(bottom.map(n=>n.name||widgetKinds[n.component]).join('   ·   '),x+8,height-39,width-48,18);
 function panel(n,{points,layer},a,b,end){
   if(n.component==='ChoraTable'&&layer.nameField){
     for(const pt of points.slice(0,4)){
       if(b>end)break;
       text(pt.row[layer.nameField]??'',a,b,234,16);b+=28;
     }
   }
   if(n.component==='ChoraCategory'&&n.config.dimension){
     const values=counts(points,n.config.dimension);
     for(const [key,count] of values.slice(0,6)){
       if(b>end)break;
       box(a,b-13,206*count/values[0][1],18,'#d5ecec');
       text(key,a+3,b,196,15);text(count,a+218,b,48,15);b+=27;
     }
   }
   if(n.component==='ChoraFormula'&&n.config.operation==='COUNT'&&!n.config.dimension){
     text(points.length,a,b,246,24);b+=32;
   }
   return b;
 }
}
