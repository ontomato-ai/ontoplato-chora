import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,realpath,rm,writeFile,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {backupWeb,checkSharing,verifySharing,verifyWeb,waitForWorkbench} from './workbench-release.mjs';

const origin='http://127.0.0.1:3000';
const expected={appId:'a',revision:2,entryAllowed:false};
const release={appId:'a',revision:2,entryId:'a/map',path:'/applications/a/map',
  standalone:'#/applications/a/map?standalone=1',version:'a'.repeat(64)};
const review={release,entryAllowed:false};

test('分享检查只复核本人，不请求开通，不暴露成员清单',async()=>{
  const calls=[];
  const api=async(path,options)=>{
    calls.push([path,options]);
    if(path.endsWith('/getCur'))return {data:{id:'me'}};
    if(path.endsWith('/sharing'))return {...release,me:'me',members:[{id:'other'}]};
    return review;
  };
  assert.deepEqual(await verifySharing(api,expected),{...release,entryAllowed:false});
  assert.deepEqual(calls.filter(([,options])=>options),[
    ['/api/app-builder/spatial/projects/a/sharing/review',{method:'POST',body:{subjectId:'me'}}]
  ]);
});

test('回退旧服务、目录修订变化和访问权限漂移均不得通过',()=>{
  assert.throws(()=>checkSharing(expected,release,{entryAllowed:false}),/未返回正式版本/);
  for(const key of Object.keys(release)){
    const changed={...release,[key]:'changed'};
    assert.throws(()=>checkSharing(expected,changed,review));
    assert.throws(()=>checkSharing(expected,release,{...review,release:changed}));
  }
  assert.throws(()=>checkSharing(expected,release,{...review,entryAllowed:true}),/权限/);
});

test('只在启动过渡状态重试，首页回落不能代表接口已经可用',async t=>{
  const pending=[new Response('',{status:502}),Response.json({},{status:401}),new Response('<html/>')];
  t.mock.method(globalThis,'fetch',async()=>pending.shift());
  assert.deepEqual(await waitForWorkbench(origin),[{status:502,json:false},{status:401,json:true}]);
  await assert.rejects(waitForWorkbench(origin),/登录校验/);
  await assert.rejects(waitForWorkbench('https://example.com'),/本机/);
});

async function fixture(t){
  const dir=await mkdtemp(join(await realpath(tmpdir()),'wb-release-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const root=join(dir,'deploy/frontend_data/.spatial-web');
  const preview=join(dir,'platform/apps/workbench/web/public');
  await Promise.all([mkdir(join(root,'assets'),{recursive:true}),mkdir(preview,{recursive:true})]);
  const index='<script src="./analysis-object-preview.js"></script><script src="./assets/main.js"></script>'+
    '<link href="./assets/app.css"><script src="./config.js"></script>';
  const live={'/':index,'/assets/main.js':'initial','/assets/app.css':'style','/analysis-object-preview.js':'preview'};
  await Promise.all([writeFile(join(root,'index.html'),index),writeFile(join(root,'assets/main.js'),'initial'),
    writeFile(join(root,'assets/app.css'),'style'),writeFile(join(root,'assets/old.js'),'old')]);
  t.mock.method(globalThis,'fetch',async url=>{
    const path=new URL(url).pathname;
    assert(Object.hasOwn(live,path));
    const mime=path==='/'?'text/html':path.endsWith('.css')?'text/css':'application/javascript';
    return new Response(live[path],{headers:{'content-type':mime}});
  });
  return {dir,root,preview,live};
}

test('备份包含单独挂载的对象预览脚本和旧标签页资源，实际入口混装时拒绝',async t=>{
  const {dir,root,preview,live}=await fixture(t);
  await assert.rejects(verifyWeb(origin,root),{code:'ENOENT'});
  await writeFile(join(preview,'analysis-object-preview.js'),'preview');
  const result=await backupWeb(origin,dir,dir);
  assert.equal(result.files,5);
  assert.equal(await readFile(join(dir,'web/assets/old.js'),'utf8'),'old');
  const initial=live['/assets/main.js'];
  live['/assets/main.js']='other';
  await assert.rejects(verifyWeb(origin,join(dir,'web')),/main.js/);
  live['/assets/main.js']=initial;
  live['/']='different';
  await assert.rejects(verifyWeb(origin,join(dir,'web')),/index.html/);
});

test('Web 备份拒绝符号链接',async t=>{
  const {dir,root}=await fixture(t);
  await symlink('main.js',join(root,'assets/ref.js'));
  await assert.rejects(backupWeb(origin,dir,dir),/非法工作台资源/);
});
