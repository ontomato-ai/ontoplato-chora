import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {exportTracks} from './export.mjs';
import {compile} from '@vue/compiler-dom';
import {maplibreBundle} from '../../maplibre-build.mjs';
import {torqueAnimator} from '../../torque-build.mjs';
import {mapProtocol} from '../../workbench/preview-assets.mjs';
import {choraPlan,dataset} from './plan.mjs';
import {profiles,frameOf,geojson,credit,origin} from './ais.mjs';

const here=dirname(fileURLToPath(import.meta.url));
if(!process.argv[2])throw Error('请指定含 source 目录的输出路径');
const out=resolve(process.argv[2]),source=join(out,'source');
const files=await readdir(source),evidence=[];
const encode=bytes=>gzipSync(bytes,{level:8}).toString('base64');
const emit=(file,value)=>writeFile(join(out,file),typeof value==='string'?value:JSON.stringify(value));
async function load(file,endpoint){
  const bytes=await readFile(join(source,file));
  evidence.push({file,url:origin+endpoint,sha256:createHash('sha256').update(bytes).digest('hex')});
  return JSON.parse(bytes);
}
async function collect(){
  const initial=profiles(await load('vessels.json','vessels'));
  const names=files.filter(f=>/^frame-\d+-\d+\.json$/.test(f)).sort();
  const frames=[frameOf(await load('locations.json','locations'),initial)];
  for(const name of names){
    const from=name.match(/-(\d+)\.json$/)[1],meta='metadata-'+from+'.json';
    const lookup=files.includes(meta)?profiles(await load(meta,'vessels?from='+from)):initial;
    const frame=frameOf(await load(name,'locations?from='+from),lookup);
    if(frame.time>frames.at(-1).time)frames.push(frame);
  }
  return frames;
}
async function embeddedTiles(){
  const {rows,template}=JSON.parse(await readFile(join(source,'tiles.json'),'utf8'));
  const tiles={};
  for(const key of rows){
    const name=key.replaceAll('/','-')+'.pbf';
    tiles[key]=encode(await readFile(join(source,'tiles',name)));
  }
  return {tiles,template};
}
async function bundle(){
  const vueTemplate={name:'ais-page',setup(b){
    b.onLoad({filter:/\.html$/},async({path})=>({loader:'js',contents:compile(await readFile(path,'utf8'),
      {mode:'module',prefixIdentifiers:true,hoistStatic:true}).code}));
  }};
  const project=resolve(here,'../..');
  const result=await build({entryPoints:[join(here,'view.mjs')],bundle:true,write:false,minify:true,format:'iife',
    alias:{vue:join(project,'node_modules/vue/dist/vue.runtime.esm-browser.prod.js'),
      '@ontomato/sdk/panel':join(project,'workbench/src/ports.mjs')},
    plugins:[vueTemplate,maplibreBundle(),torqueAnimator,mapProtocol],
    define:{CHORA_PORTABLE_PREVIEW:'true',global:'globalThis','import.meta.url':'"about:blank"'}});
  return result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
}
const frames=await collect(),latest=frames.at(-1);
const {tiles,template}=await embeddedTiles();
const {summary,tracks}=exportTracks(frames);
const counts=frames.map(frame=>({time:new Date(frame.time).toISOString(),vessels:frame.rows.length,...frame.stats}));
await mkdir(out,{recursive:true});
await emit('positions.geojson',geojson(latest));
await emit('tracks.geojson',tracks);
await emit('chora-map.json',choraPlan());
await emit('chora-snapshot.json',dataset(latest.rows));
await emit('frames.json',{attribution:credit,frames});
await emit('provenance.json',{attribution:credit,evidence,summary,frames:counts,basemap:{template,tiles:Object.keys(tiles).length}});
const js=await bundle();
const styles=await Promise.all(['../../node_modules/maplibre-gl/dist/maplibre-gl.css','./view.css'].map(s=>readFile(join(here,s),'utf8')));
const body='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
  '<title>地理 Chora · AIS 船舶动态</title><style>'+styles.join('\n')+'</style></head><body>'+
  '<div id="app">正在加载船位…</div><script id="ais-data" type="application/json">'+
  JSON.stringify({tiles,frames:encode(JSON.stringify(frames))})+'</script><script>'+js+'</script></body></html>';
await emit('Chora-AIS.html',body);
console.log(JSON.stringify({frames:frames.length,first:counts[0],latest:counts.at(-1),summary,bytes:Buffer.byteLength(body)}));
