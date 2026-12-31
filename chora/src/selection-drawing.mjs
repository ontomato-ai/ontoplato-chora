import {closeSelection} from './selection-ring.mjs';
import {mountOfficial,selectionModes} from '../package/dist/chora-react.mjs';
import {t} from './locale.mjs';

// Store geographic corners so the rectangle stays attached to the map after zooming.
export function selectionDrawing(map,{box,polygon,finish,undo,clear,status},changed,{showLegend=true,onDrawing,snap,hint,pointName,layerName}={}){
  const canvas=map.getCanvasContainer();
  const overlay=document.createElement('div');
  overlay.className='rectangle-input';overlay.hidden=true;overlay.tabIndex=0;
  overlay.setAttribute('aria-label',t('拖动圈选，Esc 取消','Drag to select, Escape to cancel'));
  canvas.append(overlay);
  const outline=document.createElement('div');
  outline.className='rectangle-preview';overlay.append(outline);
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.classList.add('polygon-preview');overlay.append(svg);
  let start=null,corners=null,kind=null,mode=null,vertices=[];
  let preferred='box',collapsed=true;
  const widgetHost=type=>{
    const host=document.createElement('div');
    host.dataset.choraWidget=type;
    host.className='maplibregl-ctrl';
    const widget=mountOfficial(host,type);
    map.addControl({onAdd:()=>host,onRemove:()=>{widget.unmount();host.remove()}},'top-left');
    return widget;
  };
  const legend=showLegend?widgetHost('LegendWidgetUI'):null,selector=widgetHost('FeatureSelectionWidgetUI');
  let pointLegend=[{label:pointName??t('点位','Point'),color:'#126e67'}];
  function renderTools(){
    onDrawing?.({mode,count:vertices.length});
    const name=layerName??t('点图层','Point layer'), boundary=t('圈选边界','Selection boundary');
    const symbols=corners?[...pointLegend,{label:boundary,color:"#086c65"}]:pointLegend;
    legend?.render({title:t('地图图例','Map legend'),collapsed,onChangeCollapsed:value=>{collapsed=value;renderTools()},
      layers:[{id:'points',title:name,switchable:false,collapsible:false,showOpacityControl:false,
        legend:{type:'category',labels:symbols.map(s=>s.label),colors:symbols.map(s=>s.color)}}]});
    selector.render({selectionModes,selectedMode:preferred==='box'?'DrawRectangleMode':'DrawPolygonMode',enabled:!!mode,
      onSelectMode:id=>{const next=id==='DrawRectangleMode'?'box':'polygon';if(mode!==next)begin(next,next==='box'?box:polygon)},
      onEnabledChange:enabled=>{if(enabled&&!mode)begin(preferred,preferred==='box'?box:polygon);else if(!enabled&&mode)stop()},
      geometry:corners?{type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[corners]}}:undefined,
      chipLabel:kind==='rectangle'?t('矩形','Rectangle'):t('多边形','Polygon'),
      onSelectGeometry:()=>clear.click(),onDeleteGeometry:()=>clear.click()});
  }
  renderTools();
  function preview(){
    svg.replaceChildren();if(mode!=='polygon')return;
    const pts=vertices.map(p=>map.project(p));
    const line=document.createElementNS(ns,'polygon');line.setAttribute('points',pts.map(p=>p.x+','+p.y).join(' '));svg.append(line);
    for(const p of pts){const dot=document.createElementNS(ns,'circle');dot.setAttribute('cx',p.x);dot.setAttribute('cy',p.y);dot.setAttribute('r',4);svg.append(dot)}
    finish.disabled=vertices.length<3;undo.disabled=!vertices.length;
  }
  map.on('move',preview);
  function message(extra=''){
    onDrawing?.({mode,count:vertices.length,extra});
    status.textContent=(hint??t('点击地图添加顶点。','Click to add vertices.'))+' '+vertices.length+t(' 个顶点。',' vertices. ')+extra;
  }
  const point=e=>{const r=overlay.getBoundingClientRect();return [Math.max(0,Math.min(r.width,e.clientX-r.left)),Math.max(0,Math.min(r.height,e.clientY-r.top))]};
  function stop(){
    start=null;vertices=[];mode=null;overlay.hidden=true;outline.hidden=true;
    finish.hidden=undo.hidden=status.hidden=true;
    for(const button of [box,polygon])button.setAttribute('aria-pressed','false');
    preview();renderTools();
  }
  function begin(kind,button){
    const was=mode;stop();if(was===kind)return;
    preferred=mode=kind;renderTools();overlay.hidden=false;button.setAttribute('aria-pressed','true');overlay.focus();
    if(kind==='polygon'){finish.hidden=undo.hidden=status.hidden=false;message();preview()}
  }
  function commit(ring){
    const trigger=mode==='box'?box:polygon;
    kind=mode==='box'?'rectangle':'polygon';stop();corners=ring;update();renderTools();clear.disabled=false;changed(corners);trigger.focus();
  }
  finish.onclick=()=>{
    let ring;try{ring=closeSelection(vertices)}
    catch{message(t('边界无效，请撤销重复、折返或相交的顶点。','Invalid boundary. Undo repeated, overlapping or crossing vertices.'));return}
    commit(ring);
  };
  undo.onclick=()=>{vertices.pop();message();preview();overlay.focus()};
  function update(){
    if(!map.isStyleLoaded()&&!map.getSource('chora-boundary'))return;
    const data={type:'FeatureCollection',features:corners?[{type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[corners]}}]:[]};
    const source=map.getSource('chora-boundary');
    if(source){source.setData(data);return}
    map.addSource('chora-boundary',{type:'geojson',data});
    map.addLayer({id:'chora-boundary',type:'line',source:'chora-boundary',paint:{'line-color':'#086c65','line-width':3}});
  }
  box.onclick=()=>begin('box',box);polygon.onclick=()=>begin('polygon',polygon);
  function keys(e){
    if(e.key==='Escape'&&mode){const trigger=mode==='box'?box:polygon;stop();trigger.focus()}
    else if(e.key==='Enter'&&e.target===overlay&&mode==='polygon'&&!finish.disabled)finish.click();
  }
  for(const element of [overlay,finish,undo])element.addEventListener('keydown',keys);
  overlay.onpointerdown=e=>{if(!e.isPrimary||e.button!==0)return;e.stopPropagation();start=point(e);overlay.setPointerCapture(e.pointerId)};
  overlay.onpointermove=e=>{
    if(mode!=='box'||!start||!e.isPrimary)return;
    const [x,y]=point(e);outline.hidden=false;
    Object.assign(outline.style,{left:Math.min(start[0],x)+'px',top:Math.min(start[1],y)+'px',width:Math.abs(x-start[0])+'px',height:Math.abs(y-start[1])+'px'});
  };
  overlay.onpointercancel=stop;
  overlay.onpointerup=e=>{
    if(!start||!e.isPrimary)return;
    const [x,y]=point(e),[a,b]=start;start=null;
    if(mode==='polygon'){
      const vertex=e.shiftKey&&snap?.(e);
      vertices.push(vertex?.coordinates||map.unproject([x,y]).toArray());
      message(vertex?.label??'');preview();return;
    }
    if(Math.abs(x-a)<2||Math.abs(y-b)<2){stop();box.focus();return}
    commit([[a,b],[x,b],[x,y],[a,y],[a,b]].map(p=>map.unproject(p).toArray()));
  };
  // Keep the map's drag, box zoom and rotation handlers out of the drawing gesture.
  for(const event of ['mousedown','touchstart','dblclick','click','wheel'])overlay.addEventListener(event,e=>e.stopPropagation());
  clear.onclick=()=>{stop();corners=null;kind=null;update();renderTools();clear.disabled=true;changed(null)};
  map.on('load',update);
  return {
    setPointLegend(symbols){pointLegend=symbols;renderTools()},
    current(){
      if(mode)throw Error(t('请先完成圈选或按 Esc 取消。','Finish or cancel the drawing first.'));
      return corners?{kind,ring:corners}:null;
    },
    restore(selection){
      stop();kind=selection?.kind??null;corners=selection?.ring??null;
      update();
      // A restored camera can still be loading the base style. Never redraw a superseded ring.
      if(corners)map.once('idle',()=>{if(corners===selection.ring)update()});
      renderTools();clear.disabled=!corners;changed(corners);
    }
  };
}
