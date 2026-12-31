import {objectPanel} from './object-panel.mjs';
import {styleColors} from '../src/style-values.mjs';
import {defineComponent,h,ref,onBeforeUnmount,watch} from 'vue';
import {button,ChoraLayerManager,Editor} from '../src/multi/editor.mjs';
import {byId,kinds} from '../src/multi/model.mjs';
import {itemLabel} from '../src/business-labels.mjs';
import {layerColor} from '../src/multi/revise.mjs';

const palette=['蓝色','绿色','橙色','红色','紫色','灰色'];
export function layerLabel(plan,layer){
  const map=byId(plan.maps,layer.map);
  const name=itemLabel(byId(plan.sources,layer.source),layer);
  const prefix=map&&(map.name||map.id)+' · ';
  return plan.maps.length>1&&map&&!name.startsWith(prefix)?prefix+name:name;
}
function colors(layer,ui){
  if(ui&&(layer.type==='Heatmap'||layer.category||layer.palette)){
    const names={Sunset:'落日',Prism:'多彩',TealRose:'青红',Bold:'鲜明',Safe:'柔和'};
    const current=layer.palette||(layer.type==='Heatmap'?'Sunset':'Prism');
    return h('fieldset',{class:'ce-schemes'},[
      h('legend',layer.category?'按类别配色':'按数值配色'),
      ...Object.entries(names).map(([key,title])=>button([
        h('span',{style:{background:'linear-gradient(90deg,'+styleColors(key,6).join(',')+')'}}),title],
        ()=>layer.palette=key,{'aria-pressed':key===current})),
      !Object.hasOwn(names,current)?h('small','正在使用自定义配色，选择后将替换。'):null
    ]);
  }
  if(layer.type==='Heatmap'||layer.category||layer.palette)
    return h('small','此图层使用色板，可在高级设置中调整。');
  const current=layer.color??layerColor('蓝色');
  return h('fieldset',{class:'ce-colors'},[
    h('legend',layer.type==='Arc'?'起点颜色':'颜色'),
    ...palette.map(name=>button('',()=>layer.color=layerColor(name),{
      'aria-label':name,title:name,'aria-pressed':current.toLowerCase()===layerColor(name),
      style:{'--swatch':layerColor(name)}})),
    h('input',{type:'color','aria-label':'自定义颜色',title:'自定义颜色',value:current,
      onInput:e=>{if(ui)ui.preview={id:layer.id,key:'color',value:e.target.value}},
      onBlur:()=>{if(ui?.preview?.key==='color')ui.preview=null},
      onChange:e=>{layer.color=e.target.value;if(ui)ui.preview=null}})
  ]);
}

// Match the existing editor ranges and drawLayer defaults. Commit once per gesture for undo.
function slider(ui,layer,label,key,initial,min,max,step,format=String){
  const value=layer[key]??initial;
  return h('label',{class:'ce-range'},[h('span',label),
    h('input',{type:'range',min:Math.min(min,value),max:Math.max(max,value),step,value,'aria-label':label,
      onInput:e=>{
        e.target.nextElementSibling.textContent=format(e.target.valueAsNumber);
        if(ui)ui.preview={id:layer.id,key,value:e.target.valueAsNumber};
      },
      onChange:e=>{layer[key]=e.target.valueAsNumber;if(ui)ui.preview=null}}),
    h('output',format(value))]);
}
function appearance(layer,ui){
  const type=layer.type;
  return h('div',{key:layer.id,class:'ce-style'},[
    h('h4',[kinds[type]+'样式',layer.visible===false?h('small','当前图层已隐藏'):null]),
    h('label',{class:'mx-field'},[h('span','图层名称'),h('input',{value:layer.name,'aria-label':'图层名称',
      onChange:e=>layer.name=e.target.value})]),
    layer.type==='RasterTile'?null:colors(layer,ui),
    slider(ui,layer,'不透明度','opacity',0.85,0,1,0.05,v=>Math.round(v*100)+'%'),
    ['Point','Cluster'].includes(type)?slider(ui,layer,'尺寸','size',7,1,100,1):null,
    ['Polygon','Line','Arc','Choropleth','H3','Quadbin'].includes(type)?
      slider(ui,layer,'线宽','width',type==='Arc'?3:1,0,30,0.5):null,
    ui&&type==='Heatmap'?slider(ui,layer,'热区半径','radius',40,1,150,1):null,
    ui&&type==='Column'&&!layer.autoScale?[
      slider(ui,layer,'柱子半径','radius',35,1,150,1),
      slider(ui,layer,'高度倍数','height',12,1,100,1)]:null,
    type==='Arc'?slider(ui,layer,'动画速度','speed',1,0,5,0.25):null
  ]);
}

export const Inspector=defineComponent({props:['state'],setup({state:s}){
  const advanced=ref(false);
  const ui=s.adapters.studio;
  if(ui){
    watch(()=>[...s.filters.values()],()=>{if(ui.samples){ui.samples=null;ui.notice='筛选已变化，请重新试算。'}});
    watch(()=>[ui.mode,ui.selected,s.active.value],()=>{
      ui.preview=null;

    });
    onBeforeUnmount(()=>{ui.rule=null;ui.popup=null;ui.preview=null;ui.geometryPreview=null;ui.binPreview=null;ui.titlePreview=null;ui.drag='';ui.pending=null;ui.resize=null;ui.renaming='';ui.mode='图层';ui.selected=''});
    return objectPanel(s,ui,appearance,layerLabel);
  }
  return ()=>{
    const active=byId(s.p.layers,s.active.value)??s.p.layers.at(-1);
    return h('aside',{class:'ce-inspector mx-side','aria-label':'编辑面板'},[
      h('nav',{'aria-label':'编辑方式'},['常用','高级设置'].map((label,i)=>
        button(label,()=>advanced.value=!!i,{'aria-pressed':advanced.value===!!i}))),
      h(ChoraLayerManager,{simple:!advanced.value,layerLabel:layer=>layerLabel(s.p,layer)}),
      advanced.value?h(Editor):active?appearance(active):null
    ]);
  };
}});
