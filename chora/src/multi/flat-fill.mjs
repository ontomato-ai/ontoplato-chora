import {gouraudMaterial} from '@deck.gl/core';
import {SolidPolygonLayer} from '@deck.gl/layers';

// deck's polygon shader references lighting even on the flat path. Flat fills
// use the supplied color directly and require no light or material buffers.
const surfaceColor={
  name:'choraSurfaceColor',
  vs:'vec3 lighting_getLightColor(vec3 color, vec3 camera, vec3 position, vec3 normal) { return color; }'
};
class FlatFill extends SolidPolygonLayer{
  static layerName='ChoraFlatFill';
  getShaders(type){
    const shaders=super.getShaders(type);
    if(this.props.extruded||this.context.device.type!=='webgl')return shaders;
    return {...shaders,modules:shaders.modules.map(m=>m===gouraudMaterial?surfaceColor:m)};
  }
}
export const flatGeoFill={'polygons-fill':{type:FlatFill}};
export const flatPolygonFill={fill:{type:FlatFill}};
