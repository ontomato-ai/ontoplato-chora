import assert from 'node:assert/strict';
import {domain,login} from '../m15/local.mjs';
const {api,domainId}=await domain('shop');
const path='/api/market/bundles/';
const catalog=await api(path+'catalog.json');
assert.equal(catalog.length,Number(process.argv[2]));
assert(catalog.every(r=>r.domainId===domainId));
const {api:other}=await domain('fresh');
const {domainId:east}=await domain('east');
const member=await login('chora15member',east);
for(const [name,client,file,expected] of [
 ['other domain',other,'catalog.json',404],
 ['member',member,'catalog.json',403],
 ['other domain ZIP',other,catalog.at(-1).file,404],
 ['member ZIP',member,catalog.at(-1).file,403],
 ['invalid name',api,'unlisted.txt',400]
]){
 await assert.rejects(client(path+file),e=>{console.log(name,e.status);return e.status===expected});
}
const listing=await other(path+'public/catalog.json');
assert.deepEqual(listing,catalog.map(({id,publisher,version,platformRange})=>({id,publisher,version,platformRange})));
console.log('public and private',listing.map(r=>r.version));
