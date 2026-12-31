import {CardMenu} from './card-menu.mjs';
import {DataDock,dockEvents} from './data-dock.mjs';
import {fields as pickFields,sources as pickSources,picker as dataPicker} from './data-choice.mjs';
import {appearanceOf,paintCards,paste,ReuseDialog} from './reuse.mjs';
import {Wires} from './wires.mjs';
import {MultiEdit} from './target-edit.mjs';
import {directTools} from './direct-tools.mjs';
import {placedPlan} from './builder.mjs';
import {frames,updateFrames,avoidOverlap} from '../../src/multi/free-geometry.mjs';
import {ruleBadge,linkSettings,incoming,toggleTarget} from './rule-view.mjs';
import {position,picker,reveal,touchMove} from './move.mjs';
import {Gallery,append,actions,inlineTitle} from './builder-view.mjs';
import {grip,appearance} from './card-tools.mjs';
import {h,reactive} from 'vue';
import {group,regions,placeNode,adjacent} from './placement.mjs';
import {nameOf,widgetKinds} from '../../src/multi/model.mjs';
import {canonical} from '../../src/multi/contract.mjs';
import {fieldLabel,itemLabel} from '../../src/business-labels.mjs';
import {button,Widgets} from '../../src/multi/editor.mjs';

const label=(s,n)=>itemLabel(s.p.sources.find(v=>v.id===n.source),n);
const option=(id,title)=>h('option',{value:id},title);
function update(s,id,to,before){
 const ui=s.adapters.studio;
 try{
   const nodes=placeNode(s.p,id,to,before);
   s.p.nodes=nodes;
   ui.select(id);
   ui.notice='布局已更新，可撤销。';
 }catch(e){ui.notice=e.message}
}
function drop(s,to,target){
 const ui=s.adapters.studio;
 return {
   onDragover:e=>{
     if(!ui.drag||ui.drag===target)return;
     e.preventDefault();
     e.dataTransfer.dropEffect='move';
     e.currentTarget.classList.add('ce-over');
   },
   onDragleave:e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.classList.remove('ce-over')},
   onDrop:e=>{
     e.currentTarget.classList.remove('ce-over');
     if(!ui.drag||ui.drag===target)return;
     e.preventDefault();
     const root=e.currentTarget.closest('.ce-root');
     const id=ui.drag;ui.popup=null;reveal(root,id);
     ui.drag='';
     if(ui.pending?.id===id){
       const node=ui.pending;
       ui.pending=null;
       append(s,node,to,target);
       return;
     }
     const from=s.p.nodes.findIndex(n=>n.id===id);
     const toIndex=s.p.nodes.findIndex(n=>n.id===target);
     const after=from>=0&&from<toIndex&&group(s.p.nodes[from])===to;
     const next=after?s.p.nodes.slice(toIndex+1).find(n=>group(n)===to)?.id:target;
     update(s,id,to,next);
   }
 };
}
export function studio(assistant=null){
 return reactive({assistant,
   propertyMenu(groups){
     return h(CardMenu,{title:'更多属性',picker:true,selected:this.section,show:true,
       items:groups.map(label=>({label,click:()=>{this.section=label}}))});
   },
   dockEvents,dockPanel:s=>h(DataDock,{state:s,key:"data-dock"}),dock:"",dockNote:"",pickFields,pickSources,dataPicker,appearanceOf,paintCards,paste,brush:null,reuse:(state,close)=>h(ReuseDialog,{state,close}),wires:ui=>h(Wires,{ui,toggle:toggleTarget,key:ui.rule.from}),multiTools:(state,group)=>h(MultiEdit,{state,group,key:group.id}),directTools,ruleBadge,
   place(s,node,box){
     const next=placedPlan(s.p,node,box,this.avoid!==false);
     s.p.nodes=next.nodes;
     s.p.maps.forEach((m,i)=>m.freeBox=next.maps[i].freeBox);
     this.select(node.id);
   },locked:new Set(),batch:new Set(),groupName:'',section:'常用',mapId:'',rule:null,linkSettings,description:"",samples:null,popup:null,grip,gallery:s=>h(Gallery,{state:s}),resize:null,renaming:'',pending:null,lastObject:'',mode:'图层',widgetSettings,selected:'',drag:'',notice:'',preview:null,
   select(id){this.section='常用';this.selected=id;this.mode='组件';this.notice=''},
   layer(s,id){if(this.mode==='联动'&&toggleTarget(this,id))return;this.rule=null;this.section='常用';s.active.value=id;s.tab.value='图层';this.mode='图层';this.selected='';this.notice=''},
   attributes(s,n){
     if(this.mode==='联动'&&this.rule?.scope==='targets'){
       const toggle=e=>{e.preventDefault();e.stopPropagation();toggleTarget(this,n.id)};
       return {'data-link-target':this.rule.targets.includes(n.id),role:'button',tabindex:0,'aria-pressed':this.rule.targets.includes(n.id),
         onClickCapture:toggle,onKeydownCapture:e=>{if(['Enter',' '].includes(e.key))toggle(e)},onDragstartCapture:e=>e.preventDefault()};
     }
     return {...drop(s,group(n),n.id),'data-editing':this.mode==='组件'&&this.selected===n.id,
       onClickCapture:e=>{
         if(e.target.closest('button,input,select,a,textarea'))return;
         this.select(n.id);
       }};
   },
   handle(s,n,name){
     if(this.renaming===n.id)return inlineTitle(this,n,name);
     return [button('⠿',e=>{this.select(n.id);position(this,e,s,n.id)},{...touchMove(this,s,n.id),class:'ce-position',title:'移动或交换位置','aria-label':'移动'+name,draggable:true,onDragstart:e=>{this.drag=n.id;position(this,e,s,n.id);e.dataTransfer.setData('text/plain',name)},onDragend:()=>{this.drag='';this.popup=null}}),button(name,()=>this.select(n.id),{
       ...touchMove(this,s,n.id),class:'ce-handle',onDblclick:()=>{this.renaming=n.id},draggable:true,'aria-label':'设置'+name,title:'点击设置，双击改名，拖动换位置',
       onDragstart:e=>{this.drag=n.id;position(this,e,s,n.id);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',name)},
       onDragend:()=>{this.drag='';this.popup=null}
     })];
   },
   targets(s){
     return this.popup?picker(s,drop,update):null;
   }
 });
}
function formula(s,node,field){
 const cfg=node.config;
 const source=s.p.sources.find(v=>v.id===node.source);
 const rows=s.data.value[node.source]||[];
 const columns=s.fields(node.source).filter(k=>{
   if(!source?.display?.labels?.[k]||fieldLabel(source,k)===k&&/^[_a-z][a-z0-9_]*$/i.test(k)||k===source.key||k===source.x||k===source.y)return false;
   return rows.some(row=>Number.isFinite(row[k]))&&rows.every(row=>row[k]==null||Number.isFinite(row[k]));
 });
 const operation=cfg.operation??(cfg.measure?'SUM':'COUNT');
 const canSum=columns.includes(cfg.measure);
 const choices={COUNT:'数记录条数',SUM:'求和',AVG:'算平均值',MIN:'取最小值',MAX:'取最大值',DISTINCT:'数不同的值'};
 return [
   field('统计内容',pickFields('统计内容',operation==='COUNT'?'':cfg.measure,
     Object.fromEntries([['','每条记录算一次'],...columns.map(k=>[k,fieldLabel(source,k)]),
       ...!canSum&&cfg.measure?[[cfg.measure,'当前统计字段']]:[]]),key=>{
       if(!key){cfg.operation='COUNT';delete cfg.measure}
       else{cfg.measure=key;if(operation==='COUNT')cfg.operation='SUM'}
     },s,node.source,{preview:key=>{
       const ui=s.adapters.studio;
       ui.fieldPreview={id:node.id,patch:{measure:key||undefined,operation:key?operation==='COUNT'?'SUM':operation:'COUNT'}};
       return ()=>{if(ui.fieldPreview?.id===node.id)ui.fieldPreview=null};
     }})),
   operation==='COUNT'?null:field('统计方式',h('select',{'aria-label':'统计方式',value:operation,onChange:e=>cfg.operation=e.target.value},
     Object.entries(choices).filter(([k])=>k!=='COUNT'&&(canSum||k==='DISTINCT')).map(([k,v])=>option(k,v)))),
   h('small','修改统计后，请同步核对标题和单位。')
 ];
}
function commonFields(s,node,kind,field){
 const cfg=node.config;
 const chart=['ChoraCategory','ChoraBar','ChoraPie'].includes(kind);
 const summary=chart||kind==='ChoraFormula';
 const source=s.p.sources.find(v=>v.id===node.source);
 const fields=[];
 if(cfg.dimension){
   const name=fieldLabel(source,cfg.dimension);
   const known=name!==cfg.dimension||!/^[_a-z][a-z0-9_]*$/i.test(name);
   if(known)fields.push(h('small','当前按“'+name+'”'+(chart?'分组':'筛选')));
 }
 if(summary)fields.push(...formula(s,node,field));
 if(chart){
   const palettes={'':'默认',Sunset:'落日',Bold:'鲜明',Prism:'多彩',Safe:'柔和',TealRose:'青红'};
   if(cfg.palette&&!Object.hasOwn(palettes,cfg.palette))palettes[cfg.palette]='当前配色';
   fields.push(field('图表配色',h('select',{'aria-label':'图表配色',value:cfg.palette||'',onChange:e=>{
     if(e.target.value)cfg.palette=e.target.value;else delete cfg.palette;
   }},Object.entries(palettes).map(([k,v])=>option(k,v)))));
 }
 if(kind==='ChoraCategoryControl'&&cfg.initialValue===undefined){
   fields.push(field('允许多选',h('input',{type:'checkbox',checked:cfg.multiple!==false,onChange:e=>{
     cfg.multiple=e.target.checked;s.clear(node.id);
   }})));
 }


 return fields;
}
function boxFields(s,node,field){
 const ui=s.adapters.studio;
 const box=frames(s.p).get(node.id);
 return Object.entries({x:'距左 (%)',y:'距顶 (像素)',w:'宽度 (%)',h:'高度 (像素)'}).map(([key,label])=>{
   const scale=['x','w'].includes(key)?10:1;
   return field(label,h('input',{type:'number','aria-label':label,step:1/scale,value:box[key]/scale,onChange:e=>{
     try{
       const value=e.target.valueAsNumber*scale;
       const edit=new Map([[node.id,{...box,[key]:value}]]);
       updateFrames(s.p,ui.avoid===false?edit:avoidOverlap(frames(s.p),edit));
       ui.notice='已更新，可撤销';
     }catch(error){ui.notice=error.message;e.target.value=box[key]/scale}
   }}));
 });
}
export function widgetSettings(s,node){
 const ui=s.adapters.studio;
 if(!node)return h('p','当前地图还没有组件，请点击添加组件。');
 const p=s.p,kind=canonical(nameOf(node.component));
 const move=(name,step)=>{
   const before=adjacent(p,node,step);
   return button(name,()=>update(s,node.id,group(node),before),{disabled:before===null});
 };
 const field=(name,control)=>h('label',{class:'mx-field'},[h('span',name),control]);
 return h('div',{class:'ce-properties',key:node.id},[
   ui.section==='数据'?h(Widgets,{target:node.id}):ui.section==='布局'&&p.freeBoard?[
    ...boxFields(s,node,field),appearance(ui,node,kind,true),actions(s,node)
   ]:ui.section==='布局'?[
   appearance(ui,node,kind),

   field('摆放位置',h('select',{'aria-label':'摆放位置',value:group(node),onChange:e=>{
     update(s,node.id,e.target.value);e.target.value=group(p.nodes.find(n=>n.id===node.id));
   }},[
     ...(p.panels??[]).map((a,i)=>option('panel:'+a.id,(a.name||'组合 '+(i+1))+' · '+(regions[a.side]||'地图内'))),
     ...Object.entries(regions).map(([k,v])=>option('side:'+k,'地图'+v))
   ])),

   h('div',{class:'ce-order'},[move('往前移',-1),move('往后移',1)]),
   actions(s,node)]:[
   field('显示标题',h('input',{'aria-label':'显示标题',value:node.name,
     onInput:e=>{ui.titlePreview={id:node.id,name:e.target.value.trim()}},
     onBlur:()=>{ui.titlePreview=null},onChange:e=>{node.name=e.target.value.trim()||node.name;e.target.value=node.name}})),
   ...commonFields(s,node,kind,field),
   kind==='ChoraTable'?button('配置列与时间格式',()=>ui.section='数据'):null,
   ...(!['ChoraFormula','ChoraCategory','ChoraPie','ChoraBar','ChoraTable'].includes(kind)?[
     h(Widgets,{target:node.id,common:true})]:[]),
   incoming(s,node)]
 ]);
}
