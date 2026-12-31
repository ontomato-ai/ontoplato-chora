import {SimpleMeshLayer} from '@deck.gl/mesh-layers';

// Mirror above-water geometry. Distort the reflected silhouette and use
// Snell's apparent depth for the submerged part, with attenuation at depth.
export class WaterlineLayer extends SimpleMeshLayer {
  static layerName='WaterlineLayer';
  getShaders(){
    const shader=super.getShaders();
    return {...shader,inject:{
      'vs:#decl':'out float vHeight;',
      'vs:#main-end':`
        vHeight = positions.z;
        if (vHeight < 0.) {
          float c = max(0.12,abs(normalize(cameraPosition-position_commonspace.xyz).z));
          float depth = c / sqrt(1.333*1.333 - 1. + c*c);
          vec3 shift = project_size(vec3(0.,0.,vHeight*(depth-1.)*simpleMesh.sizeScale));
          gl_Position = project_common_position_to_clipspace(position_commonspace + vec4(shift,0.));
        }`,
      'fs:#decl':'in float vHeight;',
      'fs:#main-end':`
        if(vHeight<0.){
          float transmittance = exp(0.65*vHeight);
          fragColor.rgb = mix(vec3(0.02,0.16,0.22),fragColor.rgb,transmittance);
          fragColor.a *= transmittance;
        }`
    }};
  }
}
export class ReflectionLayer extends SimpleMeshLayer {
  static layerName='ReflectionLayer';
  getShaders(){
    const shader=super.getShaders();
    return {...shader,inject:{
      'vs:#decl':'out float vHeight;',
      'vs:#main-end':`
        vHeight=positions.z;
        float phase=instanceColors.a*6.283185;
        float ripple=sin(positions.z*3.9+phase+positions.x*0.43)+0.5*sin(positions.z*7.1-phase);
        gl_Position.x += ripple*min(0.007,max(0.,positions.z)*0.0008)*gl_Position.w;
        vColor.a=1.;`,
      'fs:#decl':'in float vHeight;',
      'fs:#main-end':`
        if(vHeight<0.) discard;
        float flicker=sin(gl_FragCoord.y*2.7+sin(gl_FragCoord.x*0.27)+vHeight);
        fragColor.rgb=mix(vec3(.035,.19,.24),fragColor.rgb,.61);
        fragColor.a*=exp(-0.055*vHeight)*(.58+.31*flicker);`
    }};
  }
}
