import {readFile,writeFile,copyFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {fleetMeshes} from '../../fleet-build.mjs';
import {build} from 'esbuild';
import {maplibreBundle} from '../../maplibre-build.mjs';
import {torqueAnimator} from '../../torque-build.mjs';
import {mapProtocol} from '../../workbench/preview-assets.mjs';

const root=resolve(process.argv[2]),out=resolve('../dist/ais-editor');
await mkdir(out,{recursive:true});
const read=async file=>JSON.parse(await readFile(join(root,file),'utf8'));
const {frames,attribution}=await read('frames.json');
const tiles={};
for(const key of (await read('source/tiles.json')).rows){
  tiles[key]=gzipSync(await readFile(join(root,'source/tiles',key.replaceAll('/','-')+'.pbf'))).toString('base64');
}
const meshes=await fleetMeshes();
await writeFile(join(out,'archive.js'),'window.choraArchive='+JSON.stringify({frames,tiles,meshes,attribution}));
for(const file of ['examples/globe/earth.jpg','vendor/gev/LICENSE','node_modules/maplibre-gl/dist/maplibre-gl.css'])
  await copyFile(file,join(out,file.split('/').at(-1)));
await build({entryPoints:['examples/ais/editor.mjs'],bundle:true,minify:true,format:'iife',outfile:join(out,'editor.js'),
  alias:{vue:resolve('node_modules/vue/dist/vue.runtime.esm-browser.prod.js'),'@ontomato/sdk/panel':resolve('workbench/src/ports.mjs')},
  plugins:[maplibreBundle(),torqueAnimator,mapProtocol],
  define:{CHORA_PORTABLE_PREVIEW:'true',global:'globalThis','import.meta.url':'"about:blank"'}});
await writeFile(join(out,'index.html'),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chora · 芬兰 AIS</title><link rel="stylesheet" href="maplibre-gl.css"><style>body{margin:0;background:#f1f4f8}</style><div id="app">正在加载地图编辑器…</div><script src="archive.js"></script><script src="editor.js"></script></html>`);
