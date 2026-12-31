import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {bundle} from './applications/chora/package.mjs';
import {bundleHistory} from './applications/chora/history-package.mjs';
import {build} from './applications/chora/build.mjs';

if(process.env.CHORA_MAP_PROJECT)throw Error('通用包禁止携带站点登记，请单独构建私有 Skill。');
const dir=resolve('../dist/m1');
await mkdir(dir,{recursive:true});
const viewer=execFileSync(process.execPath,['portable/build.mjs'],{encoding:'utf8'}).trim();
const inputs={
 'chora-history.zip':await bundleHistory(dir),
 'chora-workspace.zip':await bundle(dir),
 'chora-editor.zip':join(viewer,'chora-editor.zip'),
 'chora-spatial.zip':join(viewer,'chora-spatial.zip')
};
const hashes={};
for(const [name,file] of Object.entries(inputs)){
 const path=join(dir,name);
 await copyFile(file,path);
 execFileSync('unzip',['-tq',path]);
 hashes[name]=createHash('sha256').update(await readFile(path)).digest('hex');
}
const files=await build({appId:'app-33333333-3333-4333-8333-333333333333',
 agentId:'11111111-1111-4111-8111-111111111111',market:{domainId:'audit-source'}});
await writeFile(join(dir,'application.fixture.json'),JSON.stringify(files));
await writeFile(join(dir,'sha256.json'),JSON.stringify(hashes,null,2)+'\n');
console.log(dir);
