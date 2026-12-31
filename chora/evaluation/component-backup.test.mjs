import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,realpath,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {assertUnchanged,backupInstalled} from './component-backup.mjs';

const sha=data=>createHash('sha256').update(data).digest('hex');
const name='local-analysis-page';
const installed={name,version:'1',digest:sha(JSON.stringify([['dist/page.mjs',sha('a')],['package.json',sha('{}')]]))};

async function setup(t){
  const root=await mkdtemp(join(await realpath(tmpdir()),'spatial-archive-'));
  t.after(()=>rm(root,{force:true,recursive:true}));
  const source=join(root,name,installed.digest);
  const dir=join(root,'out');
  await Promise.all([mkdir(join(source,'dist'),{recursive:true}),mkdir(dir)]);
  await Promise.all([writeFile(join(source,'package.json'),'{}'),writeFile(join(source,'dist/page.mjs'),'a')]);
  return {root,dir,name,source,installed};
}

test('回退包保留相对路径与字节，平台回读声明必须完整一致',async t=>{
  const setupFiles=await setup(t);
  const backup=await backupInstalled({...setupFiles,inspect:async bytes=>{
    assert.equal(execFileSync('unzip',['-p',join(setupFiles.dir,name+'.zip'),'dist/page.mjs']).toString(),'a');
    assert(bytes.length>0);
    return structuredClone(installed);
  }});
  assert.equal(backup.files,2);
  await assert.rejects(backupInstalled({...await setup(t),inspect:async()=>({...installed,entries:{}})}),/does not reproduce/);
});

test('丢失安装记录、内容篡改或符号链接在上传前拒绝',async t=>{
  const files=await setup(t);
  const run=overrides=>backupInstalled({...files,inspect:async()=>assert.fail(),...overrides});
  await assert.rejects(run({installed:null}),/Missing installed/);
  await writeFile(join(files.source,'dist/page.mjs'),'b');
  await assert.rejects(run(),/differ/);
  await symlink('package.json',join(files.source,'alias.json'));
  await assert.rejects(run(),/Unexpected asset/);
});

test('组件指针改动、卸载或候选包变更均须重新核对',()=>{
  const item={name,installedVersion:installed.version,installedDigest:installed.digest,zipSha256:'original'};
  assertUnchanged(item,installed,'original');
  for(const active of [null,{...installed,name:'other'},{...installed,digest:'other'},{...installed,version:'2'}])
    assert.throws(()=>assertUnchanged(item,active,'original'),/changed/);
  assert.throws(()=>assertUnchanged(item,installed,'changed'),/changed/);
});
