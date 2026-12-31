import {TargetEdit} from './target-edit.mjs';
import {origins} from './rules.mjs';
import {startRule} from './rule-view.mjs';
import {h} from 'vue';
import {canonical} from '../../src/multi/contract.mjs';
import {nameOf} from '../../src/multi/model.mjs';
import {limits} from '../../src/multi/card-style.mjs';

const options=(label,value,values,set)=>h('select',{'aria-label':label,value,onChange:e=>set(e.target.value)},
 Object.entries(values).map(([key,title])=>h('option',{value:key},title)));
const btn=(name,action)=>h('button',{type:'button',onClick:action},name);
export const chartKinds=['ChoraBar','ChoraPie','ChoraCategory'];
export const palettes={'':'默认配色',Sunset:'落日',Bold:'鲜明',Prism:'多彩',Safe:'柔和',TealRose:'青红'};
export function directTools(s,item,name,more,close){
 const ui=s.adapters.studio;
 const kind=item.type?'layer':item.component?canonical(nameOf(item.component)):'map';
 const cfg=item.config;
 const title=h('input',{class:'dt-title','aria-label':'就地修改标题',value:ui.titlePreview?.id===item.id?ui.titlePreview.name:name,title:name,maxlength:120,
   onInput:e=>{if(item.component)ui.titlePreview={id:item.id,name:e.target.value.trim()}},
   onChange:e=>{const v=e.target.value.trim();if(v&&v!==item.name)item.name=v;else e.target.value=name;ui.titlePreview=null},
   onBlur:()=>ui.titlePreview=null,
   onKeydown:e=>{
     if(e.isComposing)return;
     if(e.key==='Escape'){e.stopPropagation();e.target.value=item.name||name;ui.titlePreview=null;e.target.blur()}
     if(e.key==='Enter')e.target.blur();
   }});
 const tools=[title];
 if(kind==='ChoraFormula'){
   const [min,max]=limits.fontSize;
   const input=(type,key,label,value)=>h('input',{type,'aria-label':label,title:label,value:(ui.resize?.id===item.id?ui.resize.size[key]:null)??item.cardStyle?.[key]??value,
     ...type==='number'?{min,max,placeholder:'字号'}:{},
     onInput:e=>{if(e.target.validity.valid&&e.target.value)ui.resize={id:item.id,size:{[key]:type==='color'?e.target.value:e.target.valueAsNumber}}},
     onBlur:()=>ui.resize=null,onChange:e=>{
       ui.resize=null;
       if(e.target.validity.valid&&e.target.value)(item.cardStyle??={})[key]=type==='color'?e.target.value:e.target.valueAsNumber;
       else e.target.value=item.cardStyle?.[key]??value;
     }});
   tools.push(input('color','color','快捷数字颜色','#105552'),input('number','fontSize','快捷字号',''));
 }else if(chartKinds.includes(kind)){
   tools.push(options('快捷图表配色',cfg.palette||'',palettes,v=>{if(v)cfg.palette=v;else delete cfg.palette}));
 }else if(kind==='ChoraCategoryControl'&&cfg.initialValue===undefined){
   tools.push(h('label',[h('input',{type:'checkbox',checked:cfg.multiple!==false,onChange:e=>{cfg.multiple=e.target.checked;s.clear(item.id)}}),'多选']));
 }else if(kind==='ChoraTextControl'){
   tools.push(h('input',{'aria-label':'快捷搜索提示',placeholder:'搜索提示',value:cfg.placeholder||'',onChange:e=>cfg.placeholder=e.target.value}));
 }else if(kind==='layer'){
   const locked=ui.locked.has(item.id);
   title.props.disabled=locked;
   if(locked)tools.push(h('small','图层已锁定'));
   else{
     if(item.metricFocus)tools.push(h('small',item.metricFocus.criteria?'颜色按判断标准变化':'颜色和大小按数值变化'),btn('恢复普通点位',()=>{delete item.metricFocus}));
     else if(!item.palette&&!item.category&&['Line','Point','Column','Polygon','Arc'].includes(item.type)){
       tools.push(h('input',{type:'color','aria-label':'快捷图层颜色',value:item.color||'#2169b4',onChange:e=>item.color=e.target.value}));
     }
     tools.push(h('label',['不透明度',h('input',{type:'number',min:0,max:100,value:Math.round(100*(item.opacity??1)),onChange:e=>{
       if(e.target.validity.valid&&e.target.value)item.opacity=e.target.valueAsNumber/100;
       else e.target.value=Math.round(100*(item.opacity??1));
     }}),'%']));
   }
 }else if(kind==='map'){
   if(!item.provider||item.provider==='planet')tools.push(options('快捷底图',item.background||'positron',
      {positron:'浅色',dark:'深色',voyager:'街道'},v=>item.background=v));
   tools.push(btn('定位数据范围',()=>s.runtime.get(item.id)?.run('fit')));
 }
 if(!ui.locked.has(item.id))tools.push(h(TargetEdit,{key:item.id,state:s,item,name}));
 if(origins(s.p).some(n=>n.id===item.id))tools.push(btn('选择联动对象',()=>{more();startRule(s,item)}));
 tools.push(btn('更多设置',more));
 if(close)tools.push(h('button',{type:'button','aria-label':'关闭快捷设置',onClick:close},'×'));
 return h('div',{class:'dt-tools',role:'group','aria-label':'快捷设置',key:item.id,onClick:e=>e.stopPropagation()},tools);
}
