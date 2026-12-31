import {maplibreBundle} from './maplibre-build.mjs';
import {torqueAnimator} from './torque-build.mjs';
import {build} from 'esbuild';
import {copyFile,cp} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
await cp('package/legacy','package/dist',{recursive:true});
await build({entryPoints:['geo-agent/bindings-source.ts'],outfile:'geo-agent/bindings.mjs',format:'esm',platform:'neutral'});
execFileSync('python3',['-I','-B','geo-agent/build-renderer.py','workbench/render.py','geo-agent/render.py']);
await build({entryPoints:['src/compatibility/chora.ts'],outfile:'package/dist/chora.mjs',format:'esm',platform:'neutral'});
await build({entryPoints:['widgets/react-view.mjs'],outfile:'package/dist/chora-react.mjs',bundle:true,minify:true,format:'esm',loader:{'.js':'jsx'},jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},legalComments:'eof'});
await copyFile('widgets/node_modules/@carto/react-ui/LICENSE.MD','package/dist/CARTO-react-ui-LICENSE.md');
await copyFile('widgets/node_modules/@carto/react-core/LICENSE.MD','package/dist/CARTO-react-core-LICENSE.md');
await copyFile('node_modules/torque.js/LICENSE.txt','package/dist/Torque-LICENSE.txt');
await copyFile('node_modules/@carto/agentic-deckgl/LICENSE','package/dist/Agentic-LICENSE.txt');
await copyFile('node_modules/@deck.gl/carto/LICENSE','package/dist/Deck-CARTO-LICENSE.txt');
await import('./workbench/build.mjs');
for(const [entry,file] of [['official-widgets','official-widgets'],['info-card','official-map-members']]){
  await build({entryPoints:['src/'+entry+'.mjs'],outfile:'package/dist/'+file+'.mjs',bundle:true,minify:true,format:'esm',external:['vue','@ontomato/sdk/panel'],define:{global:'globalThis'},plugins:[maplibreBundle(),torqueAnimator,{
    name:'installed-chora-ui',setup(b){b.onResolve({filter:/chora-react\.mjs$/},()=>({path:'./chora-react.mjs',external:true}))}
  }]});
}
import {previewAssets} from './workbench/preview-assets.mjs';
import {writeFile} from 'node:fs/promises';
await copyFile('workbench/render.py','../dist/catalog/render.py');
for(const [entry,file] of [['standard-preview','assets'],['official-preview','official-assets']]){
  await writeFile('../dist/catalog/'+file+'.gz.b64',await previewAssets(entry));
}
await import('./workbench/analysis/build.mjs');
await import('./multi-build.mjs');
