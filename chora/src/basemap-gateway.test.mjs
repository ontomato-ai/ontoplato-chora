import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {xyzConfig,gatewayHandler} from '../basemap-gateway.mjs';
const env={CHORA_XYZ_TEMPLATE:'https://example.org/city/{z}/{x}/{y}.png',CHORA_XYZ_BEARER:randomUUID(),CHORA_GATEWAY_SECRET:randomUUID()};
test('服务地址必须固定且不能携带查询参数',()=>{
 for(const t of ['http://example.org/{z}/{x}/{y}.png',env.CHORA_XYZ_TEMPLATE+'?q=1','https://{z}.example.org/{x}/{y}.png'])
   assert.throws(()=>xyzConfig({...env,CHORA_XYZ_TEMPLATE:t}));
});
test('回环 HTTP 验证网关凭据、范围、上游请求和返回类型',async()=>{
 const calls=[];
 const service=createServer(gatewayHandler(xyzConfig(env),async(url,opts)=>{
   calls.push(url);
   assert.equal(opts.redirect,'error');
   assert.ok(opts.headers.authorization==='Bearer '+env.CHORA_XYZ_BEARER);
   assert.deepEqual(Object.keys(opts.headers),['authorization']);
   return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':calls.length===1?'image/png':'text/html'}});
 }));
 service.listen(0,'127.0.0.1');
 await once(service,'listening');
 try{
   const url='http://127.0.0.1:'+service.address().port;
   const get=(path,headers={'x-chora-gateway':env.CHORA_GATEWAY_SECRET})=>fetch(url+path,{headers});
   assert.equal((await get('/tiles/1/1/0.png',{})).status,403);
   assert.equal((await get('/tiles/1/1/0.png?x=1')).status,404);
   assert.equal((await get('/tiles/1/2/0.png')).status,400);
   const ok=await get('/tiles/1/1/0.png');
   assert.equal(ok.status,200);
   assert.deepEqual([...new Uint8Array(await ok.arrayBuffer())],[1,2,3]);
   assert.deepEqual(calls,['https://example.org/city/1/1/0.png']);
   assert.equal((await get('/tiles/1/1/0.png')).status,502);
 }finally{service.close();service.closeAllConnections()}
});
