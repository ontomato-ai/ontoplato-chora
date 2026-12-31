import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {regionKeys} from './detail-region.mjs';
import {readRegion,useRegion,detailTile} from './detail-cache.mjs';
const bounds=[-1,1,-0.5,2];
function file(tiles={'1/0/0':'GgA='}){
 const body=JSON.stringify({format:'openfreemap-xyz-1',bounds,min:1,max:1,tiles});
 return new Blob([createHash('sha256').update(body).digest('hex'),'\n',body]);
}
test('region XYZ bounds and quotas',()=>{
 assert.deepEqual(regionKeys(bounds,1,1),['1/0/0']);
 assert.deepEqual(regionKeys([0,-2,1,-1],1,1),['1/1/1']);
 for(const args of [[[170,1,-170,2],1,2],[[-180,-85,180,85],1,14],[bounds,2,15],[bounds,-1,1],[bounds,2,1]])assert.throws(()=>regionKeys(...args));
});
test('only complete intact local packs',async()=>{
 for(const f of [file({}),file({'1/0/0':'http://x'}),new Blob([file(),'!']),file({'1/0/0':'','1/0/1':''})])await assert.rejects(readRegion(f));
});
test('per-map tile handles are revocable and copied on demand',async()=>{
 let calls=0;
 const lib={addProtocol(){calls++}},pack=await readRegion(file());
 const a=useRegion(lib,pack),b=useRegion(lib,pack);
 const get=r=>detailTile({url:r.source.tiles[0].split('{')[0]+'1/0/0'},new AbortController());
 assert.equal(calls,1);
 assert.notEqual((await get(a)).data,(await get(a)).data);
 a.dispose();await assert.rejects(get(a));
 assert.equal((await get(b)).data.byteLength,2);b.dispose();
});
