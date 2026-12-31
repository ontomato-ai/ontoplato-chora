// Local filesystem publication only. A public listing never includes tenant assets.
import {mkdirSync,readFileSync,writeFileSync,linkSync,renameSync,unlinkSync,rmdirSync,existsSync,chmodSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {unzipSync,strFromU8} from 'fflate';
import {ensure,same,validate} from './plan.mjs';
import {pathToFileURL} from 'node:url';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const read=file=>JSON.parse(readFileSync(file,'utf8'));
function atomic(file,bytes,immutable=false){
 const tmp=file+'.'+randomUUID();
 writeFileSync(tmp,bytes,{flag:'wx'});
 try{
   chmodSync(tmp,0o644);
   if(immutable)linkSync(tmp,file);
   else renameSync(tmp,file);
 }finally{if(existsSync(tmp))unlinkSync(tmp)}
}
function archive(dir,row){
 const bytes=readFileSync(join(dir,row.file));
 ensure(hash(bytes)===row.sha256,'交付包摘要不匹配');
 const contents=unzipSync(bytes);
 const {file,sha256,...manifest}=row;
 ensure(same(JSON.parse(strFromU8(contents['plugin.json'])),manifest),'清单不符');
 for(const p of row.products)ensure(hash(contents[p.file])===p.sha256,'子包摘要不符');
 return bytes;
}
export function publish(channel,input,root,domain){
 ensure(['private','public'].includes(channel)&&/^[a-zA-Z0-9_-]+$/.test(domain??''),'指定来源和目标域');
 const list=read(join(input,'catalog.json'));
 validate(list,domain);
 const {publisher,platformRange,releases}=read(new URL('versions.json',import.meta.url));
 const dir=channel==='private'?join(root,channel,domain):join(root,channel);
 for(const r of list){
   const lock=releases.find(v=>v.version===r.version);
   ensure(lock&&publisher===r.publisher&&platformRange===r.platformRange&&
     same(r.products.map(p=>p.version),[lock.version,lock.history,lock.editor,lock.workspace,lock.spatial]),'未登记的发布版本');
   archive(input,r);
 }
 const entries=channel==='private'?list:list.map(({id,publisher,version,platformRange})=>({id,publisher,version,platformRange}));
 mkdirSync(dir,{recursive:true});
 const file=join(dir,'catalog.json'),lock=join(dir,'.publish-lock');
 mkdirSync(lock);
 try{
   const old=existsSync(file)?read(file):[];
   ensure(same(old,entries.slice(0,old.length)),'不能覆盖或删除已发布版本');
   if(channel==='private')for(const r of list){
     const target=join(dir,r.file);
     if(!existsSync(target))atomic(target,archive(input,r),true);
     ensure(hash(readFileSync(target))===r.sha256,'同版本文件已变化');
   }
   atomic(file,JSON.stringify(entries,null,2)+'\n');
 }finally{rmdirSync(lock)}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)publish(...process.argv.slice(2));
