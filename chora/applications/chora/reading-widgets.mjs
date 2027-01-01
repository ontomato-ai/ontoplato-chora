import {h,ref,computed,onBeforeUnmount,watch} from 'vue';
import {samplesOf} from '../../src/multi/observations.mjs';
import {cluster} from '../../src/multi/features.mjs';
import {overviewZoom,glyph,detailZoom} from '../../src/multi/motion.mjs';
import {categoryScale} from '../../src/analysis/symbols.mjs';

const configs={
 ChoraFormula:['operation'],ChoraTextControl:['dimension'],ChoraBar:['dimension','mark','operation'],
 ChoraInfoCard:['device','infoFields','infoTitle'],ChoraPlayback:['track','samples','period','targetLayer']
};
export function readableNodes(plan){
 if(plan.panels?.length||plan.controls?.length)return false;
 if(plan.nodes.length&&(plan.sources.length!==1||plan.layers.length!==1))return false;
 if(new Set(plan.nodes.map(n=>n.component)).size!==plan.nodes.length)return false;
 if(plan.filterBindings.length!==plan.nodes.length)return false;
 return plan.nodes.every(({component,config:c,id,source,side,panel})=>{
   if(panel||source!==plan.sources[0].id||!Object.hasOwn(configs,component)||!c||
     Object.keys(c).some(k=>!configs[component].includes(k))||
     !plan.filterBindings.some(b=>b.from===id&&b.scope==='source'))return false;
   if((['ChoraFormula','ChoraTextControl'].includes(component)?'top':'right')!==side)return false;
   if(c.operation&&c.operation!=='COUNT')return false;
   if(component==='ChoraPlayback')return !!c.samples&&c.track===plan.sources[0].key&&c.targetLayer===plan.layers[0].id;
   if(component==='ChoraInfoCard')return c.device===plan.sources[0].key;
   return component==='ChoraFormula'||!!c.dimension;
 });
}
export function projected([lng,lat]){
 return {x:(lng+180)/360,y:(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2};
}
// One result per layer for this mounted viewer. Tile redraws and panning
// do not change cluster membership at the same integer zoom.
export function viewGroups(){
 const cache=new WeakMap();
 return (layer,points,z,selected)=>{
   if(!layer.adaptive||z>=overviewZoom)return points;
   const level=Math.floor(z),last=cache.get(layer);
   if(last?.points===points&&last.level===level&&last.selected===selected)return last.items;
   const items=grouped(layer,points,level,selected);
   cache.set(layer,{points,level,selected,items});
   return items;
 };
}
export function grouped(layer,points,z,selected){
 if(!layer.adaptive||z>=overviewZoom)return points;
 const rest=points.filter(p=>p.row!==selected);
 const groups=cluster({...layer,radius:34},rest,z);
 return groups.map(pt=>pt.group?{...pt,...projected(pt.position)}:pt).concat(points.filter(p=>p.row===selected));
}
export function renderSymbol(ctx,pt,layer,a,b,z,chosen){
 const size=pt.group?14:chosen?9:layer.bearing?7:5;
 ctx.save();ctx.translate(a,b);
 ctx.fillStyle=pt.group?'#15577c':pt.color??layer.color;
 ctx.beginPath();
 const kind=layer.bearing&&!pt.group?glyph(layer,pt.row):'rest';
 if(kind==='arrow'){
   const r=pt.row[layer.bearing]*Math.PI/180;
   ctx.rotate(r);ctx.moveTo(0,-size);ctx.lineTo(size*.67,size);ctx.lineTo(0,size*.6);ctx.lineTo(-size*.67,size);ctx.closePath();ctx.rotate(-r);
 }else if(kind==='diamond'){ctx.rotate(Math.PI/4);ctx.rect(-4,-4,8,8);ctx.rotate(-Math.PI/4)}
 else ctx.arc(0,0,size,0,Math.PI*2);
 ctx.fill();ctx.stroke();
 ctx.font='12px sans-serif';ctx.textBaseline='middle';
 if(pt.group){
   ctx.fillStyle='#fff';ctx.textAlign='center';ctx.fillText(String(pt.value),0,0,24);
 }else if(layer.nameField&&(chosen||z>=detailZoom)){
   const text=String(pt.row[layer.nameField]??'');
   ctx.lineWidth=3;ctx.strokeText(text,size+3,0);ctx.fillStyle='#183857';ctx.fillText(text,size+3,0);
 }
 ctx.restore();
}
export function counts(points,key){
 const values=new Map();
 for(const {row} of points){
   const v=row[key];
   if(v!=null&&v!=='')values.set(v,(values.get(v)??0)+1);
 }
 return [...values].sort((a,b)=>b[1]-a[1]);
}
export function colors(layer,rows){
 if(!layer.category)return ()=>layer.color;
 const color=categoryScale(rows.map(r=>r[layer.category]));
 return row=>color(row[layer.category]);
}
export function readerControls(props,selected,draw,reset){
 const query=ref(''),filter=ref(),cursor=ref(-1),playing=ref(false);
 let timer;
 const node=type=>props.scene.nodes.find(n=>n.component===type);
 const results=computed(()=>{
   const items=props.scene.layers[0].points;
   const key=node('ChoraTextControl')?.config.dimension;
   const q=query.value.trim().toLowerCase();
   return key&&q?items.filter(p=>String(p.row[key]??'').toLowerCase().includes(q)):items;
 });
 const filtered=computed(()=>{
   const key=node('ChoraBar')?.config.dimension;
   return key&&filter.value!=null?results.value.filter(p=>p.row[key]===filter.value):results.value;
 });
 const track=computed(()=>{
   const key=node('ChoraPlayback')?.config.samples;
   return key&&selected.value? samplesOf(selected.value.row[key]):[];
 });
 function stop(){clearInterval(timer);playing.value=false}
 function play(){
   if(playing.value)return stop();
   cursor.value=0;playing.value=true;
   timer=setInterval(()=>{
     if(cursor.value>=track.value.length-1)return stop();
     cursor.value++;
   },700);
 }
 watch(cursor,draw);
 watch(selected,(next,old)=>{
   if(old&&next?.source.id===old.source.id&&next.row[next.source.key]===old.row[old.source.key]){
     const field=node('ChoraPlayback')?.config.samples;
     if(field&&cursor.value>=0){
       const t=samplesOf(old.row[field])[cursor.value]?.[0];
       cursor.value=Math.max(0,track.value.findLastIndex(sample=>sample[0]<=t));
     }
     return;
   }
   stop();cursor.value=-1;
 },{flush:'sync'});
 onBeforeUnmount(stop);
 function bar(c){
   const groups=counts(results.value,c.dimension);
   return groups.map(([label,count])=>h('button',{type:'button','aria-pressed':filter.value===label,
     onClick:()=>{filter.value=filter.value===label?undefined:label;reset()}},[
       h('span',String(label)),h('b',String(count)),h('i',{style:{width:100*count/groups[0][1]+'%'}})]));
 }
 function details(c){
   const pt=selected.value;
   if(!pt)return '点选对象查看详情';
   const fields=c.infoFields?JSON.parse(c.infoFields):Object.keys(pt.source.display.labels);
   return [h('button',{type:'button',onClick:()=>{selected.value=null;draw()}},'关闭详情'),
     ...fields.map(k=>h('div',[pt.source.display.labels[k]+' · ',String(pt.row[k]??'—')]))];
 }
 function playback(){
   const rows=track.value;
   if(!rows.length)return '点选对象查看轨迹';
   const index=cursor.value<0?rows.length-1:cursor.value;
   return [h('div',new Date(rows[index][0]).toISOString()),h('input',{type:'range',min:0,max:rows.length-1,value:index,
     'aria-label':'轨迹时间',onInput:e=>{stop();cursor.value=Number(e.target.value)}}),
     h('button',{type:'button',disabled:rows.length<2,onClick:play},playing.value?'暂停':'播放轨迹')];
 }
 const views={
   ChoraBar:bar,ChoraInfoCard:details,ChoraPlayback:playback,
   ChoraFormula:()=>h('strong',String(filtered.value.length)),
   ChoraTextControl:()=>h('input',{type:'search',placeholder:'输入关键词',value:query.value,
     onInput:e=>{query.value=e.target.value;filter.value=undefined;reset()}})
 };
 function render(side){
   const nodes=props.scene.nodes.filter(n=>n.side===side);
   return nodes.length?h('div',{class:'cr-'+side},nodes.map(n=>h('section',{key:n.id,'data-component':n.component},[
     h('label',n.name),views[n.component](n.config)]))):null;
 }
 return {filtered,render,track,cursor,node,query,filter};
}
