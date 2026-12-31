import {immersive,GlobeTray,trayItem} from './globe/presentation.mjs';
import {MotionBar} from './motion-ui.mjs';
import {watchDocks,stopDockWatch} from './dock-space.mjs';
import {FreeBoard} from './free-board.mjs';
import {cardAttributes} from './card-style.mjs';
import {itemLabel} from '../business-labels.mjs';
import {h} from 'vue';
import * as controls from './editor.mjs';
import * as panels from './panels.mjs';
import {corners,emphasis,editorOnly,needsMapTools} from './contract.mjs';
import {Widget,widgetType} from './widgets.mjs';
import {DetailTabs} from './detail-tabs.mjs';
import {MapCanvas} from './map.mjs';

function readState(s,n){
  const sources=[n.source,n.config.related?.source].filter(Boolean);
  const note=!s.p.spatialProject&&n.layout!=='wide'?null:sources.some(id=>s.errors[id])?'数据不可用':
    sources.some(id=>!s.rows[id])?'正在读取…':null;
  const count=note?undefined:s.views.value[n.id].rows.length;
  return {note,count};
}
function nodeView(s,n){
  const kind=widgetType(n);
  const studio=s.edit.value&&s.adapters.studio;
  const ui=!s.p.freeBoard&&studio;
  const resizing=studio&&studio.resize?.id===n.id&&studio.resize.size;
  const card=cardAttributes(resizing?{...n.cardStyle,...resizing}:n.cardStyle);
  const draft=studio?.trial?.node;
  const source=s.p.sources.find(a=>a.id===n.source);
  const name=(draft?.id===n.id&&draft.name)||(studio?.titlePreview?.id===n.id&&studio.titlePreview.name)||itemLabel(source,n);
  const labels=source?.display?.labels??{};
  const comparison=s.adapters?.tileStore&&kind.startsWith('ChoraComparative');
  const operation={AVG:'平均',MIN:'最低',MAX:'最高',SUM:'合计',COUNT:'计数'}[n.config?.operation]??'';
  const caption=comparison?(kind==='ChoraComparativeFormula'?operation+(labels[n.config.measure]||n.config.measure)+' · 按'+(labels[n.config.dimension]||n.config.dimension):
    (labels[n.config.dimension]||n.config.dimension)+' × '+(labels[n.config.series]||n.config.series)+(kind==='ChoraComparativePie'?' · 占比':' · 分类对比')):name;
  const field=studio?.fieldPreview;
  const content=draft?.id===n.id?draft:field?.id===n.id?{...n,config:{...n.config,...field.patch}}:studio?.binPreview?.id===n.id?{...n,config:{...n.config,bins:studio.binPreview.bins}}:n;
  const {note,count}=readState(s,n);
  return h('article',{key:n.id,...card,...ui?ui.attributes(s,n):{},class:['mx-widget',{'mx-wide':n.layout==='wide'||!n.panel&&!n.layout&&(['ChoraTable','ChoraTimeSeries'].includes(kind))}],
    'data-field-drop':studio?.dropId===n.id?(studio.dropError?'invalid':'ready'):null,'data-widget':n.id,'data-widget-type':kind,'data-count':count},[
    h('header',[ui?ui.handle(s,n,name):h('strong',caption),note||kind==='ChoraFormula'||n.config.viewport||n.config.history?null:h('small',count+' 条')]),
    ui?.directTools&&ui.selected===n.id&&ui.mode==='组件'?ui.directTools(s,n,name,()=>{ui.section='数据'},()=>ui.selected=''):null,
    n.config.displayLimit?h('small','按数值降序 · 前 '+n.config.displayLimit+' 名'):null,
    note?h('p',{class:'mx-read-note'},note):h(Widget,{node:content,key:n.id+n.component+JSON.stringify(content.config)+n.source+s.epoch.value}),
    ui&&ui.selected===n.id&&ui.mode==='组件'?ui.grip(ui,n):null]);
}
export function dashboard(s,inspector){
  const {p}=s,edit=s.edit.value;
  const focus=emphasis(p);
  const board=!p.freeBoard&&s.adapters?.board?.(s,n=>nodeView(s,n));
  const list=[...(p.controls??[]).filter(c=>(!s.adapters?.workspace||s.adapters.personalTools&&s.adapters.readOnly||!editorOnly(c.component))&&(!edit||c.component!=='ChoraLayerManager')&&
    (!(p.spatialProject||s.presentation||s.previewing)||s.adapters?.personalTools&&s.adapters.readOnly||edit||!['ChoraLinkEditor','ChoraLayerStyleEditor','ChoraInteractionEditor'].includes(c.component))),
    ...p.nodes.filter(n=>!p.freeBoard&&!board?.taken.has(n.id))];
  function view(n){
    if(n.source)return nodeView(s,n);
    const attrs={key:n.id,class:'mx-control','data-control-id':n.id};
    const content=h(controls[n.component],{spec:n});
    if(s.adapters?.foldEditors&&editorOnly(n.component)&&n.name)
      return h('details',attrs,[h('summary',n.name),content]);
    return h('div',attrs,[n.name&&n.component!=='ChoraLayerManager'?h('strong',n.name):null,content]);
  }
  function panel(a){
    const children=list.filter(n=>n.panel===a.id);
    if(!children.length)return null;
    if(!edit&&a.component==='ChoraDockPanel'&&a.side==='bottom'&&a.columns===1&&
       children.every(n=>n.source&&n.layout==='wide'&&widgetType(n)==='ChoraTable')){
      const dates=p.nodes.filter(n=>['ChoraDateControl','ChoraDateRangeControl'].includes(widgetType(n)));
      const preferred=children.find(n=>dates.some(d=>d.source===n.source));
      const items=children.map(n=>({id:n.id,name:itemLabel(s.p.sources.find(a=>a.id===n.source),n),count:readState(s,n).count,node:n}));
      return h(DetailTabs,{key:a.id,panel:a,items,preferred:preferred?.id},{default:t=>view(t.node)});
    }
    return h(panels[a.component],{key:a.id,spec:a},{default:()=>children.map(view)});
  }
  const full=immersive(p,edit)&&!board;
  function region(side){
    if(full)return null;
    const focused=focus?.side===side;
    const boxes=(p.panels??[]).filter(a=>a.component!=='ChoraFloatingPanel'&&(a.side||'bottom')===side&&
      list.some(n=>n.panel===a.id)).map(panel);
    const items=list.filter(n=>!n.panel&&(n.side||'bottom')===side);
    if(!items.length&&!boxes.length)return null;
    const main=focused&&!focus.panel?items.find(n=>n.id===focus.id):null;
    const rest=items.filter(n=>n!==main);
    if(focused&&focus.panel)boxes.sort((a,b)=>Number(b.key===focus.panel)-Number(a.key===focus.panel));
    return h('div',{class:['mx-region','mx-'+side,focused?'mx-emphasis':null],key:side},[
      main?view(main):null,...boxes,
      rest.length?h('div',{class:side==='bottom'?'mx-widgets':'mx-stack'},rest.map(view)):null]);
  }
  function overlay(m){
    if(full)return h(GlobeTray,{items:list},{default:({item})=>view(trayItem(p,item))});
    return corners.map(corner=>{
      const matches=(p.panels??[]).filter(a=>a.component==='ChoraFloatingPanel'&&a.map===m.id&&a.corner===corner);
      return matches.length?h('div',{class:['mx-corner','mx-'+corner],key:corner},matches.map(panel)):null;
    });
  }
  const canvas=m=>h(MapCanvas,{key:m.id,spec:m,overlay:()=>overlay(m),
    toolbar:needsMapTools(p,m.id,s.adapters?.workspace)?()=>h('div',{class:'mx-default-tools',role:'group','aria-label':(m.name||m.id)+'地图工具'},
       [h(controls.ChoraMapControls,{spec:{map:m.id}})]):null});
  const editing=edit&&s.adapters.studio&&inspector;
  const above=[region('top'),...board?[board.summary]:[]];
  const topPanel=editing&&(board?.summary||p.nodes.length>4)&&above.some(Boolean);
  const overview=topPanel?h('details',{class:'mc-overview',open:s.adapters.layoutPreview?.open??p.nodes.some(n=>!n.panel&&n.side==='top')},[h('summary','顶部指标和筛选'),...above]):above;
  return [
    edit&&s.adapters.studio?.popup?s.adapters.studio.targets(s):null,
    ...editing?[]:above,
    ...edit?[]:p.layers.filter(l=>l.observed&&l.visible!==false).map(layer=>h(MotionBar,{state:s,layer,key:layer.id})),
    h('div',{key:'work',onVnodeMounted:v=>watchDocks(v,p.nodes),onVnodeUpdated:v=>watchDocks(v,p.nodes),onVnodeBeforeUnmount:stopDockWatch,
      'data-dragging-field':editing&&s.adapters.studio.dragField?'yes':null,'data-dock':editing?s.adapters.studio.dock:null,...editing?s.adapters.studio.dockEvents?.(s):{},'data-layout':focus?.mode??(p.maps.length>1?'compare':'map'),class:['mx-work',{'mx-immersive':full,'mx-edit':edit,'mx-configured':!!p.controls||!!p.panels||p.nodes.some(n=>n.side)}]},[
      editing&&s.adapters.studio.dock?s.adapters.studio.dockPanel?.(s):null,
      editing?h('div',{class:'mc-above'},overview):null,
      (edit?!inspector:!p.controls&&!p.layers.some(l=>l.observed))?h(controls.ChoraLayerManager,{key:'manager'}):null,
      region('left'),
      h('div',{class:'mx-stage',key:'stage'},[
        ...p.freeBoard?[h(FreeBoard,{state:s},{default:({item})=>item.component?nodeView(s,item):canvas(item)})]:p.maps.map(canvas),
        p.controls?null:h(controls.ChoraMapLegend)]),
      region('right'),editing?h('div',{class:'mc-below'},[region('bottom')]):null,edit?(inspector?inspector({state:s}):h(controls.Editor,{key:'editor'})):null]),
    editing?null:region('bottom')];
}
