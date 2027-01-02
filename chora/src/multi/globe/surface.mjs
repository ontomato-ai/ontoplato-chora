import {lookahead} from './lookahead.mjs';
import {atlasFor,atlasSource} from '../../region-atlas.mjs';
import {imageryURL} from './satellite.mjs';
import {destination} from './approach.mjs';
import {harbor} from './harbor.mjs';
// Online overlays leave the editor's selected vector basemap in place underneath.
const image='chora-orbit-image',dem='chora-orbit-height';
const world='chora-orbit-world';
const detail='chora-orbit-detail';
const paint={'raster-brightness-max':0.83,'raster-saturation':-0.14,'raster-fade-duration':350};
const raster={type:'raster',tileSize:256,tiles:[imageryURL+'{z}/{y}/{x}'],
  attribution:'<a href="https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer">Imagery © Esri, Maxar, Earthstar Geographics & GIS User Community</a>'};
export function surface(map,notice,motion){
  const future=lookahead(map);
  const port=harbor(map,motion);
  const landing=destination(map,imageryURL,image,paint);
  const regional=destination(map,imageryURL,image,paint,10);
  let touring=false,refine;
  function overview(enabled){
    if(enabled&&!map.getSource(world)){
      const local=atlasFor(map);
      const global=local?atlasSource(local,'i'):raster;
      map.addSource(world,{...global,bounds:[-180,-85.05112878,180,85.05112878],minzoom:0,maxzoom:1});
      map.addLayer({id:world,type:'raster',source:world,maxzoom:local?24:6,paint},image);
    }else if(!enabled&&map.getSource(world)){
      map.removeLayer(world);
      map.removeSource(world);
    }
  }
  function clearLanding(){
    future.stop();
    overview(false);
    clearTimeout(refine);
    regional.update(null);
    landing.update(null);
  }
  let goal;
  function aim(position){
    goal=position;
    if(!position)future.stop();
    if(!map.getSource(image))return;
    if(position)future.start();
    clearTimeout(refine);
    if(atlasFor(map)){touring=!!position;overview(true);return}
    if(position)refine=setTimeout(()=>regional.update(position),1100);
    else regional.update(null);
    landing.update(position);
    if(touring===!!position)return;
    touring=!!position;
    overview(touring);
    highResolution();
  }
  function highResolution(){
    const want=!atlasFor(map)&&!touring&&map.getSource(image)&&map.getZoom()>=15.6;
    if(want&&!map.getSource(detail)){
      map.addSource(detail,{...raster,maxzoom:18});
      map.addLayer({id:detail,type:'raster',source:detail,minzoom:15.6,paint},tint?'water':undefined);
    }else if(!want&&map.getSource(detail)){
      map.removeLayer(detail);
      map.removeSource(detail);
    }
  }
  let timer,tint,warning=false;
  // Reuse the base layer so a provider change never leaves an orphaned source.
  function ocean(){
    if(!map.getSource(image)||!map.getSource('planet')||!map.getLayer('water')||!map.getLayer('building'))return;
    tint={color:map.getPaintProperty('water','fill-color'),opacity:map.getPaintProperty('water','fill-opacity')};
    map.moveLayer('water');
    map.setPaintProperty('water','fill-color','#042338');
    map.setPaintProperty('water','fill-opacity',['interpolate',['linear'],['zoom'],6,0.15,11,0.5,14,0.83]);
    port.add();
  }
  function reset(){
    if(tint)port.remove();
    if(tint&&map.getLayer('water')&&map.getLayer('building')){
      map.moveLayer('water','building');
      map.setPaintProperty('water','fill-color',tint.color);
      map.setPaintProperty('water','fill-opacity',tint.opacity??null);
    }
    tint=null;
  }
  function failed(e){
    if(e.sourceId===image||e.sourceId===detail||e.sourceId===dem){
      clearTimeout(timer);
      warning=true;
      notice('部分影像或地形未加载，重新开关卫星可重试');
    }
  }
  function loaded(e){
    if(!warning&&e.tile?.state==='loaded'&&e.sourceId===image){
      clearTimeout(timer);
      notice('');
    }
  }
  function terrain(){
    highResolution();
    const enabled=!!map.getSource(image)&&map.getZoom()>=7;
    if(enabled&&!map.getSource(dem)){
      map.addSource(dem,atlasFor(map)?atlasSource(atlasFor(map),'d'):{type:'raster-dem',tiles:['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
        encoding:'terrarium',tileSize:512,maxzoom:14,attribution:'<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>'});
      map.setTerrain({source:dem,exaggeration:1});
    }else if(!enabled&&map.getSource(dem)){
      map.setTerrain(null);
      map.removeSource(dem);
    }
  }
  function set(enabled){
    if(enabled===!!map.getSource(image))return;
    if(enabled){
      warning=false;
      notice('正在加载卫星影像…');
      timer=setTimeout(()=>notice('影像加载较慢，可切回底图或重试'),15000);
      map.addSource(image,atlasFor(map)?atlasSource(atlasFor(map),'i'):{...raster,maxzoom:16});
      map.addLayer({id:image,type:'raster',source:image,paint});
      if(atlasFor(map))overview(true);
      ocean();
    }else{
      clearTimeout(timer);
      notice('');
      reset();
      clearLanding();
      touring=false;
      map.removeLayer(image);
      map.removeSource(image);
    }
    terrain();
  }
  function switchAtlas(){
    if(!map.getSource(image))return;
    set(false);set(true);aim(goal);
  }
  map.on('chora-atlas',switchAtlas);
  map.on('beforebasemapchange',reset);
  map.on('basemapchange',ocean);
  map.on('error',failed);map.on('sourcedata',loaded);map.on('zoomend',terrain);
  function readyForShot(){
    const waiting=id=>map.getSource(id)&&!map.isSourceLoaded(id);
    return !waiting(image)&&(map.getZoom()<9||!waiting('planet')||landing.ready());
  }
  return {set,aim,loaded:readyForShot,dispose(){
    clearLanding();
    clearTimeout(timer);
    if(tint)port.remove();
    map.off('chora-atlas',switchAtlas);
    map.off('beforebasemapchange',reset);
    map.off('basemapchange',ocean);
    map.off('error',failed);map.off('sourcedata',loaded);map.off('zoomend',terrain);
  }};
}
