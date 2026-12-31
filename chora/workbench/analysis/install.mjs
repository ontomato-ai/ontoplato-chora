import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {origin,authenticate} from '../../platform/platform.mjs';
assert.equal(origin,'http://127.0.0.1:3000');
const name=process.argv.includes('--history')?'local-inspection-page':'local-analysis-page';
const api=await authenticate(null);
const bytes=await readFile(new URL('../../'+name+'.zip',import.meta.url));
async function upload(mode){
  const form=new FormData();
  form.set('mode',mode);
  form.set('archive',new Blob([bytes]),name+'.zip');
  return api('/api/component-packages/install',{method:'POST',body:form});
}
const checked=await upload('inspect');
assert.equal(checked.name,name);
const read=()=>api('/api/component-packages/'+name,{optional:true});
const before=await read();
console.log('检查完成',name,checked.version,'已安装版本',before?.version??'无');
if(process.argv.includes('--apply')&&checked.digest!==before?.digest){
  assert.equal((await upload('install')).digest,checked.digest);
  assert.equal((await read()).digest,checked.digest);
  console.log('已安装并回读',name,checked.version);
}
