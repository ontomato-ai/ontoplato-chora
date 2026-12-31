import {domain,lab} from '../m15/local.mjs';
import {join} from 'node:path';
import {chmodSync,mkdirSync,existsSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

mkdirSync(join(lab,'m110'),{recursive:true,mode:0o700});
const side=process.argv[2]??'blank';
assert(['blank','clean','retain','vault'].includes(side));
const file=join(lab,side+'.kit');
assert(!existsSync(file),'已存在安装记录，请核对隔离域');
const {api,domainId}=await domain(side,true);
const inventory=await api('/api/market/installations');
assert.equal(inventory.scope.domainId,domainId);
assert(inventory.canChange);
assert.equal(inventory.installations.length,0);
const cwd=join(lab,'../../chora');
const kit=execFileSync(process.execPath,['applications/chora/market.mjs',domainId],{cwd,timeout:120000,encoding:'utf8'}).trim();
writeFileSync(file,kit,{flag:'wx',mode:0o600});
const base=side==='vault'?join(lab,'m112/base'):side==='retain'?join(lab,'m111/base'):join(lab,'m110',side==='blank'?'base':'other-base');
const source=join(lab,'m19/source');
execFileSync(process.execPath,['--import',join(process.env.OP,'packages/contracts/node_modules/tsx/dist/loader.mjs'),
 'plugin/package.mjs',kit,base,'ontomato-ai'],{cwd,timeout:120000});
execFileSync(process.execPath,['plugin/publish.mjs','private',base,source,domainId],{cwd,timeout:120000});
chmodSync(join(source,'private',domainId),0o755);
console.log('empty inventory verified, fresh kit published locally');
