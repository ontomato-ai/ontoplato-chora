import {ships} from './src/multi/globe/ship-types.mjs';
import {MeshoptDecoder} from 'meshoptimizer';
import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
// Decode the pinned GEV fleet assets at build time. Their glTF Y-up axes become east/north/up.
async function mesh(file){
  const b=await readFile(new URL('./vendor/gev/'+file+'.glb',import.meta.url)),end=20+b.readUInt32LE(12);
  const doc=JSON.parse(b.toString('utf8',20,end)),node=doc.nodes[0];
  const {attributes,indices}=doc.meshes[node.mesh].primitives[0];
  function decode(id,Type){
    const accessor=doc.accessors[id],v=doc.bufferViews[accessor.bufferView].extensions.EXT_meshopt_compression;
    const data=new Uint8Array(v.count*v.byteStride),offset=end+8+v.byteOffset;
    MeshoptDecoder.decodeGltfBuffer(data,v.count,v.byteStride,b.subarray(offset,offset+v.byteLength),v.mode,v.filter);
    return new Type(data.buffer);
  }
  const idx=decode(indices,Uint16Array);
  const colors=decode(attributes.COLOR_0,Uint8Array);
  const result={indices:Buffer.from(idx.buffer).toString('base64')};
  for(const name of ['POSITION','NORMAL','COLOR_0']){
    const a=name==='COLOR_0'?colors:decode(attributes[name],Int16Array);
    const values=new Float32Array(a.length/4*3);
    for(let i=0;i<a.length;i+=4){
      const xyz=[0,1,2].map(k=>a[i+k]/32767);
      if(name==='POSITION')xyz.forEach((v,k)=>xyz[k]=v*node.scale[k]+node.translation[k]);
      values.set(name==='COLOR_0'?[0,1,2].map(k=>(a[i+k]/255)**(1/2.2)):[xyz[0],-xyz[2],xyz[1]],i/4*3);
    }
    result[name]=Buffer.from(values.buffer).toString('base64');
  }
  return result;
}
export async function fleetMeshes(){
  await MeshoptDecoder.ready;
  const meshes={};
  for(const [kind,[,file]] of Object.entries(ships))meshes[kind]=await mesh(file);
  return meshes;
}

export const fleetPlugin={name:'chora-fleet',setup(builder){
  builder.onLoad({filter:/globe[/\\]fleet-assets\.mjs$/},async()=>{
    const models=await fleetMeshes();
    const packed=gzipSync(JSON.stringify(models)).toString('base64');
    const license=await readFile(new URL('./vendor/gev/LICENSE',import.meta.url),'utf8');
    return {contents:'/*! '+license+' */\nexport const packed='+JSON.stringify(packed)};
  });
}};
