import {gzipSync} from 'node:zlib';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const entry=path=>fileURLToPath(new URL(path,import.meta.url));

export function maplibreBundle({defer=false}={}){
  return {name:'chora-maplibre-worker',setup(builder){
    const wrapper=entry(defer?'./applications/chora/maplibre-worker.mjs':'./src/maplibre-browser.mjs');
    builder.onResolve({filter:/^maplibre-gl$/},()=>({path:wrapper}));
    builder.onResolve({filter:/^chora-maplibre-worker-source$/},()=>({path:'source',namespace:'maplibre-worker-source'}));
    builder.onLoad({filter:/.*/,namespace:'maplibre-worker-source'},async()=>{
      const bytes=await readFile(entry('./node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'));
      return {contents:defer?gzipSync(bytes,{level:9}).toString('base64'):bytes,loader:'text'};
    });
    builder.onLoad({filter:/maplibre-gl[/\\]dist[/\\]maplibre-gl[.]mjs$/},async ({path})=>({
      contents:(await readFile(path,'utf8')).replaceAll('import.meta.url','""'),loader:'js'
    }));
  }};
}
