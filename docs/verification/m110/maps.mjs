import '../m15/domain-viewer.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openEditor} from '../../../chora/portable/storage.mjs';
import {verify} from './verify.mjs';

export async function checkMaps({kit,api,appId}){
 const key=readFileSync(join(kit,'map.key'),'utf8');
 const {draft,live}=await openEditor(api,'draft-'+key,undefined,{workspace:true,workspaceApp:appId});
 assert.equal(live.revision,1);
 assert.equal(live.plan.title,'M15 blank 模拟监测站分布');
 assert.equal(draft.revision,3);
 assert.equal(draft.plan.title,live.plan.title+' · 页面编辑 '+draft.revision);
 console.log('verified browser draft v'+draft.revision+', unchanged published v'+live.revision);
}
if(import.meta.url===pathToFileURL(process.argv[1]).href)await checkMaps(await verify('1.1.0'));
