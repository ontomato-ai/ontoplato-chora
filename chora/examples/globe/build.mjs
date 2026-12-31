import {build} from 'esbuild';
import {compile} from '@vue/compiler-dom';
import {readFile,copyFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {maplibreBundle} from '../../maplibre-build.mjs';
import {torqueAnimator} from '../../torque-build.mjs';
import {mapProtocol} from '../../workbench/preview-assets.mjs';
const out='../dist/globe/site';
await mkdir(out,{recursive:true});
for(const path of ['examples/globe/earth.jpg','examples/globe/index.html','src/multi/globe/style.css','vendor/gev/a320.glb','vendor/gev/container_ship.glb','vendor/gev/LICENSE','node_modules/maplibre-gl/dist/maplibre-gl.css']){
  await copyFile(path,out+'/'+path.split('/').pop());
}
await build({entryPoints:['examples/globe/entry.mjs'],outfile:out+'/app.js',bundle:true,minify:true,format:'iife',
  alias:{vue:resolve('node_modules/vue/dist/vue.runtime.esm-browser.prod.js'),'@ontomato/sdk/panel':resolve('workbench/src/ports.mjs')},
  plugins:[{name:'globe-view',setup(b){b.onLoad({filter:/\.html$/},async({path})=>({contents:compile(await readFile(path,'utf8'),{mode:'module',prefixIdentifiers:true}).code}))}},maplibreBundle(),torqueAnimator,mapProtocol],
  define:{CHORA_PORTABLE_PREVIEW:'true',global:'globalThis','import.meta.url':'"about:blank"'}});
