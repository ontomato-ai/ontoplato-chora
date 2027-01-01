import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateChain,dependencies,payloadHash,checkOfflineComponents} from './archive.mjs';
import {zipSync} from 'fflate';

test('市场内容摘要按 UTF-8 字节排序并编码路径与内容长度',()=>{
 const files={'二':Buffer.from('B'),a:Buffer.from('A')};
 assert.equal(payloadHash(files),'sha256:94178e120f9541fcd34ee1260b94a3c99c8c1c371f05c7be9a51e2735397f79f');
 assert.notEqual(payloadHash({ab:Buffer.from('c')}),payloadHash({a:Buffer.from('bc')}));
});

test('候选链独立于后续开发版本，同版本不同坐标拒绝',()=>{
 const prior={version:'1.2.2'};
 const locked=candidateChain([prior]).at(-1);
 assert.deepEqual(locked,{version:'1.2.3',history:'1.0.11',editor:'2.18.4',workspace:'1.46.251',spatial:'1.2.3'});
 const all=[prior,locked,{version:'1.2.4'}];
 assert.deepEqual(candidateChain(all),[prior,locked]);
 assert.equal(all.length,3);
 assert.throws(()=>candidateChain([]),/前驱/);
 assert.throws(()=>candidateChain([prior,{...locked,editor:'2.18.5'}]),/不一致/);
});

test('新应用必须分别接受两端四项依赖，拒绝遗漏或相似版本号',()=>{
 const products=['app','history','editor','workspace','spatial'].map(id=>({id,version:'1.2.3'}));
 const inputs=products.slice(1).map(({id})=>({id,type:'package',versionRange:'1.2.2 || 1.2.3'}));
 inputs.push({inputType:'AGENT'});
 dependencies({inputs},products);
 dependencies({inputs},products.map(p=>({...p,version:'1.2.2'})));
 inputs[0].versionRange='1.2.30';
 assert.throws(()=>dependencies({inputs},products),/不接受/);
 assert.throws(()=>dependencies({inputs:inputs.slice(1)},products),/不完整/);
});

test('同版本离线包的三个组件分别按内容比对',()=>{
 const files=Object.fromEntries(['history','editor','workspace'].map(k=>['chora-'+k+'.zip',zipSync({file:Buffer.from('changed')})]));
 assert.throws(()=>checkOfflineComponents('1.2.3',files),/chora-history, chora-editor, chora-workspace/);
});
