import assert from 'node:assert/strict';
import {test} from 'node:test';
import {directoryImageStore} from './directory-image-store.mjs';

const ref='draft-'+'a'.repeat(32);
const png=value=>'data:image/png;base64,'+value;
const image=(revision,value)=>({revision,image:png(value),label:''});

function service(){
  const records=new Map();
  let version=0;
  const error=status=>Object.assign(Error(),{status});
  return {
    async readFile(path){
      const row=records.get(path);
      if(!row)throw error(404);
      return {metadata:{revision:row.version,mime:'application/json'},data:new Blob([row.text])};
    },
    async writeFile(path,text,condition){
      const prior=records.get(path);
      if(prior?condition.ifMatch!==prior.version:condition.ifNoneMatch!=='*')throw error(412);
      records.set(path,{version:String(++version),text});
    },
    async remove(path){records.delete(path)}
  };
}

test('目录只读取当前已保存版本，另一个客户端可直接读取新版',async()=>{
  const files=service(),owner=directoryImageStore(files),other=directoryImageStore(files);
  assert.equal(await other.get(ref,1),null);
  await owner.put(ref,image(1,'AAAA'));
  assert.equal((await other.get(ref,1)).image,png('AAAA'));
  await owner.put(ref,image(2,'BBBB'));
  assert.equal(await other.get(ref,1),null);
  assert.equal((await other.get(ref,2)).image,png('BBBB'));
  await owner.remove(ref);
  assert.equal(await other.get(ref,2),null);
});

test('存储竞争和迟到的旧版生成不能覆盖新版',async()=>{
  const files=service(),owner=directoryImageStore(files),other=directoryImageStore(files);
  await Promise.all([owner.put(ref,image(2,'BBBB')),other.put(ref,image(3,'CCCC'))]);
  await owner.put(ref,image(1,'AAAA'));
  assert.equal((await other.get(ref,3)).image,png('CCCC'));
  assert.equal(await owner.get(ref,2),null);
});

test('同版实景截图替换旧分布图，迟到的分布图和旧版截图不能覆盖',async()=>{
  const store=directoryImageStore(service());
  const shot={revision:2,image:'data:image/jpeg;base64,QUJD',label:'首屏样本'};
  await store.put(ref,image(2,'AAAA'));
  await store.put(ref,shot);
  await store.put(ref,image(2,'BBBB'));
  assert.deepEqual(await store.get(ref,2),{...shot,ref});
  await store.put(ref,image(3,'CCCC'));
  await store.put(ref,shot);
  assert.equal((await store.get(ref,3)).image,png('CCCC'));
});

test('同版旧 JPEG 可升级为完整布局，迟到的地图截图不能覆盖完整布局',async()=>{
  const store=directoryImageStore(service());
  const old={revision:2,image:'data:image/jpeg;base64,QUJD',label:''};
  const full={...old,image:'data:image/jpeg;base64,AAAA',layoutVersion:2};
  await store.put(ref,old);
  assert.equal((await store.get(ref,2)).image,old.image);
  await store.put(ref,full);
  await store.put(ref,old);
  assert.deepEqual(await store.get(ref,2),{...full,ref});
});
test('同版完整图可升级，旧客户端不能在当前实现中回写低版本截图',async()=>{
 const store=directoryImageStore(service());
 const full={revision:3,image:'data:image/jpeg;base64,QUJD',label:'',layoutVersion:2};
 const latest={...full,image:'data:image/jpeg;base64,AAAA',layoutVersion:3};
 await store.put(ref,full);await store.put(ref,latest);await store.put(ref,full);
 assert.deepEqual(await store.get(ref,3),{...latest,ref});
});

test('目录只在文件存在时读取或删除，分页错误不能作为缺失',async()=>{
 const files=service();
 let reads=0,lists=0;
 const store=directoryImageStore({...files,async listFiles(){lists++;return {entries:[]}},
   async readFile(){reads++;throw Error('无效探测')},async remove(){throw Error('无效删除')}});
 assert.deepEqual(await Promise.all([store.get(ref,1),store.get(ref,2)]),[null,null]);
 assert.equal(lists,1);
 await store.remove(ref);
 assert.equal(reads,0);
 const denied=directoryImageStore({async listFiles(){throw Object.assign(Error(),{status:403})}});
 await assert.rejects(denied.get(ref,1),{status:403});
});
