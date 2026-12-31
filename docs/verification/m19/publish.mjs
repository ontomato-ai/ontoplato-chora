import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {publish} from '../../../chora/plugin/publish.mjs';

const [old,next]=process.argv.slice(2);
const catalog=JSON.parse(readFileSync(join(next,'catalog.json')));
const domain=catalog[0].domainId;
const root=mkdtempSync(join(tmpdir(),'chora-publish-'));
try{
 for(const channel of ['private','public']){
   for(const input of [old,next,next])publish(channel,input,root,domain);
   assert.throws(()=>publish(channel,old,root,domain),/不能覆盖/);
   assert.throws(()=>publish(channel,next,root,domain+'x'),/目标域/);
 }
 assert.deepEqual(readdirSync(join(root,'public')),['catalog.json']);
 assert.deepEqual(JSON.parse(readFileSync(join(root,'public/catalog.json'))),
   catalog.map(({id,publisher,version,platformRange})=>({id,publisher,version,platformRange})));
 const dir=join(root,'private',domain);
 writeFileSync(join(dir,catalog.at(-1).file),'corrupt');
 assert.throws(()=>publish('private',next,root,domain),/同版本文件已变化/);
 assert.deepEqual(JSON.parse(readFileSync(join(dir,'catalog.json'))),catalog);
 console.log('append, repeat, isolation and corruption checks passed');
}finally{rmSync(root,{recursive:true,force:true})}
