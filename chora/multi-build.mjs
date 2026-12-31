import {maplibreBundle} from './maplibre-build.mjs';
import {build} from 'esbuild';
import {torqueAnimator} from './torque-build.mjs';
import path from 'node:path';
import {buildSampleTiles} from './build-sample-tiles.mjs';
const sampleRanges=buildSampleTiles(new URL('./package/dist/sample-xyz/',import.meta.url));
await build({entryPoints:['src/multi/entry.mjs'],outfile:'package/dist/multi.mjs',minify:true,bundle:true,format:'esm',
  external:['vue'],define:{global:'globalThis',CHORA_SAMPLE_XYZ:JSON.stringify(sampleRanges)},plugins:[maplibreBundle(),torqueAnimator,{name:'chora-members',setup(b){
    b.onResolve({filter:/^@ontomato\/sdk\/panel$/},a=>a.importer.endsWith('multi/entry.mjs')?{path:a.path,external:true}:{path:path.resolve('workbench/src/ports.mjs')});
    b.onResolve({filter:/chora-react\.mjs$/},()=>({path:'./chora-react.mjs',external:true}));
  }}]});
