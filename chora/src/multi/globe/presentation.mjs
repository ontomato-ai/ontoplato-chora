import {defineComponent,h,ref} from 'vue';
import {inputs} from '../contract.mjs';

export function immersive(p,edit){
  const map=p.maps[0];
  return !edit&&!p.freeBoard&&p.maps.length===1&&!!map.globe&&map.presentation!=='dashboard'&&
    (map.presentation==='immersive'||!p.nodes.some(n=>['primary','split'].includes(n.layout)));
}

// Only the drawer presentation changes. Keep the recorded design and its digest intact.
export function trayItem(p,n){
  if(!n.source)return n;
  const source=p.sources.find(s=>s.id===n.source);
  const prefix=source?.name+' · ';
  const name=p.sources.length===1&&n.name?.startsWith(prefix)?n.name.slice(prefix.length):n.name;
  const layer=p.layers.find(l=>l.source===n.source&&l.voyage?.samples);
  const field=n.component==='ChoraTable'?'displayColumns':n.component==='ChoraInfoCard'?'infoFields':null;
  if(!layer||!field||n.config[field]||n.config.related||n.config.viewport)return name===n.name?n:{...n,name};
  const keys=Object.keys(source?.display?.labels??{}).filter(k=>k!==layer.voyage.samples);
  return keys.length?{...n,name,config:{...n.config,[field]:JSON.stringify(keys)}}:n;
}

const labels=['工具','筛选','统计','详情'];
function group(n){
  if(!n.source)return labels[0];
  if(Object.hasOwn(inputs,n.component))return labels[1];
  return labels[['ChoraTable','ChoraInfoCard','DataTable'].includes(n.component)?3:2];
}
const style=`
.mx .mx-work.mx-immersive:not(.mx-edit){display:block;min-height:0}
.mx .mx-work.mx-immersive>.mx-stage{width:100%;min-width:0;display:block}
.mx .mx-work.mx-immersive .mx-stage .mx-mapblock .mx-canvas{height:max(430px,calc(100dvh - 213px));max-height:none;container-type:size}
.mx .mx-immersive .ge-tray{position:absolute;top:12px;left:12px;z-index:5;display:flex;gap:5px;flex-direction:column;max-width:calc(100% - 24px);pointer-events:none}
.mx .mx-immersive .ge-tray>nav{display:flex;flex-direction:column;gap:5px;width:max-content;pointer-events:auto}
.mx .mx-work.mx-immersive .ge-tray>nav>button{font:500 12px/20px system-ui;padding:6px 10px;cursor:pointer;background:#081f30ed;color:white;border:1px solid #93bdcf66;border-radius:7px;box-shadow:0 3px 12px #0516252b}
.mx .mx-work.mx-immersive .ge-tray>nav>button:is(:hover,[aria-expanded=true]){background:#69e6da;color:#082634}
.mx .mx-immersive .ge-drawer{position:absolute;left:55px;top:50px;pointer-events:auto;background:#f8fafcfa;color:#192c39;border-radius:12px;box-shadow:0 8px 30px #06192b40;padding:10px;width:min(355px,calc(100cqw - 95px));max-height:calc(100cqh - 246px);display:grid;grid-template-columns:minmax(0,1fr);gap:10px;overflow:auto;overscroll-behavior:contain}
.mx .mx-immersive .ge-drawer .mx-widget{width:auto;max-width:100%;overflow:auto;min-height:fit-content}
.mx .mx-immersive .ge-drawer .mx-widget header strong{white-space:normal;overflow-wrap:anywhere}
@container(max-width:610px){
.mx .mx-immersive .ge-tray{top:62px}
.mx .mx-immersive .ge-drawer{top:0;max-height:calc(100cqh - 290px)}
}`;
export const GlobeTray=defineComponent({name:'GlobeTray',props:['items'],setup(props,{slots}){
  const selected=ref('');
  function dismiss(event){
    if(event.key!=='Escape'||!selected.value)return;
    event.stopPropagation();
    event.currentTarget.querySelector('button[aria-expanded=true]')?.focus();
    selected.value='';
  }
  return ()=>{
    const available=labels.filter(label=>props.items.some(n=>group(n)===label));
    return h('div',{class:'ge-tray',onKeydown:dismiss},[
      h('style',style),
      h('nav',{'aria-label':'地图辅助面板'},available.map(label=>
        h('button',{key:label,type:'button','aria-expanded':selected.value===label,
          onClick:()=>{selected.value=selected.value===label?'':label}},label))),
      available.includes(selected.value)&&h('section',{class:'ge-drawer',key:selected.value,'aria-label':selected.value},
        props.items.filter(n=>group(n)===selected.value).map(item=>slots.default({item})))
    ]);
  };
}});
