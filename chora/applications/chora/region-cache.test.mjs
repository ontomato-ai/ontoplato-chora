import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {encodeRegion,decodeRegion,checksum} from './regions/binary.mjs';
import {regionStore,validatePack} from './regions/store.mjs';
import {useRegion,detailTile} from '../../src/detail-cache.mjs';
import {restoreBackup,checkBackup} from './demo-backup.mjs';

const spec={bounds:[-1,1,-0.5,2],min:1,max:1};
const answer={tiles:{'1/0/0':gzipSync('map').toString('base64')},version:'20261227_1',bytes:3};
const actor={domainId:'a',id:'1'};
test('server region binary validates rectangle, size and tile index before decoding',async()=>{
 const blob=await encodeRegion(validatePack(spec,answer));
 const pack=await decodeRegion(blob,spec);
 const region=useRegion({addProtocol(){}},pack);
 const url=region.source.tiles[0].replace('{z}/{x}/{y}','1/0/0');
 const {data}=await detailTile({url},new AbortController());
 assert.equal(new TextDecoder().decode(data),'map');
 region.dispose();
 await assert.rejects(decodeRegion(blob.slice(0,-1),spec));
 await assert.rejects(decodeRegion(blob,{...spec,max:2}));
 assert.throws(()=>validatePack(spec,{...answer,tiles:{}}));
});
test('only matching private files, current revision and digest can be opened',async()=>{
 let owner=actor,path;
 const data=await encodeRegion(validatePack(spec,answer));
 const files={listFiles:async({prefix})=>{path=prefix+await checksum(data)+'_100_1_1_-1_1_-0.5_2.bin';return {entries:[{path,revision:'a'}]}},
   readFile:async()=>({metadata:{revision:'a'},data})};
 const store=regionStore(files,()=>async()=>({data:owner}),()=>actor);
 const [row]=await store.list();
 assert.equal((await store.open(row)).max,1);
 await assert.rejects(store.open({...row,revision:'b'}));
 await assert.rejects(store.open({...row,id:'b'}));
 owner={...actor,id:'2'};
 await assert.rejects(store.open(row));
 store.dispose();
});
test('backup rejects identity changes, filtered access and malformed revisions',async()=>{
 const api=async path=>({data:path.endsWith('getCur')?actor:{effectiveDataPermission:{fullData:true,requiredRowPermissions:{}}}});
 await assert.rejects(checkBackup(api,{...actor,domainId:'other'}));
 await assert.rejects(checkBackup(async()=>({data:actor}),actor));
 await assert.rejects(restoreBackup(api,{},actor,{path:'other/1'}));
});
