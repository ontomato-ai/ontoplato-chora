import assert from 'node:assert/strict';
import {domain,login} from '../m15/local.mjs';
const {api,domainId}=await domain('shop');
const path='/api/market/bundles/';
const catalog=await api(path+'catalog.json');
assert.equal(catalog.length,2);
assert(catalog.every(r=>r.domainId===domainId));
const {api:other}=await domain('fresh');
const {domainId:east}=await domain('east');
const member=await login('chora15member',east);
for(const [name,client,file,expected] of [
 ['other domain',other,'catalog.json',404],
 ['member',member,'catalog.json',403],
 ['invalid name',api,'unlisted.txt',400]
]){
 await assert.rejects(client(path+file),e=>{console.log(name,e.status);return e.status===expected});
}
