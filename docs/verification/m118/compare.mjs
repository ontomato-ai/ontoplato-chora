// Compare trusted private deliveries without printing domain identifiers or payloads.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {ensure,validate} from '../../../chora/plugin/plan.mjs';
import {readDelivery,dependencies} from '../../../chora/plugin/archive.mjs';

const [folder,from='1.2.2',to='1.2.3']=process.argv.slice(2);
ensure(folder,'请指定可信私有目录');
const catalog=JSON.parse(readFileSync(join(folder,'catalog.json')));
validate(catalog,catalog[0]?.domainId);
ensure(catalog[0].publisher==='ontomato-ai','发布者不符');
function inspect(version){
 const row=catalog.find(r=>r.version===version);
 ensure(row,'目录缺少指定版本');
 const archive=readDelivery(folder,row);
 const inputs=archive.products[0].meta.inputs;
 for(const p of row.products.slice(1)){
   console.log(version,p.file,inputs.find(i=>i.id===p.id).versionRange);
 }
 return archive;
}
const a=inspect(from),b=inspect(to);
ensure(b.row.previous===from,'按相邻版本从旧到新比较');
dependencies(b.products[0].meta,a.row.products);
for(const [i,p] of a.row.products.entries()){
 const q=b.row.products[i],left=a.products[i].body,right=b.products[i].body;
 const changed=[...new Set([...Object.keys(left),...Object.keys(right)])]
   .filter(k=>!left[k]||!right[k]||!Buffer.from(left[k]).equals(right[k]));
 console.log(p.file,p.version,q.version,p.checksum.slice(7,19),q.checksum.slice(7,19),'changed files',changed.length,
   p.version===q.version?'retain':'replace in place');
}
console.log('agent.md',a.prompt===b.prompt?'unchanged':'changed');
