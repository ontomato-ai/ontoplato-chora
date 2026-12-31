import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,copyFile,writeFile,readFile,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {build} from './build.mjs';
import {skillFiles} from './market-agent.mjs';

const [domainId,...rest]=process.argv.slice(2);
if(rest.length||!domainId||!/^[\w-]+$/.test(domainId)||process.env.CHORA_MAP_PROJECT)
 throw Error('用法 npm run market -- 目标域ID。请移除私有登记环境变量。');
const base=resolve('../dist/market');
await mkdir(base,{recursive:true});
const folder=await mkdtemp(join(base,domainId+'-'));
const skill=execFileSync(process.execPath,['geo-agent/build.mjs','--market',domainId],{encoding:'utf8'}).trim();
const fileHashes={};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const members=join(skill,'chora-spatial');
if(JSON.stringify((await readdir(members)).sort())!==JSON.stringify(skillFiles))throw Error('不完整的市场技能。');
for(const name of skillFiles)fileHashes[name]=hash(await readFile(join(members,name)));
const archives={};
for(const name of ['chora-history.zip','chora-editor.zip','chora-workspace.zip','chora-spatial.zip']){
 const path=join(folder,name);
 await copyFile(join(name==='chora-spatial.zip'?skill:'../dist/m1',name),path);
 archives[name]=hash(await readFile(path));
}
// Source IDs are export slots. The owner allocates the actual application ID on installation.
const files=await build({appId:'app-33333333-3333-4333-8333-333333333333',
 agentId:'11111111-1111-4111-8111-111111111111',market:{domainId}});
const source=JSON.stringify(files);
await writeFile(join(folder,'application.source.json'),source);
await writeFile(join(folder,'binding.json'),JSON.stringify({domainId,archives,source:hash(source),fileHashes},null,2)+'\n');
console.log(folder);
