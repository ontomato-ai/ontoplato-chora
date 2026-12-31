// Offline build input: Natural Earth v5.1.2, 1:50m public domain GeoJSON.
// https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {join} from 'node:path';
import geojsonvt from 'geojson-vt';
import vtpbf from 'vt-pbf';

const inputs={
 land:'e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b',
 lakes:'d350b75978b26fe839b797c2c529b2fb8f47fb3983c03f4964e36d5df9378a52',
 populated_places_simple:'8e70756b39fae9bcdc1e332bfc510c024c5edd3a13203ffd20092ee37b61d978'
};
const maxzoom=3;
const sources={};
for(const [key,hash] of Object.entries(inputs)){
 const raw=await readFile(join(process.argv[2],'ne_50m_'+key+'.json'));
 if(createHash('sha256').update(raw).digest('hex')!==hash)throw Error('底图数据版本不符 '+key);
 const collection=JSON.parse(raw);
 for(const feature of collection.features){
   const {name,scalerank}=feature.properties;
   feature.properties=key==='populated_places_simple'?{name,rank:scalerank}:{};
 }
 // Keep simplification active even at the last stored zoom.
 sources[key]=geojsonvt(collection,{maxZoom:maxzoom+1,tolerance:3,extent:2048,buffer:32});
}
const tiles={};
for(let z=0;z<=maxzoom;z++)for(let x=0;x<2**z;x++)for(let y=0;y<2**z;y++){
 const layers={};
 for(const [name,index] of Object.entries(sources)){
   const tile=index.getTile(z,x,y);
   if(!tile?.features.length)continue;
   const features=tile.features.filter(f=>f.tags.rank==null||f.tags.rank<=2*z+2);
   if(features.length)layers[name]={features};
 }
 const bytes=vtpbf.fromGeojsonVt(layers,{version:2,extent:2048});
 tiles[z+'/'+x+'/'+y]=gzipSync(bytes,{level:9}).toString('base64');
}
await writeFile(new URL('overview.json',import.meta.url),JSON.stringify({maxzoom,tiles})+'\n');
