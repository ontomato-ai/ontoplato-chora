import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {previewAssets} from '../preview-assets.mjs';
import {gunzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const target=new URL('./package/',import.meta.url);
const dist=new URL('dist/',target);
await mkdir(dist,{recursive:true});
const bundle=new URL('../../../dist/catalog/official-assets.gz.b64',import.meta.url);
function shell({css,tiles,js}){
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div id="app"></div>'+
  '<script type="application/json" id="composition"><!--analysis-data--></script><script type="application/json" id="tiles">'+JSON.stringify(tiles)+'</script><script>'+js.replace(/<\/script/gi,'<\\/script')+'</script></body></html>';
}
const name='local-analysis-page';
const manifest={name,version:'1.7.0',type:'module',author:'Local integration demo',ontomato:{components:'components.json',entries:{[name]:'dist/page.mjs'}}};
const components=[{componentId:name+':AnalysisPage',module:name,exportName:'AnalysisPage',role:'presentation',meaning:'按当前权限重开会话快照，或按已绑定的指标版本重算图表和明细',
  data:{'*':{results:['platform:MetricView/Output'],required:false}},inputs:{composition:{kind:'scalar',type:'string'}},ports:{props:[],events:[],slots:[]}}];
await writeFile(new URL('package.json',target),JSON.stringify(manifest));
await writeFile(new URL('components.json',target),JSON.stringify(components));
const [standard,geo]=await Promise.all([readFile(bundle,'utf8'),previewAssets('geo-history-entry')]);
for(const [file,bytes] of [['analysis-shell.html',standard],['geo-shell.html',geo]]){
  const assets=JSON.parse(gunzipSync(Buffer.from(bytes,'base64')));
  await writeFile(new URL(file,dist),shell(assets));
}
await copyFile(new URL('../../package/dist/chora.mjs',import.meta.url),new URL('chora.mjs',dist));
await writeFile(new URL('linked-snapshot.mjs',dist),(await readFile(new URL('../../src/linked-snapshot.mjs',import.meta.url),'utf8')).replace('../package/dist/chora.mjs','./chora.mjs'));
await build({entryPoints:[fileURLToPath(new URL('./analysis-series.ts',import.meta.url))],
  outfile:fileURLToPath(new URL('series.mjs',dist)),format:'esm',platform:'browser'});
await copyFile(new URL('./live.mjs',import.meta.url),new URL('live.mjs',dist));
await copyFile(new URL('./page.mjs',import.meta.url),new URL('page.mjs',dist));
await copyFile(new URL('../../node_modules/torque.js/LICENSE.txt',import.meta.url),new URL('Torque-LICENSE.txt',dist));
execFileSync('zip',['-q','-r',fileURLToPath(new URL('../../local-analysis-page.zip',import.meta.url)),'package.json','components.json','dist'],{cwd:target});
