import test from 'node:test';
import assert from 'node:assert/strict';
import {connectWithApiKey} from '../../portable/connection.mjs';
import {sweepSessionThumbnails} from './session-thumbnail-cleanup.mjs';

const appId='app-cleanup-test';
const session='12345678-aaaa-4aaa-8888-123456789000';
const live='12345678-aaaa-4aaa-8888-123456789001';
const root='chora-conversation-images-v1/';
const run='12345678-bbbb-4bbb-8888-123456789000';
const prefix=root+session+'/'+run+'/12345678-aaa/';
const path=prefix+'a'.repeat(64)+'.json';
const revision='12345678-cccc-4ccc-8888-123456789000';
const error=(status,reason)=>Object.assign(Error(),{status,reason});
const dir=path=>({path,type:'directory'});

function fixture({status=404,reason='NOT_FOUND',removeError}={}){
  const removed=[];
  const api=async (pathAndQuery,options)=>{
    if(pathAndQuery==='/api/assistant/sessions/'+session)throw error(status,reason);
    if(pathAndQuery==='/api/assistant/sessions/'+live)return {};
    if(options?.method==='POST'){
      assert.equal(pathAndQuery,'/api/application-files/'+appId+'/remove?use=workbench');
      removed.push(options.body);
      if(removeError)throw removeError;
      return;
    }
    const {searchParams}=new URL(pathAndQuery,'https://example.test');
    const key=searchParams.get('prefix');
    if(key===root)return {entries:[dir(root+live+'/'),dir(root+session+'/'),dir('chora-directory-images-v1/')]};
    if(key===root+session+'/')return {entries:[dir(key+run+'/')]};
    if(key===root+session+'/'+run+'/')return {entries:[dir(prefix)]};
    if(key===prefix)return {entries:[{path,revision,mime:'application/json',type:'file'},
      {path:'chora-directory-images-v1/other.json',revision,mime:'application/json',type:'file'}]};
    assert.fail(key);
  };
  return {api,removed};
}

test('清理已明确删除的会话缩略图，保留可读会话和其他文件',async()=>{
  const {api,removed}=fixture();
  assert.deepEqual(await sweepSessionThumbnails(api,{appId}),{checked:2,removed:1,conflicts:0,failures:0});
  assert.deepEqual(removed,[{path,ifMatch:revision}]);
});

test('拒读、无明确错误码及文件修订冲突均不覆盖文件',async()=>{
  for(const [status,reason] of [[403,'FORBIDDEN'],[404,'CHECK_RESPONSE']]){
    const {api,removed}=fixture({status,reason});
    assert.equal((await sweepSessionThumbnails(api,{appId,session})).failures,1);
    assert.deepEqual(removed,[]);
  }
  const {api}=fixture({removeError:error(412,'FILE_REVISION_CONFLICT')});
  assert.deepEqual(await sweepSessionThumbnails(api,{appId,session}),{checked:1,removed:0,conflicts:1,failures:0});
});
test('无人值守连接在写入前核对业务域和账号，并接受应用文件删除的空回执',async t=>{
  const origin='https://example.test';
  const fetch=t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(new URL(url).origin,origin);
    assert.equal(options.redirect,'error');
    assert.equal(options.headers['X-API-Key'],'demo-test-credential');
    if(url.endsWith('/getCur'))return Response.json({data:{id:'owner',loginCode:'owner-login',domainId:'domain'}});
    assert.equal(url,origin+'/api/application-files/'+appId+'/remove?use=workbench');
    assert.equal(options.method,'POST');
    return new Response(null,{status:204});
  });
  await assert.rejects(connectWithApiKey(origin,'owner-login','wrong-domain','demo-test-credential'),/业务域不匹配/);
  assert.equal(fetch.mock.callCount(),1);
  const {api}=await connectWithApiKey(origin,'owner-login','domain','demo-test-credential');
  assert.equal(await api('/api/application-files/'+appId+'/remove?use=workbench',{method:'POST'}),null);
  assert.equal(fetch.mock.callCount(),3);
});
