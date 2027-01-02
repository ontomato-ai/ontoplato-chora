import test from 'node:test';
import assert from 'node:assert/strict';
import {satellite,imageryURL} from './globe/satellite.mjs';

test('satellite protocol limits requests to public tile coordinates and respects cancellation',async()=>{
 for(const url of ['https://other.invalid',imageryURL+'2/4/0',imageryURL+'2/1/1?user=x',imageryURL+'19/2/3'])
   await assert.rejects(satellite({url},new AbortController()),/卫星瓦片/);
 const controller=new AbortController();
 controller.abort();
 await assert.rejects(satellite({url:imageryURL+'3/1/1'},controller),{name:'AbortError'});
});

test('satellite cache reuses fresh public data, expires entries and skips private responses',async t=>{
 const rows=new Map();
 const cache={match:async k=>rows.get(k)?.clone(),put:async(k,v)=>rows.set(k,v),
   keys:async()=>[...rows.keys()],delete:async k=>rows.delete(k)};
 const prior=globalThis.caches;
 globalThis.caches={open:async()=>cache};
 t.after(()=>{if(prior)globalThis.caches=prior;else delete globalThis.caches});
 let policy='max-age=300';
 const network=t.mock.method(globalThis,'fetch',async(url,init)=>{
   assert.equal(init.credentials,'omit');
   assert.ok(url.startsWith('https://server.arcgisonline.com/'));
   return new Response(new Uint8Array([1,2]),{headers:{'content-type':'image/jpeg','cache-control':policy}});
 });
 const read=()=>satellite({url:imageryURL+'3/1/1'},new AbortController());
 const first=await read();
 assert.deepEqual((await read()).data,first.data);
 assert.equal(network.mock.callCount(),1);
 for(const row of rows.values())row.headers.set('X-Chora-Expires','1');
 for(policy of ['no-store','private, max-age=300','no-cache','max-age=0']){
   await read();
   assert.equal(rows.size,0);
 }
 assert.equal(network.mock.callCount(),5);
});
