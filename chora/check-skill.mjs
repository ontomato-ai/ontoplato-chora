import {execFileSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=await mkdtemp(join(tmpdir(),'check-chora-'));
try{
 execFileSync('unzip',['-q','../dist/m1/chora-spatial.zip','-d',folder]);
 execFileSync(process.execPath,['geo-agent/check-bundle.mjs',folder],{stdio:'inherit'});
}finally{await rm(folder,{recursive:true,force:true})}

// Exercise the private chat build with synthetic IDs, without contacting a site.
const temp=await mkdtemp(join(tmpdir(),'check-chora-private-'));
try{
 const {writeFile,readFile,readdir}=await import('node:fs/promises');
 const assert=(await import('node:assert/strict')).default;
 const record=join(temp,'project.json');
 const project={domain:'audit-source',owner:'fixture',appId:'app-33333333-3333-4333-8333-333333333333',agentId:'11111111-1111-4111-8111-111111111111'};
 await writeFile(record,JSON.stringify(project));
 const base=execFileSync(process.execPath,['geo-agent/build.mjs',project.domain],{
   env:{...process.env,CHORA_MAP_PROJECT:record},encoding:'utf8'}).trim();
 execFileSync('unzip',['-q',join(base,'chora-spatial.zip'),'-d',temp]);
 const skill=join(temp,'chora-spatial');
 assert.deepEqual((await readdir(skill)).sort(),['SKILL.md','catalog.json','geo.cjs','multi-map.json','official-assets.gz.b64','render.py','tiles.cjs']);
 assert.match(await readFile(join(skill,'SKILL.md'),'utf8'),/tiles\.cjs design/);
 execFileSync(process.execPath,['--check',join(skill,'tiles.cjs')]);
 console.log('Private Skill fixture: seven files, tile guide and syntax verified');
}finally{await rm(temp,{recursive:true,force:true})}
