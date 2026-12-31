import {cardTheme} from './multi/standalone-theme.mjs';
import {computed,defineComponent,h,reactive,ref,onMounted,onBeforeUnmount} from 'vue';
import {useMember} from '@ontomato/sdk/panel';
import {OfficialSurface} from './official-surface.mjs';
import {cardOptions,featureCards,selectedKey} from './info-card-data.mjs';

export const infoStyles=`
.ci-map{position:relative;display:flex;flex:1;min-width:0;isolation:isolate;overflow:hidden}
.ci-map>.maplibregl-map{flex:1;min-width:0}
.ci-map .device-pin[aria-pressed=true]{z-index:4;outline:3px solid #fff!important;background:#e65f12!important;box-shadow:0 0 0 6px #e65f12,0 4px 12px #16263d66}
.ci-map .device-pin:hover,.ci-map .device-pin:focus-visible{outline:3px solid #1378da;z-index:4}
.ci-map .device-pin[data-muted=true]{opacity:.56}
.ci-box{--paper:white;--ink:#182c46;--divider:#dfe5eb;--action:#1366b4;box-sizing:border-box;background:var(--paper);color:var(--ink);border-radius:8px;box-shadow:0 5px 24px #10203930,0 0 0 1px #20324b19;font:13px/1.45 system-ui,sans-serif;padding:13px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.ci-box[data-theme=dark]{--paper:#15263b;--ink:#f5f9ff;--divider:#384961;--action:#83cdff;color-scheme:dark}
.ci-box[data-mode=popup],.ci-box[data-mode=panel],.ci-box[data-mode=hover]{position:absolute;z-index:6;max-height:calc(100% - 16px);width:min(306px,calc(100% - 16px))}
.ci-box[data-mode=panel]{right:8px;top:8px;bottom:8px;width:min(334px,calc(100% - 16px))}
.ci-box[data-mode=hover]{pointer-events:none;z-index:7;width:min(240px,calc(100% - 16px));padding:10px 12px}
.ci-box [data-chora-widget] button{color:inherit;background:none;border:0;padding:3px;text-transform:none}
.ci-box [data-chora-widget] button *{color:inherit}
.ci-box [data-chora-widget] button[aria-label]{cursor:pointer}
.ci-box [data-chora-widget] button[aria-label]:hover{background:#8197af30}
.ci-box [data-chora-widget] button[tabindex="-1"]{pointer-events:none}
.ci-box [data-chora-widget] ul{display:block;margin:0;padding:0}
.ci-box [data-chora-widget] li{min-height:24px;margin:0;gap:4px}
.ci-box [data-chora-widget] li>:first-child{flex:none}
.ci-box [data-chora-widget] li>:nth-child(2){min-width:0;overflow-wrap:anywhere;margin-right:auto;opacity:.8}
.ci-box [data-chora-widget] li>:last-child{flex:0 0 auto;text-align:right;font-weight:600;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;min-width:0;max-width:62%}
.ci-box .ci-tools{border-top:1px solid var(--divider);margin-top:9px;padding-top:8px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ci-box .ci-tools button{font:600 12px system-ui;color:var(--action);border:0;padding:4px;background:none;cursor:pointer}
.ci-box .ci-tools button:hover{text-decoration:underline}
.ci-settings{display:flex;flex-wrap:wrap;gap:7px 12px;margin-top:10px;border-top:1px solid var(--divider);padding:10px 0 0}
.ci-settings label{display:flex;align-items:center;gap:4px;font-size:12px}
.ci-settings strong{width:100%}
.ci-settings input{accent-color:var(--action)}
.ci-box .ci-settings select{background:var(--paper);color:var(--ink);border:1px solid var(--divider);font-size:12px}
.ci-box :focus-visible{outline:2px solid var(--action);outline-offset:1px}
${cardTheme}
`;

