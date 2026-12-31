import {effects,columnDimensions} from './style-values.mjs';
import {ColumnLayer,GeoJsonLayer} from '@deck.gl/layers';
import {MapLibreOverlay} from '@deck.gl/maplibre';
import {FlowArcLayer} from './flow-arcs.mjs';

const rgb=hex=>hex.slice(1).match(/../g).map(pair=>parseInt(pair,16));
export function effectOverlay(map,pick,notice){
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let overlay,frame,pitch,animate;
  function resume(){
    cancelAnimationFrame(frame);
    if(animate&&!document.hidden&&!motion.matches)frame=requestAnimationFrame(animate);
  }
  motion.addEventListener('change',resume);
  document.addEventListener('visibilitychange',resume);
  map.once('remove',()=>{
    cancelAnimationFrame(frame);
    motion.removeEventListener('change',resume);
    document.removeEventListener('visibilitychange',resume);
  });
  return (kind,data,colors,color,options=effects)=>{
    animate=null;cancelAnimationFrame(frame);
    if(pitch!=null&&kind!=='column'){map.setPitch(pitch);pitch=null}
    if(!['column','arcs','regions'].includes(kind)||!data?.length){
      overlay?.setProps({layers:[]});return;
    }
    if(!overlay){
      overlay=new MapLibreOverlay({interleaved:false,pickingRadius:5,
        onError:()=>notice('三维图层渲染失败，请检查 WebGL 支持'),
        getTooltip:({object})=>object?.properties?.ids?object.properties.name+' · '+object.properties.devices+' 个对象 · '+object.properties.value:null,
        onClick:({object})=>{
          if(!object)return;
          const ids=object.properties?.ids??[object.id];
          if(ids.length)pick(ids);
        }});
      map.addControl(overlay);
    }
    if(kind==='regions'){
      overlay.setProps({layers:[new GeoJsonLayer({id:'object-regions',data,pickable:true,
        getFillColor:f=>[...rgb(f.properties.tint),175],getLineColor:[255,255,255],lineWidthMinPixels:1.5})]});
      return;
    }
    const common={data,pickable:true,updateTriggers:{getFillColor:color,getSourceColor:color,getTargetColor:colors}};
    if(kind==='column'){
      if(pitch==null){pitch=map.getPitch();map.setPitch(45)}
      const max=data.reduce((m,r)=>Math.max(m,r.value),0)||1;
      const {radius,height}=columnDimensions(map.getCenter().lat,map.getZoom(),max);
      overlay.setProps({layers:[new ColumnLayer({...common,id:'object-columns',radius,
        getPosition:r=>r.source,getElevation:r=>r.value,elevationScale:height*options.scale,
        getFillColor:r=>rgb(color(r.id)),diskResolution:24})]});
      return;
    }
    animate=time=>{
      overlay.setProps({layers:[new FlowArcLayer({...common,id:'object-routes',phase:(time*options.speed%2600)/2600,
        getSourcePosition:r=>r.source,getTargetPosition:r=>r.target,getSourceColor:r=>rgb(color(r.id)),
        getTargetColor:rgb(colors[1]),getWidth:options.width,getHeight:options.height})]});
      resume();
    };
    animate(0);
  };
}
