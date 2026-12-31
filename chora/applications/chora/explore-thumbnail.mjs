import {categoryScale} from '../../src/analysis/symbols.mjs';
import {controls} from '../../src/multi/contract.mjs';
import {shape,instant,kinds} from '../../src/multi/model.mjs';

function tracks(rows,config,color){
 const groups=new Map();
 const {track,period}=config;
 for(const row of rows){
   const key=row[track];
   if(key==null||!Number.isFinite(instant(row[period])))continue;
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(row);
 }
 return [...groups.values()].filter(group=>group.length>1).map(group=>({
   geometry:{type:'LineString',coordinates:group.sort((a,b)=>instant(a[period])-instant(b[period])).map(r=>r.xy)},
   properties:{color,width:2}
 }));
}
export function thumbnail({plan,data}){
 const shapes=[];
 let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity;
 function include(coords){
   if(Array.isArray(coords[0]))return coords.forEach(include);
   west=Math.min(west,coords[0]);east=Math.max(east,coords[0]);
   south=Math.min(south,coords[1]);north=Math.max(north,coords[1]);
 }
 for(const layer of plan.layers){
   const source=plan.sources.find(s=>s.id===layer.source);
   const rows=data[source.id],{color,measure}=layer;
   const key=layer.category||groupField(plan,layer,rows);
   const tint=key&&categoryScale(rows.map(r=>r[key]),layer.palette||'Safe');
   const track=plan.nodes.find(n=>n.component==='ChoraPlayback'&&n.config.targetLayer===layer.id);
   if(track)shapes.push(...tracks(rows.map(r=>({...r,xy:shape(r,source).coordinates})),track.config,color));
   const metrics=measure?rows.map(r=>r[measure]).filter(Number.isFinite):[];
   const min=metrics.reduce((a,b)=>Math.min(a,b),Infinity),max=metrics.reduce((a,b)=>Math.max(a,b),-Infinity);
   for(const row of rows){
     let geometry=shape(row,source);
     if(layer.type==='Arc')geometry={type:'LineString',coordinates:[geometry.coordinates,[row[layer.targetX],row[layer.targetY]]]};
     include(geometry.coordinates);
     const scale=max>min&&Number.isFinite(row[measure])?(row[measure]-min)/(max-min):0;
     shapes.push({geometry,properties:{...layer.type==='Arc'?{lineAlpha:arcStyle(rows.length).opacity}:{},color:tint?tint(row[key]):color,r:3+scale*6,alpha:0.15+scale*0.65,width:layer.type==='Arc'?0.7:2,label:''}});
   }
 }
 return {fit:plan.title,shapes,focus:[{longitude:west,latitude:south},{longitude:east,latitude:north}]};
}

// composeWidgets uses source.id + component as the control id. Bind on
// replay so earlier receipts still verify against the original plan.
function editorBinding(plan,c){
 if(c.component==='ChoraLinkEditor')return {...c,name:controls[c.component]};
 if(!['ChoraLayerStyleEditor','ChoraInteractionEditor'].includes(c.component))return c;
 const layer=plan.layers.find(l=>c.layer?l.id===c.layer:c.id===l.source+c.component);
 if(!layer)throw Error('无法核对控件所属图层');
 return {...c,layer:layer.id,name:layer.name+' · '+controls[c.component]};
}
// A numeric Choropleth needs a sequential palette. A solid layer colour
// alone causes the renderer to paint every polygon identically.
export function displayPlan(plan){
 return {...plan,...plan.controls?{controls:plan.controls.map(c=>editorBinding(plan,c))}:{},layers:plan.layers.map(l=>{
   const grid=l.type==='H3'||l.type==='Quadbin';
   const colorScale=grid||l.type==='Choropleth'&&l.measure;
   const duplicate=plan.layers.some(o=>o.id!==l.id&&o.name===l.name&&o.type!==l.type);
   return {...l,...duplicate?{name:l.name+' · '+kinds[l.type]}:{},
     ...colorScale&&!l.palette&&!l.category?{palette:l.type==='Quadbin'?'#ffe6c5,#eb8938,#a43d0d':'#d6efff,#4b9bd6,#123e80'}:{}};
 })};
}

