import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFile,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {archiveName,checkComponentGroups,groupedBuild} from './component-purpose.mjs';
import {components,standardComponents} from '../portable/registration.mjs';

test('主包版本与锁文件同步，编辑器默认声明保留地图分组',async()=>{
  const [project,manifest,lock]=await Promise.all(['package.json','package/package.json','package-lock.json']
    .map(async file=>JSON.parse(await readFile(new URL('../'+file,import.meta.url),'utf8'))));
  assert.equal(manifest.version,project.version);
  assert.equal(lock.version,project.version);
  assert.equal(lock.packages[''].version,project.version);
  assert.deepEqual(components,standardComponents.map(c=>({...c,group:'地图'})));
});

test('主包默认保留所有地图分组，旧 SDK 包单独生成，错误声明不能覆盖已打好的包',async t=>{
  const root=await mkdtemp(join(tmpdir(),'chora-purpose-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(join(root,'package'));
  await Promise.all(['package.py','package/package.json','package/components.json'].map(name=>
    copyFile(new URL('../'+name,import.meta.url),join(root,name))));
  const source=join(root,'package/components.json');
  const items=JSON.parse(await readFile(source,'utf8'));
  const build=(...args)=>execFileSync('python3',['package.py',...args],{cwd:root,stdio:'pipe',timeout:10000});
  const inspect=grouped=>JSON.parse(execFileSync('unzip',['-p',archiveName('chora',grouped),'components.json'],
    {cwd:root,timeout:10000}));
  build();
  build('--strict-sdk');
  const release=inspect(true);
  assert.deepEqual(release,items);
  assert.ok(release.length&&release.every(item=>item.group==='地图'));
  assert.deepEqual(inspect(false),items.map(({group,...rest})=>rest));
  for(const group of [undefined,'chart','地理']){
    await writeFile(source,JSON.stringify([...items.slice(1),{...items[0],group}]));
    assert.throws(()=>build(),/用途分组/);
    assert.deepEqual(inspect(true),release);
  }
});

test('已分组的部署拒绝无分组兼容包，默认模式拒绝漏填、混用及回退',()=>{
  const legacy=[{componentId:'chora:ChoraTable'}];
  const current=[{...legacy[0],group:'地图'}];
  const mixed=[...current,{componentId:'chora:ChoraPie',group:'chart'}];
  for(const args of [[],['--map-group']]){
    const grouped=groupedBuild(args);
    checkComponentGroups(current,grouped,{components:legacy});
    for(const bad of [[],legacy,mixed])assert.throws(()=>checkComponentGroups(bad,grouped),/用途分组/);
  }
  const strict=groupedBuild(['--strict-sdk']);
  checkComponentGroups(legacy,strict,{components:legacy});
  for(const components of [current,mixed,[],undefined]){
    assert.throws(()=>checkComponentGroups(legacy,strict,{components}),/不能覆盖/);
  }
  assert.throws(()=>groupedBuild(['--map-group','--strict-sdk']),/不能同时/);
});
