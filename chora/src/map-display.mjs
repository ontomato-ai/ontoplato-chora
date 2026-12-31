import {gridGeoJSON} from './quadbin-grid.mjs';
import {styleColors,objectColors,effects as defaults} from './style-values.mjs';

import {effectData,areaCells} from './effect-data.mjs';
import {effectOverlay} from './effect-overlay.mjs';
import {labelPaint} from './base.mjs';

// OpenMapTiles schema. Colors sampled from CARTO's GL styles at zoom 11.
export const paints={
  voyager:['#fbf8f3','rgba(197,225,178,0.35)','#b0d0d6','#e4dcd0','#ffffff'],
  positron:['#fafaf8','rgba(234,241,233,0.5)','#d4dadc','#dfdfdf','#fdfdfd'],
  dark:['#0e0e0e','#0e0e0e','#2C353C','transparent','rgba(65,71,88,1)']
};
export function mapDisplay(map,{source=()=>({}),pick=()=>{},notice=()=>{}}={}){
  const layers=['land','park','water','building','roads'];
  const fields=['background-color','fill-color','fill-color','fill-color','line-color'];
  const capture=()=>layers.map((id,i)=>map.getLayer(id)&&map.getPaintProperty(id,fields[i]));
  let initial=capture();
  map.on('basemapchange',()=>{initial=capture()});
  map.addSource('style-grid',{type:'geojson',data:gridGeoJSON([])});
  map.addLayer({id:'style-grid',type:'fill',source:'style-grid',layout:{visibility:'none'},paint:{'fill-opacity':0.72,'fill-outline-color':'#ffffff'}},'device-points');
  map.addLayer({id:'style-heat',type:'heatmap',source:'devices',layout:{visibility:'none'},paint:{'heatmap-radius':32}},'device-points');
  map.addLayer({id:'style-depth',type:'fill-extrusion',source:'style-grid',layout:{visibility:'none'},
    paint:{'fill-extrusion-opacity':0.82}},'device-points');
  let flatPitch,lastView;
  const overlay=effectOverlay(map,pick,notice);
  let refreshGrid,kind,cells=[],current=[];
  map.on('click',event=>{
    if(['arcs','column','regions'].includes(kind))return;
    if(kind==='points'||kind==='heat'){
      const nearest=current.map(f=>({id:String(f.properties.device),distance:map.project(f.geometry.coordinates).dist(event.point)}))
        .sort((a,b)=>a.distance-b.distance)[0];
      if(nearest?.distance<=(kind==='heat'?32:10))pick([nearest.id]);
      return;
    }
    const hit=map.queryRenderedFeatures(event.point,{layers:['style-grid','style-depth']})[0];
    const ids=cells[hit?.properties.index]?.ids;
    if(ids?.length)pick(ids);
  });
  map.on('zoomend',()=>refreshGrid?.());
  return (features,{mapKind='points',background='local',palette,camera,effects=defaults}={})=>{
    if(camera&&lastView!==JSON.stringify(camera)){
      lastView=JSON.stringify(camera);
      const {longitude,latitude,...view}=camera;
      map.jumpTo({...view,center:[longitude,latitude]});
    }
    const colors=styleColors(palette??'Bold',5);
    layers.forEach((id,i)=>{
      if(initial[i]!=null&&map.getLayer(id))map.setPaintProperty(id,fields[i],background==='local'?initial[i]:paints[background][i]);
    });
    for(const id of ['place-labels','road-labels']){
      if(!map.getLayer(id))continue;
      for(const [key,value] of Object.entries(labelPaint(background==='dark')))map.setPaintProperty(id,key,value);
    }
    kind=mapKind;current=features;cells=[];refreshGrid=null;notice('');
    const area=['grid','hex','regions'].includes(kind);
    const raised=area&&kind!=='regions'&&effects.depth>0;
    if(!raised&&flatPitch!=null){map.setPitch(flatPitch);flatPitch=null}
    for(const [id,shown] of [['device-points',kind==='points'],['style-grid',area&&!raised&&kind!=='regions'],['style-depth',raised],['style-heat',kind==='heat']]){
      map.setLayoutProperty(id,'visibility',shown?'visible':'none');
    }
    const context=source();
    const byId=objectColors(palette??'Bold',context.all??[],context.cfg?.device,context.cfg?.measure);
    const color=id=>byId.get(id)??colors[0];
    if(kind==='points'){
      const paint=features.map(f=>({...f,properties:{...f.properties,tint:color(String(f.properties.device))}}));
      map.getSource('devices').setData({type:'FeatureCollection',features:paint});
      map.setPaintProperty('device-points','circle-color',palette?['get','tint']:'#126e67');
    }
    if(kind==='heat')map.getSource('devices').setData({type:'FeatureCollection',features});
    if(kind==='heat')map.setPaintProperty('style-heat','heatmap-color',
      ['interpolate',['linear'],['heatmap-density'],0,'rgba(0,0,0,0)',0.2,colors[0],0.6,colors[1],1,colors[2]]);
    let data;
    try{data=effectData(kind,features,context)}
    catch(e){
      overlay(null);map.getSource('style-grid').setData(gridGeoJSON([]));notice(e.message);return;
    }
    if(kind==='regions'){
      const groups=areaCells(kind,features,map.getZoom(),data);
      const values=new Map(context.rows.map(r=>[String(r[context.cfg.device]),r[context.cfg.measure]]));
      const regions=groups.map(({geometry,...properties})=>{
        const {ids,devices}=properties;
        const value=context.cfg.measure?ids.reduce((sum,id)=>sum+values.get(id),0):devices;
        return {type:'Feature',geometry,properties:{...properties,value}};
      });
      const tints=objectColors(palette??'Bold',regions.map((f,i)=>({key:i,value:f.properties.value})),'key','value',true);
      for(const [i,f] of regions.entries())f.properties.tint=f.properties.devices?tints.get(String(i)):'#b9c2c6';
      overlay(kind,regions,colors,color,effects);return;
    }
    overlay(kind,data,colors,color,effects);
    if(kind==='column')refreshGrid=()=>overlay(kind,data,colors,color,effects);
    if(!area)return;
    if(raised&&flatPitch==null){flatPitch=map.getPitch();map.setPitch(45)}
    refreshGrid=()=>{
      cells=areaCells(kind,features,map.getZoom(),data);
      const max=cells.reduce((n,c)=>Math.max(n,c.devices),1);
      const rows=cells.map(({geometry,devices},index)=>{
        const tint=colors[Math.round((devices-1)/(max-1||1)*(colors.length-1))];
        return {geometry,devices,index,tint};
      });
      map.getSource('style-grid').setData(gridGeoJSON(rows));
    };
    refreshGrid();
    map.setPaintProperty('style-grid','fill-color',['get','tint']);
    map.setPaintProperty('style-depth','fill-extrusion-color',['get','tint']);
    map.setPaintProperty('style-depth','fill-extrusion-height',['*',['get','devices'],effects.depth]);
  };
}
