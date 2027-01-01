import {test} from 'node:test';
import assert from 'node:assert/strict';
import {syncedConversationImages,roundReader} from './conversation-image-sync.mjs';

const suffix='12345678-abc';
const preview={ref:'session.run.'+suffix+'.'+'a'.repeat(64),title:'望京需求网格',image:'data:image/jpeg;base64,AAAA'};
const blank={get:async()=>null,put:async()=>{},clearSession:async()=>{},close(){}};
const missing=()=>Object.assign(Error(),{status:404});
const unexpected=(stage,error)=>assert.fail(stage+' '+error.status);

function storage(){
  const objects=new Map();
  return {
    objects,
    async writeFile(path,payload,condition){
      assert.deepEqual(condition,{ifNoneMatch:'*'});
      if(objects.has(path))throw Object.assign(Error(),{status:412});
      objects.set(path,payload);
    },
    async readFile(path){
      if(!objects.has(path))throw missing();
      return {data:new Blob([objects.get(path)]),metadata:{mime:'application/json'}};
    },
    async listFiles({prefix}){
      return {entries:[...objects.keys()].filter(path=>path.startsWith(prefix)).map(path=>({path,type:'file'})),nextCursor:null};
    },
    async remove(path,options){
      assert.deepEqual(options,{recursive:true});
      for(const key of objects.keys())if(key.startsWith(path+'/'))objects.delete(key);
    }
  };
}

test('新截图服务端只写一次，另一实例按原摘要或唯一附件后缀读取',async()=>{
  const files=storage();
  const first=syncedConversationImages(blank,files,unexpected);
  const other=syncedConversationImages(blank,files,unexpected);
  await Promise.all([first.put(preview),other.put(preview)]);
  assert.equal(files.objects.size,1);
  assert.deepEqual(await other.get('session','run',{ref:preview.ref}),preview);
  assert.deepEqual(await other.get('session','run',{suffix}),preview);
  assert.equal(await other.get('other','run',{ref:preview.ref}),null);
  await first.put({...preview,ref:preview.ref.replace(/a{64}$/,'b'.repeat(64))});
  assert.equal(await other.get('session','run',{suffix}),null);
});

test('旧本地截图迁移不需重画，删除会话后不再重复上传',async()=>{
  const files=storage();
  const local={...blank,get:async()=>preview};
  const first=syncedConversationImages(local,files,unexpected);
  assert.deepEqual(await first.get('session','run',{ref:preview.ref}),preview);
  assert.equal(files.objects.size,1);
  await first.clearSession('session');
  assert.equal(await first.get('session','run',{ref:preview.ref}),null);
  await first.put(preview);
  assert.equal(files.objects.size,0);
});

test('纯分析会话没有截图目录，跳过递归删除',async()=>{
  const files=storage();
  files.remove=async()=>assert.fail('unnecessary deletion');
  await syncedConversationImages(blank,files,unexpected).clearSession('empty');
});

test('只按同一附件的旧记录版本条件更新完整布局',async()=>{
  for(const old of [preview,{...preview,layoutVersion:2},{...preview,ref:preview.ref.replace('session','other')}]){
    const writes=[];
    const files={
      async readFile(){return {data:new Blob([JSON.stringify(old)]),metadata:{mime:'application/json',revision:7}}},
      async writeFile(path,data,condition){
        if(condition.ifNoneMatch)throw Object.assign(Error(),{status:412});
        writes.push([condition,JSON.parse(data)]);
      }
    };
    const full={...preview,image:'data:image/jpeg;base64,BBBB',layoutVersion:2};
    await syncedConversationImages(blank,files,unexpected).put(full);
    assert.deepEqual(writes,old===preview?[[{ifMatch:7},full]]:[]);
  }
});

test('同一业务附件的 v2 缓存按条件更新为 v3，拒绝回退',async()=>{
  for(const [existing,incoming] of [[2,3],[3,2],[3,3]]){
    const writes=[];
    const files={
      async readFile(){
        const data=new Blob([JSON.stringify({...preview,layoutVersion:existing})]);
        return {data,metadata:{mime:'application/json',revision:8}};
      },
      async writeFile(path,data,condition){
        if(condition.ifNoneMatch)throw Object.assign(Error(),{status:412});
        writes.push([condition,JSON.parse(data).layoutVersion]);
      }
    };
    await syncedConversationImages(blank,files,unexpected).put({...preview,layoutVersion:incoming});
    assert.deepEqual(writes,incoming>existing?[[{ifMatch:8},incoming]]:[]);
  }
});

test('多轮修改缩略图独立存取、校对摘要、回填本地并随会话清理',async()=>{
  const files=storage();
  const localMap=new Map();
  const local={
    ...blank,
    async getRound(session,stepId,digest){return localMap.get(session+':'+stepId+':'+digest)??null},
    async putRound(item){localMap.set(item.session+':'+item.stepId+':'+item.digest,item)},
    async clearSession(session){for(const k of localMap.keys())if(k.startsWith(session+':'))localMap.delete(k)}
  };
  const digest='c'.repeat(64);
  const round={session:'session',stepId:'step-1',digest,image:'data:image/jpeg;base64,CCCC',layoutVersion:3};
  const writer=syncedConversationImages(blank,files,unexpected);
  const reader=syncedConversationImages(local,files,unexpected);
  await writer.put(preview);
  await writer.putRound(round);
  assert.equal(files.objects.size,2);
  // 首轮缩略图与多轮缩略图互不覆盖
  assert.deepEqual(await reader.get('session','run',{ref:preview.ref}),preview);
  assert.deepEqual(await reader.getRound('session','step-1',digest),round);
  // 命中远端后自动回填本地缓存
  assert.deepEqual(localMap.get('session:step-1:'+digest),round);
  // 摘要不匹配或跨会话拒绝命中
  assert.equal(await reader.getRound('session','step-1','d'.repeat(64)),null);
  assert.equal(await reader.getRound('other','step-1',digest),null);
  // 删除会话时首轮与多轮缩略图一并清除
  await writer.clearSession('session');
  assert.equal(files.objects.size,0);
  await writer.putRound(round);
  assert.equal(files.objects.size,0);
});

test('历史只读入口只合并在途读取，拒绝跨轮次、失效与取消结果',async()=>{
  const life=new AbortController(),digest='c'.repeat(64);
  const item={session:'visit',stepId:'step-1',digest,image:'data:image/jpeg;base64,CCCC'};
  let reads=0;
  const files={async readFile(){
    reads++;
    return {metadata:{mime:'application/json'},data:new Blob([JSON.stringify(item)])};
  }};
  const reader=roundReader(files,life.signal,unexpected);
  assert.deepEqual(Object.keys(reader),['getRound']);
  const read=()=>reader.getRound('visit','step-1',digest);
  assert.deepEqual(await Promise.all([read(),read()]),[item,item]);
  assert.equal(reads,1);
  assert.deepEqual(await read(),item);
  assert.equal(reads,2);
  assert.equal(await reader.getRound('visit','other',digest),null);
  assert.equal(await reader.getRound('visit','step-1','b'.repeat(64)),null);
  assert.equal(await reader.getRound('../visit','step-1',digest),null);
  const pending=read();
  life.abort();
  assert.equal(await pending,null);
  assert.equal(await read(),null);
  assert.equal(reads,5);
});
