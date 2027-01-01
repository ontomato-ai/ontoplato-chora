import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {settings} from './instance.mjs';
const pin=generateKeyPairSync('ed25519').publicKey.export({format:'der',type:'spki'}).toString('base64');
test('授权绑定可用不同站点、端口和代理路径',()=>{
 for(const origin of ['http://127.0.0.1:42123','https://maps.example.org']){
   const endpoint=origin+'/auth/scenes';
   assert.deepEqual(JSON.parse(Buffer.from(settings(origin,endpoint,pin),'base64')),{origin,endpoint,pin});
 }
});
test('授权绑定拒绝明文远端、凭据、查询参数、混合内容和无效公钥',()=>{
 const origin='https://maps.example.org';
 for(const endpoint of ['http://other.example.org/scenes','https://a@host/scenes',origin+'/scenes?q=1','http://127.0.0.1/scenes'])
   assert.throws(()=>settings(origin,endpoint,pin));
 assert.throws(()=>settings(origin,origin+'/scenes','invalid'));
});
