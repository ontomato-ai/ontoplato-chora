import {trafficCharts} from './traffic-charts.mjs';
import {summarize,hours} from './traffic-sample.mjs';
import {barFilter} from './bar-filter.mjs';
import {language,t,mapLocale} from './locale.mjs';
import {tr,localizeSample} from './sample-locale.mjs';
localizeSample();
import * as maplibregl from 'maplibre-gl';
import {MapLibreOverlay} from '@deck.gl/maplibre';
import {ScatterplotLayer,ArcLayer,TextLayer} from '@deck.gl/layers';
import {JSONConverter} from '@deck.gl/json';
import {initial,defaults,validated} from './data.mjs';
import {bindAssistant} from './assistant.mjs';
import {baseStyle} from './base.mjs';
import {createMap,recolor} from './basemap.mjs';
const el=id=>document.getElementById(id);
let spec=structuredClone(defaults);
const say=text=>{el('notice').textContent=tr(text)};
const converter=new JSONConverter({configuration:{classes:{ArcLayer,ScatterplotLayer}}});
const camera={center:[initial.longitude,initial.latitude],...initial};
const map=createMap(maplibregl,{container:'map',locale:mapLocale,style:baseStyle(),...camera},()=>map.jumpTo(camera));
const paint=()=>recolor(map,el('theme').selectedIndex===1);
map.on('basemapchange',paint);
map.addControl(new maplibregl.NavigationControl());
const popup=new maplibregl.Popup({closeButton:false});
const overlay=new MapLibreOverlay({interleaved:false,onClick:info=>{
  if(info.object) popup.setLngLat(info.coordinate).setText(info.object.name+t(' · 样例流量 ',' · Sample volume ')+info.object.value).addTo(map);
}});
map.addControl(overlay);
const filters={category:null,binKey:null,from:0,to:hours.length-1};
function updateFilters(){popup.remove();render(spec)}
const drawTraffic=trafficCharts(filters,updateFilters);
const histogram=barFilter(el('volume-chart'),t('站点流量分布','Station volume distribution'),t('点击区间筛选站点和流向线。','Select a range to filter stations and arcs.'),key=>{filters.binKey=key;updateFilters()});
function render(next){
  validated(next);
  const [a,b]=next.layers;
  const result=summarize(filters),{points,arcs}=result;
  drawTraffic(result);
  histogram.setData(result.histogram,filters.binKey);
  el('count').textContent=points.length;el('lines').textContent=arcs.length;
  const {layers}=converter.convert({layers:[
    {...a,data:arcs,pickable:true,getSourcePosition:'@@=source',getTargetPosition:'@@=target'},
    {...b,data:points,pickable:true,getPosition:'@@=position',getRadius:'@@=value',radiusMinPixels:4,stroked:true,getLineColor:[255,245,211],lineWidthMinPixels:1}
  ]});
  overlay.setProps({layers:[...layers,new TextLayer({id:'names',visible:b.visible,data:points,getPosition:s=>s.position,getText:s=>s.name,getSize:13,getPixelOffset:[0,17],fontFamily:'sans-serif',characterSet:'auto',getColor:el('theme').selectedIndex?[26,44,49]:[236,244,235]})]});
  spec=structuredClone(next);
  el('flows').checked=a.visible;el('stations').checked=b.visible;
  el('json').value=JSON.stringify(next,null,2);
  localStorage.setItem('chora.deck',JSON.stringify(next));
}

for(const [i,id] of ['flows','stations'].entries()) el(id).onchange=()=>{const next=structuredClone(spec);next.layers[i].visible=el(id).checked;render(next)};
el('config').onsubmit=e=>{e.preventDefault();try{render(JSON.parse(el('json').value));say('配置已应用')}catch(error){say(tr('配置未应用 · ')+tr(error.message))}};
el('theme').onchange=()=>{paint();render(spec)};
el('reset').onclick=()=>{Object.assign(filters,{category:null,binKey:null,from:0,to:hours.length-1});el('theme').selectedIndex=0;el('theme').onchange();map.jumpTo({center:[initial.longitude,initial.latitude],...initial});popup.remove();render(defaults);say('已恢复初始视图')};
map.once('load',()=>say(t('地图已就绪','Map ready')));
try { render(JSON.parse(localStorage.getItem('chora.deck')??localStorage.getItem('carto-lab.deck')) || defaults); } catch { render(defaults); }
addEventListener('storage',event=>{if(event.key==='chora.deck' && event.newValue){try{render(JSON.parse(event.newValue));say('外部配置已应用')}catch(error){say(error.message)}}});
function tab(edit){
  document.querySelector('main').hidden=edit;el('editor').hidden=!edit;
  el('edit').setAttribute('aria-pressed',edit);el('overview').setAttribute('aria-pressed',!edit);
  if(edit && !el('editor').children.length){const frame=document.createElement('iframe');frame.title=t('Kepler.gl 编辑器','Kepler.gl editor');frame.src='./editor.html?lang='+language;el('editor').append(frame)}
  if(!edit) map.resize();
}
if(el('edit')){el('edit').onclick=()=>tab(true);el('overview').onclick=()=>tab(false)}
addEventListener('pagehide',()=>{popup.remove();map.remove()},{once:true});

bindAssistant(action=>{
  if(action.endsWith('_base')){
    el('theme').selectedIndex=action==='light_base'?1:0;
    el('theme').onchange();return;
  }
  const next=structuredClone(spec);
  next.layers[action.endsWith('_flows')?0:1].visible=action.startsWith('show');
  render(next);
});
