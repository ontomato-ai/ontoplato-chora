import {readBoundaries} from '../region-analysis.mjs';
import zones from '../../examples/pump-zones.geojson' with {type:'json'};

export const zoneRows=()=>readBoundaries(zones).features.map(f=>({id:f.id,name:f.properties.name,geometry:f.geometry}));

function preserveBindings(current,bindings){
  const next={...bindings};
  if(current.config.deviceTools){
    for(const id of ['devices','inspections','typeStyle']){
      const port=current.data[id];
      if(!port)continue;
      if(next[id]&&next[id].params.className.literal!==port.params.className.literal)
        throw Error('设备工具的原有绑定已变化，请重新打开地图');
      next[id]=port;
    }
  }
  return next;
}

export const legacyBindings={preserveBindings};
