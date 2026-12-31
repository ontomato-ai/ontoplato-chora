// Compare two private, trusted deliveries for the same domain without printing site data.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {validate,same,sha256} from '../../../chora/plugin/plan.mjs';

const {unzipSync}=createRequire(new URL('../../../chora/package.json',import.meta.url))('fflate');
const json=bytes=>JSON.parse(Buffer.from(bytes));
const folder=process.argv[2];
const catalog=json(readFileSync(join(folder,'catalog.json')));
validate(catalog,catalog[0].domainId);
async function inspect(version){
 const row=catalog.find(r=>r.version===version);
 assert(row,'missing version');
 const {file,sha256:sum,...manifest}=row;
 const bytes=readFileSync(join(folder,file));
 assert(await sha256(bytes)===sum,'archive mismatch');
 const files=unzipSync(bytes);
 assert(same(json(files['plugin.json']),manifest),'manifest mismatch');
 const contents=[];
 for(const p of row.products){
   assert(await sha256(files[p.file])===p.sha256,'product mismatch');
   const payload=unzipSync(files[p.file]);
   const keys=Object.keys(payload).filter(k=>/(^|\/)ontoplato-market\.json$/.test(k));
   assert.equal(keys.length,1);
   const m=json(payload[keys[0]]);
   assert(m.id===p.id&&m.version===p.version&&m.checksum===p.checksum,'market identity mismatch');
   delete payload[keys[0]];
   if(p.kind==='application'){
     const inputs=m.inputs.filter(i=>i.type==='package');
     assert.equal(inputs.length,4);
     for(const dep of row.products.slice(1)){
       const range=inputs.find(i=>i.id===dep.id)?.versionRange;
       assert(range?.split(' || ').includes(dep.version),'dependency range mismatch');
       console.log(version,dep.file,range);
     }
   }
   contents.push(payload);
 }
 return {contents,products:row.products};
}
const a=await inspect('1.2.2'),b=await inspect('1.2.3');
for(const [i,p] of a.products.entries()){
 const q=b.products[i],left=a.contents[i],right=b.contents[i];
 const changed=[...new Set([...Object.keys(left),...Object.keys(right)])]
   .filter(k=>!left[k]||!right[k]||!Buffer.from(left[k]).equals(right[k]));
 console.log(p.file,p.version,q.version,p.checksum.slice(7,19),q.checksum.slice(7,19),'changed files',changed.length);
}