// The colour lookup in the renderer uses six entries. Avoid reusing a colour.
function groupField(plan,layer,rows){
 if(layer.category||layer.palette||layer.measure||layer.type!=='Point')return;
 const options=plan.nodes.filter(n=>n.source===layer.source&&
   ['ChoraCategoryControl','ChoraComparativeFormula','ChoraPlayback','ChoraPie','ChoraCategory'].includes(n.component));
 for(const {config} of options){
   const key=config.track||config.dimension;
   if(!key)continue;
   const groups=new Set(rows.map(r=>r[key]));
   if(groups.size>1&&groups.size<=6&&[...groups].every(v=>typeof v==='string'&&v.trim()))return key;
 }
}
export function visualPlan(plan,data,config=[]){
 const display=displayPlan(plan);
 const layers=display.layers.map(layer=>{
   const i=plan.sources?.findIndex(s=>s.id===layer.source);
   const tile=config[i]?.view?.component?.match(/^Chora(VectorTile|RasterTile)Layer$/)?.[1];
   if(tile)return {...layer,name:plan.layers.find(l=>l.id===layer.id).name+' · '+kinds[tile]};
   if(layer.type==='Arc')return {...arcStyle(data[layer.source].length),...layer};
   const category=groupField(plan,layer,data[layer.source]);
   return category?{...layer,category,palette:'Safe'}:layer;
 });
 return {...display,layers};
}

// Only link repeated views with identical, non-null primary key populations.
function twins(a,b,data){
 if(!a.type||a.type!==b.type||!a.key||a.key!==b.key||a.kind!==b.kind)return false;
 const left=data[a.id],right=data[b.id];
 if(!left?.length||left.length!==right?.length)return false;
 const keys=new Set(left.map(r=>r[a.key]));
 return keys.size===left.length&&new Set(right.map(r=>r[b.key])).size===right.length&&
   right.every(r=>r[b.key]!=null&&keys.has(r[b.key]));
}
function tableNode(n,plan,data){
 if(n.component!=='ChoraTable')return n;
 const s=plan.sources.find(s=>s.id===n.source);
 const target=plan.layers.find(l=>l.source===s.id&&['Point','Line','Polygon','Choropleth','Column','Arc'].includes(l.type));
 const cfg={...n.config};
 if(s.key&&target&&!cfg.targetLayer&&!cfg.related)cfg.targetLayer=target.id;
 if(!cfg.displayColumns&&data[s.id]?.length&&s.display?.labels){
   const rows=data[s.id];
   const keys=Object.keys(s.display.labels).filter(k=>Object.hasOwn(rows[0],k));
   const cols=keys.filter(k=>{
     if(k===s.geometry)return false;
     if(k===s.key||k===s.x||k===s.y)return true;
     const sample=rows.find(row=>row[k]!=null&&row[k]!=='');
     if(!sample)return true;
     const value=sample[k];
     if(typeof value!=='object'&&!(typeof value==='string'&&value.trimStart().startsWith('{')))return true;
     return !shape(sample,{geometry:k});
   });
   if(cols.length&&(s.geometry||cols.length<keys.length))cfg.displayColumns=JSON.stringify(cols);
 }
 return {...n,config:cfg};
}
export function linkedPlan(plan,data){
 const nodes=plan.nodes.map(n=>tableNode(n,plan,data));
 const relations=[...(plan.relations??[])],groups=new Map();
 for(const [i,a] of plan.sources.entries()){
   const b=plan.sources.slice(0,i).find(b=>twins(a,b,data));
   if(!b)continue;
   relations.push({kind:'key',from:b.id,to:a.id,left:b.key,right:a.key,direction:'both'});
   if(!groups.has(b.id))groups.set(b.id,new Set([b.id]));
   groups.get(b.id).add(a.id);
 }
 const items=[...plan.layers,...nodes];
 const filterBindings=(plan.filterBindings??[]).map(b=>{
   const origin=items.find(n=>n.id===b.from);
   const group=[...groups.values()].find(g=>g.has(origin?.source));
   if(!group||b.scope!=='source')return b;
   return {...b,scope:'targets',targets:items.filter(n=>group.has(n.source)).map(n=>n.id)};
 });
 return {...plan,relations,nodes,filterBindings};
}

export function rankedRows(rows,key,measure){
 const valid=rows.filter(r=>r[key]!=null&&Number.isFinite(r[measure]));
 if(!valid.length)return;
 const ordered=valid.sort((a,b)=>b[measure]-a[measure]);
 return {ordered,missing:rows.length-valid.length,spread:ordered[0][measure]-ordered.at(-1)[measure]};
}
export function arcStyle(count){
 // Keep dense route bundles legible without sampling or dropping any routes.
 const scale=Math.max(1,Math.log10(Math.max(1,count)));
 return {width:3/scale,opacity:0.85/scale};
}
