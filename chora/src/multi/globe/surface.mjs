import {harbor} from './harbor.mjs';
// Online overlays leave the editor's selected vector basemap in place underneath.
const image='chora-orbit-image',dem='chora-orbit-height';
export function surface(map,notice,motion){
  const port=harbor(map,motion);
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
    if(e.sourceId===image||e.sourceId===dem){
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
    const enabled=!!map.getSource(image)&&map.getZoom()>=7;
    if(enabled&&!map.getSource(dem)){
      map.addSource(dem,{type:'raster-dem',tiles:['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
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
      map.addSource(image,{type:'raster',tileSize:256,maxzoom:18,
        tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        attribution:'<a href="https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer">Imagery © Esri, Maxar, Earthstar Geographics & GIS User Community</a>'});
      map.addLayer({id:image,type:'raster',source:image,paint:{'raster-brightness-max':0.83,'raster-saturation':-0.14,'raster-fade-duration':220}});
      ocean();
    }else{
      clearTimeout(timer);
      notice('');
      reset();
      map.removeLayer(image);
      map.removeSource(image);
    }
    terrain();
  }
  map.on('beforebasemapchange',reset);
  map.on('basemapchange',ocean);
  map.on('error',failed);map.on('sourcedata',loaded);map.on('zoomend',terrain);
  function readyForShot(){
    const waiting=id=>map.getSource(id)&&!map.isSourceLoaded(id);
    return !waiting(image)&&(map.getZoom()<9||!waiting('planet'));
  }
  return {set,loaded:readyForShot,dispose(){
    clearTimeout(timer);
    if(tint)port.remove();
    map.off('beforebasemapchange',reset);
    map.off('basemapchange',ocean);
    map.off('error',failed);map.off('sourcedata',loaded);map.off('zoomend',terrain);
  }};
}
