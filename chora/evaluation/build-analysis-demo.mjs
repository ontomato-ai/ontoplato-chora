import {maplibreBundle} from '../maplibre-build.mjs';
// 本机样例独立构建，沿用便携地图兼容层，合成记录不进入技能包和项目安装包。
import {build} from 'esbuild';
import {copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {torqueAnimator} from '../torque-build.mjs';
import {mapProtocol} from '../workbench/preview-assets.mjs';

const out='../artifacts/chora-demo/';
await build({entryPoints:['evaluation/analysis-demo.mjs'],outfile:out+'analysis.js',bundle:true,format:'esm',minify:true,
  alias:{vue:'vue/dist/vue.runtime.esm-browser.prod.js','@ontomato/sdk/panel':'./workbench/src/ports.mjs'},
  define:{global:'globalThis','process.env.NODE_ENV':'"production"'},loader:{'.js':'jsx'},jsx:'automatic',
  plugins:[maplibreBundle(),torqueAnimator,mapProtocol,{name:'chora-demo',setup(b){
    b.onResolve({filter:/chora-react\.mjs$/},()=>({path:resolve('widgets/react-view.mjs')}));
  }}]});
await copyFile('evaluation/analysis.html',out+'analysis.html');
await copyFile('node_modules/maplibre-gl/dist/maplibre-gl.css',out+'analysis.css');
