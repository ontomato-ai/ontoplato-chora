import test from 'node:test';
import assert from 'node:assert/strict';
import {earlyOpening} from './early-opening.mjs';
import {startDirectory} from './session-draft.mjs';
import {historyGrid} from './history-package.mjs';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';

test('目录首批可并行读取，继续翻页，错误不视为空草稿',async()=>{
 const calls=[];
 const files={listFiles:async({cursor})=>{
   calls.push(cursor);
   return {entries:[],nextCursor:cursor?null:'more'};
 }};
 const read=startDirectory(files);
 assert.deepEqual(calls,[undefined]);
 assert.equal(await read(files,'resource',{}),null);
 assert.deepEqual(calls,[undefined,'more']);
 const denied={listFiles:async()=>{throw Error('forbidden')}};
 await assert.rejects(startDirectory(denied)(denied,'resource',{}),/forbidden/);
 await assert.rejects(read(denied,'resource',{}),/forbidden/);
});

test('提前展开拒绝跨账号、跨轮次、重复消费和取消，权限错误不会变成业务读取',async()=>{
 const owner={id:'u',domainId:'d'},ref='original';
 const hit={owner,ref,artifact:'a'};
 const active=new AbortController(),calls=[];
 const api=async path=>{calls.push(path);throw Object.assign(Error('forbidden'),{status:403})};
 const start=()=>earlyOpening(api,{sessionId:'s',runId:'r'},null,'app',hit,active.signal,assert.fail);
 const consume=(take,user=owner,key=ref)=>take(user,key,[],'query',active.signal);
 await assert.rejects(consume(start(),{...owner,domainId:'other'}),/身份/);
 await assert.rejects(consume(start(),owner,'other'),/来源/);
 const take=start();
 await assert.rejects(consume(take),{status:403});
 assert.equal(take.hint(),null);
 assert.equal(await consume(take),undefined);
 const pending=start();
 active.abort();
 assert.equal(pending.hint(),null);
 assert.equal(await consume(pending),undefined);
 assert.equal(calls.some(p=>p.includes('getWholeClassDataByPage')),false);
});

test('历史入口裁掉未用的 H3 初始化，实际引用 H3 时仍能打包',async()=>{
 const options={plugins:[historyGrid],bundle:true,minify:true,write:false,format:'esm',external:['vue','@ontomato/sdk/panel']};
 const entry=name=>fileURLToPath(new URL(name,import.meta.url));
 const reader=await build({...options,entryPoints:[entry('./history-entry.mjs')],define:{CHORA_DOMAIN_VIEWER:'true'},metafile:true});
 const inputs=Object.values(reader.metafile.outputs)[0].inputs;
 assert.equal(Object.keys(inputs).some(path=>path.includes('/h3-js/')&&inputs[path].bytesInOutput>0),false);
 // Importing the entire Zod namespace object retains all translations.
 // The default runtime locale and all actual validators must still be bundled.
 const locales=Object.keys(inputs).filter(path=>path.includes('/zod/v4/locales/')&&inputs[path].bytesInOutput>0);
 assert.deepEqual(locales.map(path=>path.split('/').pop()),['en.js']);
 assert.ok(inputs['src/analysis/definition.mjs'].bytesInOutput>0);
 const grid=await build({...options,stdin:{contents:"export {latLngToCell} from 'h3-js'",resolveDir:entry('./')}});
 assert(grid.outputFiles[0].text.includes('latLngToCell'));
});

test('受限卡片交接不传递图像、元数据授权或复用旧行，拒读后只允许一次消费',async()=>{
 const owner={id:'reader',domainId:'public'},ref='original',calls=[];
 const api=async path=>{
   calls.push(path);
   throw Object.assign(Error('forbidden'),{status:403});
 };
 const signal=new AbortController().signal;
 const take=earlyOpening(api,{sessionId:'s',runId:'r'},null,'app',
   {member:true,owner,ref,artifact:'a'},signal,assert.fail);
 assert.equal(take.hint(),null);
 await assert.rejects(take(owner,ref,[],'query',signal),{status:403});
 assert.equal(await take(owner,ref,[],'query',signal),undefined);
 assert(!calls.some(path=>path.endsWith('getWholeClassDataByPage')||path.includes('conversation-images')));
});
