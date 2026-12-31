import {criteriaPanel} from './criteria-panel.mjs';
import {mapParts,togglePart,pinCamera,openTool} from './map-actions.mjs';
import {batchPlan,splitCommands} from './batch-edit.mjs';
import {BatchPreview} from './batch-preview.mjs';
import {directory} from './contents.mjs';
import {describeEdit} from './edit-journal.mjs';
import {batchTools,checks,move} from './layer-tools.mjs';
import {h,ref,watch} from 'vue';
import {button,ChoraLayerManager,ChoraLayerStyleEditor,ChoraInteractionEditor,LayoutEditor,Sources} from '../src/multi/editor.mjs';
import {kinds,widgetKinds,nameOf,tiles} from '../src/multi/model.mjs';
import {canonical} from '../src/multi/contract.mjs';
import {selection,selectedEdit,applySelected} from './selected-edit.mjs';
import {applyRevision} from '../src/multi/revise.mjs';

function mapSettings(s,map){
 return h('div',{class:'ce-properties'},[
   h('label',{class:'mx-field'},['地图名称',h('input',{'aria-label':'地图名称',value:map.name,onChange:e=>map.name=e.target.value.trim()||map.name})]),
   h('label',{class:'mx-field'},['底图服务',h('select',{'aria-label':'底图服务',value:map.provider??'planet',onChange:e=>map.provider=e.target.value},
     (s.adapters.studio.bases??[['planet','OpenFreeMap'],['amap','高德地图']]).map(([value,text])=>h('option',{value},text)))]),
   map.provider&&map.provider!=='planet'?null:h('label',{class:'mx-field'},['底图',h('select',{'aria-label':'地图底图',value:map.background??'positron',onChange:e=>map.background=e.target.value},
     Object.entries({positron:'浅色',dark:'深色',voyager:'街道'}).map(([value,label])=>h('option',{value},label)))]),
   h('div',{class:'ce-order'},[button('定位数据',()=>s.runtime.get(map.id)?.run('fit')),button('切换平面 / 立体',()=>s.runtime.get(map.id)?.run('pitch'))]),
   button('将当前视角设为默认',()=>{
     const live=s.runtime.get(map.id);
     if(!live)return;
     pinCamera(s,map);
     s.adapters.studio.notice='保存后将使用当前视角';
   }),
   map.keepCamera?button('恢复按数据定位',()=>{
     for(const key of ['center','zoom','pitch','bearing','keepCamera'])delete map[key];
     s.runtime.get(map.id)?.run('fit');
   }):null,
   ...(!map.provider||map.provider==='planet')?Object.entries(mapParts).map(([name,key])=>
     h('label',{class:'mx-field'},[name,h('input',{type:'checkbox',checked:map[key]!==false,onChange:e=>togglePart(map,key,e.target.checked)})])):[],
   h('small','视角与底图只对当前视图生效。')
 ]);
}
function sections(mode,target){
 if(mode==='地图')return ['常用','控件与布局','数据来源','检查'];
 if(mode==='组件')return ['常用','数据','布局'];
 if(mode!=='图层'||!target)return [];
 return ['常用',...target.type==='Point'?['船舶与回放','标准']:[],'样式',...tiles(target.type)?[]:['标签'],'交互','数据','管理'];
}
function promptFor(item,mode){
 if(mode==='地图')return '换成深色底图';
 if(mode==='组件')return item.component==='ChoraFormula'?'数字颜色改为蓝色':'放到右侧';
 if(!item)return '';
 return ({Column:'高度改为 20 倍',Arc:'速度改为 2 倍',Point:'大小改为 8',Heatmap:'半径改为 35 像素'})[item.type]??'不透明度 70%';
}
function subject(s,item,mode,layerLabel){
 const ui=s.adapters.studio;
 const list=mode==='组件'?s.p.nodes:mode==='地图'?s.p.maps:s.p.layers;
 const label=(x,i)=>mode==='图层'?layerLabel(s.p,x):x.name||(mode==='地图'?'地图 '+(i+1):widgetKinds[canonical(nameOf(x.component))]);
 const type=mode==='组件'?widgetKinds[canonical(nameOf(item.component))]:mode==='图层'?kinds[item.type]:'底图';
 return h('div',{class:'ce-subject'},[
   h('select',{'aria-label':'当前'+mode,title:label(item,list.indexOf(item)),value:item.id,onChange:e=>{
     const id=e.target.value;
     if(mode==='图层')ui.layer(s,id);
     else if(mode==='组件')ui.select(id);
     else ui.mapId=id;
   }},list.map((v,i)=>h('option',{value:v.id},label(v,i)))),
   h('small',type)
 ]);
}
function sectionBody(s,item,mode,section,appearance,layerLabel){
 const ui=s.adapters.studio;
 if(mode==='地图')return section==='检查'?checks(s):section==='控件与布局'?h(LayoutEditor):section==='数据来源'?[ui.make?button('管理数据',()=>ui.making=true):null,h(Sources)]:mapSettings(s,item);
 const manager=h(ChoraLayerManager,{simple:false,manage:item?{map:item.map,move}:null,layerLabel:l=>layerLabel(s.p,l)});
 if(!item)return manager;
 if(section==='管理')return [batchTools(s,item),manager];
 if(section==='标准'&&item.type==='Point')return criteriaPanel(s,item);
 if(section==='交互')return h(ChoraInteractionEditor,{spec:{layer:item.id}});
 if(section!=='常用')return h(ChoraLayerStyleEditor,{spec:{section,layer:item.id}});
 return [appearance(item,ui),!ui.make&&s.p.layers.length>1?h(ChoraLayerManager,{simple:true,layerLabel:l=>layerLabel(s.p,l)}):null];
}
const sectionTitles={常用:'基础设置',样式:'外观细节',标签:'文字标签',交互:'交互与信息卡',数据:'数据字段',管理:'图层管理',标准:'业务判断标准','控件与布局':'控件与布局','数据来源':'数据来源',检查:'质量检查'};
function content(s,item,appearance,layerLabel){
 const ui=s.adapters.studio;
 const {mode,section}=ui;
 if(mode==='联动')return ui.linkSettings(s);
 if(mode==='添加')return ui.gallery(s);
 if(mode==='组件')return ui.widgetSettings(s,item);
 if(mode==='图层'&&item&&ui.locked.has(item.id)){
   const manager=h(ChoraLayerManager,{simple:false,manage:{map:item.map,move},layerLabel:l=>layerLabel(s.p,l)});
   return h('div',[h('p','当前图层已锁定'),button('解锁图层',()=>ui.locked.delete(item.id)),manager]);
 }
 const groups=sections(mode,item);
 if(!groups.length)return sectionBody(s,item,mode,section,appearance,layerLabel);
 return h('div',{class:'ce-accordions'},groups.map((group,idx)=>h('details',{
   key:group,class:'ce-group','data-section':group,
   open:group===section||(section==='常用'&&idx<2)
 },[
   h('summary',sectionTitles[group]||group),
   h('div',{class:'ce-group-body'},sectionBody(s,item,mode,group,appearance,layerLabel))
 ])));
}
export function objectPanel(s,ui,appearance,layerLabel){
 const expanded=ref(false),collapsed=ref(false),quickOpen=ref(false),scroll=ref(null),text=ref(''),notice=ref(''),failure=ref(false);
 const context=()=>[ui.mode,selection(s)?.id].join('/');
 watch(context,()=>{collapsed.value=false;text.value='';notice.value='';ui.section='常用';ui.notice=''}, {flush:'sync'});
 watch([context,()=>ui.section],()=>{notice.value='';ui.notice='';if(scroll.value)scroll.value.scrollTop=0});
 function change(mode){
   collapsed.value=false;
   if(mode!=='联动')ui.rule=null;
   ui.mode=mode;
   if(mode==='组件')ui.select(selection(s)?.id||'');
   else ui.selected='';
   ui.section='常用';
 }
 const tree=directory(s,ui,change,layerLabel);
 const sending=ref(false);
 watch(()=>s.p.layers,()=>{if(!failure.value)notice.value=''}, {flush:'sync'});
 async function ask(){
   const raw=text.value.trim();
   if(!raw||sending.value||!ui.assistant)return;
   const id=selection(s).id;
   sending.value=true;
   try{
     if(ui.mode==='图层'&&!ui.locked.has(selection(s)?.id)&&s.businessTiles?.execute(selection(s),raw)){
       text.value='';notice.value='请查看「私有业务瓦片」中的进度。';failure.value=false;return;
     }
     if(openTool(ui,raw)){text.value='';return}
     if(multiple(raw)){
       await ui.assistant(raw,id,true);
       failure.value=false;
       notice.value='助手正在整理，完成后请核对预览。';return;
     }
     const direct=selectedEdit(s,raw);
     if(direct){
       const receipt=describeEdit(s.p,direct.next);
       applySelected(s,direct);
       text.value='';ui.notice='';failure.value=false;
       notice.value=receipt+' · 已应用，可撤销';
       return;
     }
     await ui.assistant(raw,id);
     if(id===selection(s)?.id){text.value='';notice.value='请在问答中查看进度';failure.value=false}
   }catch(e){notice.value=e.message;failure.value=true}
   finally{sending.value=false}
 }
 function multiple(raw){return splitCommands(raw).length>1&&!/[,，]\s*(其余|其他)(?:设置|配置|属性)?(?:保持)?不变[。！]?$/.test(raw)}
 function submit(){
   const raw=text.value.trim();
   if(!raw)return;
   try{
     if(ui.mode==='图层'&&!ui.locked.has(selection(s)?.id)&&s.businessTiles?.execute(selection(s),raw)){
       text.value='';notice.value='请查看「私有业务瓦片」中的进度。';failure.value=false;return;
     }
     if(openTool(ui,raw)){text.value='';return}
     if(multiple(raw)){
       ui.batchPreview=batchPlan(s,raw);failure.value=false;notice.value='';return;
     }
     const edit=selectedEdit(s,raw);
     if(edit){const detail=describeEdit(s.p,edit.next);applySelected(s,edit);notice.value=detail+' · 已应用，可撤销'}
     else if(ui.locked.size)throw Error('请先解锁图层或指定单项属性。');
     else if(/^(?:添加|增加|新增|再加|叠加|显示|隐藏|打开|关闭|移除|删除|把|将)/.test(raw))applyRevision(s,raw);
     else throw Error('请指定当前对象的一项属性或使用上方设置。');
     failure.value=false;text.value='';if(!edit)notice.value='已应用，可撤销';
   }catch(e){notice.value=e.message;failure.value=true}
 }
 return ()=>{
   const mode=ui.mode,target=selection(s),groups=sections(mode,target);
   return [ui.batchPreview?h(BatchPreview,{state:s,batch:ui.batchPreview}):null,tree.render(),h('aside',{class:['ce-inspector mx-side ce-studio ce-object-panel',{'ce-expanded':expanded.value,'ce-collapsed':collapsed.value}],'aria-label':'编辑面板'},[
    ui.making&&ui.make?ui.make(s.p,()=>ui.making=false):null,
    h('nav',{'aria-label':'编辑方式'},[tree.small.value?button('目录',tree.toggle,{'aria-expanded':tree.open.value}):null,...['图层','组件','联动','地图'].map(name=>button(name,()=>change(name),{'aria-pressed':mode===name||name==='组件'&&mode==='添加'})),button(collapsed.value?'展开属性':expanded.value?'收起':'展开',()=>{
      if(collapsed.value)collapsed.value=false;
      else expanded.value=!expanded.value;
    },{class:'ce-expand','aria-label':collapsed.value?'展开属性面板':expanded.value?'收起扩展设置':'展开设置','aria-expanded':!collapsed.value&&expanded.value}),
    button('−',()=>{collapsed.value=true;expanded.value=false},{class:'ce-fold-properties','aria-label':'收起属性面板',title:'收起属性面板'})]),
    h('header',{class:'ce-object-head'},[
      target?subject(s,target,mode,layerLabel):null,
      mode==='组件'||mode==='添加'?button(mode==='添加'?'返回组件':'＋ 添加组件',()=>change(mode==='添加'?'组件':'添加'),{class:'ce-new-widget'}):null,
      mode==='组件'&&groups.length?h('div',{class:'ce-sections',role:'group','aria-label':'属性分组'},groups.map(group=>button(group,()=>ui.section=group,{'aria-pressed':ui.section===group}))):null
    ]),
    h('div',{ref:scroll,class:'ce-settings-body'},[
      mode==='图层'&&target&&!ui.locked.has(target.id)?s.businessTiles?.controls(target):null,
      target&&mode==='组件'&&target.source?h('small',{class:'ce-source-hint'},'数据来源 · '+(s.p.sources.find(v=>v.id===target.source)?.name||target.source)):null,
      h('div',{key:context()+(mode==='组件'?ui.section:'')},content(s,target,appearance,layerLabel))
    ]),
    target?h('footer',{class:['ce-request',{'ce-request-collapsed':!quickOpen.value&&!notice.value&&!ui.notice}]},[
      !quickOpen.value&&!notice.value&&!ui.notice?button('快捷修改指令 ▾',()=>{quickOpen.value=true},{class:'ce-quick-toggle'}):[
        h('div',{class:'ce-quick-bar'},[h('small','快捷修改指令'),button('收起',()=>{quickOpen.value=false},{class:'ce-quick-close'})]),
        notice.value||ui.notice?h('small',{role:failure.value?'alert':'status'},ui.notice||notice.value):null,
        h('form',{onSubmit:e=>{e.preventDefault();submit()}},[
          h('input',{'aria-label':'修改当前'+mode,value:text.value,placeholder:'例如：'+promptFor(target,mode),title:'多项修改用逗号分开，每项写明对象。应用可直接预览，问助手可整理表达。',onInput:e=>{text.value=e.target.value;notice.value='';ui.notice=''},
            onKeydown:e=>{if(e.key==='Enter'&&(e.isComposing||e.keyCode===229))e.preventDefault()}}),
          h('button',{type:'submit',disabled:!text.value.trim()||sending.value,title:'直接应用明确的修改'},multiple(text.value)?'预览':'应用'),
          ui.assistant?button(sending.value?'…':'问助手',ask,{disabled:sending.value||!text.value.trim(),title:'明确修改直接应用，需理解的请求交给智能体'}):null
        ])
      ]
    ]):null
   ])];
 };
}