export function infoPreferences(cfg){
  try{return reactive({...cardOptions(cfg),followTheme:cfg.infoTheme===undefined,hidden:new Set(),settings:false})}
  catch(error){return {error:error.message}}
}
function settings(card,prefs,standalone){
  const visible=card.items.filter(row=>!prefs.hidden.has(row.key));
  const checkbox=(label,checked,change,disabled=false)=>h('label',[
    h('input',{type:'checkbox',checked,disabled,onChange:e=>change(e.target.checked)}),label]);
  return h('div',{class:'ci-settings'},[
    h('label',['主题',h('select',{'aria-label':'信息卡主题',value:prefs.theme,onChange:e=>{prefs.followTheme=false;prefs.theme=e.target.value}},
      [h('option',{value:'light'},'浅色'),h('option',{value:'dark'},'深色')])]),
    standalone?null:checkbox('悬停提示',prefs.hover,on=>prefs.hover=on),h('strong','展示属性'),
    ...card.items.map(({key,category})=>checkbox(category,!prefs.hidden.has(key),
      on=>on?prefs.hidden.delete(key):prefs.hidden.add(key),visible.length===1&&visible[0].key===key))
  ]);
}
export const InfoView=defineComponent({props:['card','prefs','mode','close','isolate','only','position','isolateLabel','openObject','openLabel','quickActions'],setup(props){
  const box=ref();
  let observer;
  onMounted(()=>{
    if(!props.prefs.followTheme||!box.value.closest('.chora-home'))return;
    const root=document.documentElement;
    const sync=()=>{
      if(props.prefs.followTheme)props.prefs.theme=root.classList.contains('dark')?'dark':'light';
    };
    sync();
    observer=new MutationObserver(sync);
    observer.observe(root,{attributes:true,attributeFilter:['class']});
  });
  onBeforeUnmount(()=>observer?.disconnect());
  return ()=>{
    const {card,prefs,mode,close,isolate,only}=props;
    const hover=mode==='hover',standalone=mode==='standalone';
    const items=card.items.filter(i=>!prefs.hidden.has(i.key)).map(i=>({...i,color:prefs.theme==='dark'?'#80caef':'#1D6996'}));
    const options=hover?{title:card.title,items:items.slice(0,5)}:{
      title:card.title,items,panel:mode==='panel',onClose:close,
      onSwitch:standalone?undefined:()=>{prefs.mode=mode==='popup'?'panel':'popup'},
      onSettings:()=>prefs.settings=!prefs.settings
    };
    return h('div',{ref:box,class:'ci-box','data-mode':mode,'data-theme':prefs.theme,'data-follow-theme':prefs.followTheme,'data-object':card.id,
      style:props.position,role:hover?'tooltip':'region','aria-label':card.title+' · 信息卡',
      onKeydown:e=>{if(e.key==='Escape'&&close){e.stopPropagation();close()}}},[
      h(OfficialSurface,{type:hover?'TooltipData':'FeatureInfo',options}),
      !hover&&props.quickActions?h('div',{class:'ci-tools'},props.quickActions):null,
      !hover&&props.openObject?h('div',{class:'ci-tools'},[
        h('button',{type:'button',onClick:props.openObject},props.openLabel??'打开对象详情与业务操作')
      ]):null,
      !hover&&prefs.settings?settings(card,prefs,standalone):null,
      !hover&&isolate?h('div',{class:'ci-tools'},[
        h('button',{type:'button',onClick:isolate},only?'显示周边点位':props.isolateLabel),
        h('button',{type:'button',onClick:close},'取消选择')
      ]):null
    ]);
  };
}});

// A separate metric member also works when the source is a table or a category chart.
export const ChoraInfoCard=defineComponent({name:'ChoraInfoCard',setup(){
  const member=useMember(),metric=member.data.use('metric'),cfg=member.projection.config;
  const prefs=infoPreferences(cfg);
  const state=computed(()=>{
    if(prefs.error)return {message:prefs.error};
    const current=metric.value;
    if(current.status!=='ready')return {message:current.status==='loading'?'正在读取属性…':current.status==='empty'?'没有可展示的记录':'无法读取信息卡，请检查数据权限'};
    try{
      const cards=featureCards(current.value,cfg),inputs=member.inputs.value;
      const key=inputs.selectedDevice??selectedKey(inputs.selectedCategories);
      if(key==null&&cards.size!==1)return {message:'请选择一个对象查看属性'};
      const card=key==null?cards.values().next().value:cards.get(String(key));
      return card?{card}:{message:'当前结果中没有该对象'};
    }catch{return {message:'请检查对象标识、展示属性与选择输入'};}
  });
  return ()=>h('div',[h('style',infoStyles),state.value.card?h(InfoView,{card:state.value.card,prefs,mode:'standalone'}):
    h('p',{role:'status'},state.value.message),metric.value.value?.truncation?h('p','仅展示已返回的记录'):null]);
}});
