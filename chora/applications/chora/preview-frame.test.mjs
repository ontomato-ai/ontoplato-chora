import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {build} from 'esbuild';
import {compactAssets} from './compact-assets.mjs';
import {unpackAsset} from './unpack-asset.mjs';
import {previewFrame,paintFrame} from './preview-frame.mjs';

test('成员卡片的控件、排行和表格按当前来源组装，普通点图不占用侧栏',()=>{
 const group={source:{id:'plants',display:{labels:{label:'厂区'}}},layer:{name:'工厂',nameField:'label',category:'zone'},
   points:[{row:{label:'示例北站',zone:'北区'},color:'#134567'}]};
 const scene={title:'厂区分布',layers:[group],nodes:[]};
 const basic=previewFrame(scene);
 const add=(component,dimension,side)=>scene.nodes.push({component,source:'plants',config:{dimension},side});
 add('ChoraTextControl','label','top');add('ChoraCategory','zone','right');add('ChoraTable','label','bottom');
 const frame=previewFrame(scene);
 assert.equal(frame.source(frame.filters[0]),group);
 assert(frame.map.w<basic.map.w&&frame.map.y>basic.map.y&&frame.map.h<basic.map.h);
 const labels=[];
 paintFrame({fillRect(){},fillText(s){labels.push(s)}},frame,scene);
 for(const text of ['厂区','北区','表格','1 个点位'])assert(labels.includes(text));
 assert(!labels.includes('示例北站'));
});
test('工作区静态数据压缩前后字段和值一致，损坏数据拒绝解包',async()=>{
 for(const file of ['applications/chora/explore-areas.json','geo-agent/national.json']){
   const raw=readFileSync(file);
   const result=await build({absWorkingDir:process.cwd(),entryPoints:[file],write:false,bundle:true,format:'cjs',plugins:[compactAssets]});
   assert(result.outputFiles[0].contents.length<raw.length);
   assert.deepEqual(JSON.parse(new TextDecoder().decode(unpackAsset(gzipSync(raw).toString('base64')))),JSON.parse(raw));
 }
 const worker=readFileSync('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs');
 assert.deepEqual(Buffer.from(unpackAsset(gzipSync(worker).toString('base64'))),worker);
 assert.throws(()=>unpackAsset('broken'));
});
