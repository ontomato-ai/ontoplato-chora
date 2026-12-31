import {gridGeoJSON} from './quadbin-grid.mjs';
import {Popup} from 'maplibre-gl';
import {t} from './locale.mjs';

// Cache the latest result while the local basemap style loads.
export function gridLayer(map,onRegion){
  let cells=[],ready=false;
  const id='ontology-quadbin';
  function update(){
    const existing=map.getSource(id);
    if(existing){existing.setData(gridGeoJSON(cells));return}
    if(!cells.length||!ready)return;
    map.addSource(id,{type:'geojson',data:gridGeoJSON(cells)});
    map.addLayer({id,type:'fill',source:id,paint:{
      'fill-color':['interpolate',['linear'],['get','devices'],1,'#168772',5,'#303779'],
      'fill-opacity':0.45,'fill-outline-color':'#104b50'
    }});
    map.on('click',id,event=>{
      const p=event.features?.[0]?.properties;if(!p)return;
      if(p.region!==undefined)onRegion(String(p.region));
      new Popup().setLngLat(event.lngLat).setText((p.name??('Quadbin '+p.quadbin))+' · '+p.devices+t(' 台设备',' devices')+' · '+p.reports+t(' 条上报',' reports')).addTo(map);
    });
  }
  map.once('load',()=>{ready=true;update()});
  return next=>{cells=next;update()};
}
