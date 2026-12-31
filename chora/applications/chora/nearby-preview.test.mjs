import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nearbyPreview} from './nearby-preview.mjs';
test('nearby cards can only transfer a pending authorized read once',async()=>{
 let n=0;
 const p=nearbyPreview(async()=>++n);
 const {signal}=new AbortController();
 p.approach();p.approach();
 assert.equal(await p.consume(signal),1);
 assert.equal(await p.consume(signal),2);
 p.approach();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(await p.consume(signal),4);
});
test('leaving or cancelling a card invalidates the speculative read, including permission failures',async()=>{
 let last;
 const p=nearbyPreview(async signal=>{last=signal;throw Error('denied')});
 p.approach();p.cancel();assert(last.aborted);
 p.approach();const c=new AbortController();
 const task=p.consume(c.signal);c.abort();
 await assert.rejects(task,{name:'AbortError'});
 assert(last.aborted);
 p.approach();await assert.rejects(p.consume(new AbortController().signal),/denied/);
});
