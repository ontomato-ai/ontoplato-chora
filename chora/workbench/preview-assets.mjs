import {maplibreBundle} from '../maplibre-build.mjs';
import {torqueAnimator} from '../torque-build.mjs';
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url)),here=path.join(root,'workbench');
// Use the map protocol alone in portable attachments, without the platform's
// adapters for separately installed application packages.
export const mapProtocol={
 name:'chora-map-protocol',setup(builder){
   builder.onResolve({filter:/package\/dist\/chora\.mjs$/},()=>({path:path.join(root,'src/compatibility/map-protocol.mjs')}));
 }
};
const compile=entry=>build({entryPoints:[path.join(here,'src/'+entry+'.mjs')],bundle:true,write:false,minify:true,format:'iife',
  alias:{vue:path.resolve(root,'node_modules/vue/dist/vue.runtime.esm-browser.prod.js'),'@ontomato/sdk/panel':path.join(here,'src/ports.mjs')},
  plugins:[maplibreBundle(),torqueAnimator,...entry==='geo-preview'?[mapProtocol]:[]],
  define:{...entry==='geo-preview'?{CHORA_PORTABLE_PREVIEW:'true'}:{},global:'globalThis','import.meta.url':'"about:blank"'}});
export async function previewAssets(entry){
  const [result,css]=await Promise.all([compile(entry),readFile(path.join(root,'node_modules/maplibre-gl/dist/maplibre-gl.css'),'utf8')]);
  return gzipSync(JSON.stringify({js:result.outputFiles[0].text,css,tiles:{}})).toString('base64');
}
