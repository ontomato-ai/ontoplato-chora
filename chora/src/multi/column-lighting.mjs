import {gouraudMaterial} from '@deck.gl/core';
import {ColumnLayer} from '@deck.gl/layers';

// WebGL reflects each struct array element separately (size 1, stride 0).
// Describe the same ordered std140 slots in both GLSL and luma metadata.
function reflectedLights(module){
  const {lights:[type,count],...uniformTypes}=module.uniformTypes;
  const names=Array.from({length:count},(_,i)=>'light'+i);
  for(const name of names)uniformTypes[name]=type;
  const declarations=names.map(name=>'UniformLight '+name+';').join('\n');
  const array='UniformLight['+count+']('+names.map(name=>'lighting.'+name).join(',')+')';
  const source=code=>code.replace('UniformLight lights['+count+'];',declarations)
    .replaceAll('lighting.lights[',array+'[');
  function expand({lights,...values}){
    names.forEach((name,i)=>{values[name]=lights[i]});
    return values;
  }
  return {...module,uniformTypes,vs:source(module.vs),fs:source(module.fs),
    defaultUniforms:expand(module.defaultUniforms),
    getUniforms:props=>expand(module.getUniforms(props))};
}

// Match the existing i32 material flag in both stages. Keep the original
// Gouraud functions, normals, light parameters and specular highlights.
const materialSource=source=>source.replace('uniform bool unlit;', 'uniform int unlit;')
  .replace('if (material.unlit)', 'if (material.unlit != 0)');
const material={...gouraudMaterial,
  vs:materialSource(gouraudMaterial.vs),fs:materialSource(gouraudMaterial.fs),
  dependencies:gouraudMaterial.dependencies.map(m=>m.name==='lighting'?reflectedLights(m):m)};

export class LitColumnLayer extends ColumnLayer{
  static layerName='ChoraLitColumnLayer';
  getShaders(){
    const shaders=super.getShaders();
    if(this.context.device.type!=='webgl')return shaders;
    return {...shaders,modules:shaders.modules.map(m=>m===gouraudMaterial?material:m)};
  }
}
