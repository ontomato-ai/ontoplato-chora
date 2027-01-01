import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {unzipSync} from 'fflate';
import {ensure,same} from './plan.mjs';
import {skillFiles} from '../applications/chora/market-agent.mjs';

const hash=b=>createHash('sha256').update(b).digest('hex');
const json=b=>JSON.parse(Buffer.from(b));
const names=['application.zip','history.zip','editor.zip','workspace.zip','spatial.zip'];
const manifest='ontoplato-market.json';

function unpack(bytes){
 const seen=new Set();
 return unzipSync(bytes,{filter:({name})=>{
   ensure(!seen.has(name)&&!name.includes('\\')&&!name.split('/').some(s=>['','.','..','__proto__'].includes(s)),'归档路径重复或异常');
   seen.add(name);
   return true;
 }});
}

// Market content identity uses UTF-8 byte order and length-prefixed paths and bodies.
export function payloadHash(files){
 const sha=createHash('sha256');
 const paths=Object.keys(files).map(k=>Buffer.from(k)).sort(Buffer.compare);
 for(const path of paths){
   for(const part of [path,files[path.toString()]]){
     const length=Buffer.alloc(8);
     length.writeBigUInt64BE(BigInt(part.byteLength));
     sha.update(length).update(part);
   }
 }
 return 'sha256:'+sha.digest('hex');
}

function product(bytes,p,row){
 ensure(hash(bytes)===p.sha256,'产品文件摘要不符');
 const items=unpack(bytes),prefix=p.kind==='skill'?'chora-spatial/':'';
 ensure(items[prefix+manifest]&&Object.keys(items).every(k=>k.startsWith(prefix)),'市场清单路径异常');
 const meta=json(items[prefix+manifest]);
 delete items[prefix+manifest];
 const body=Object.fromEntries(Object.entries(items).map(([k,v])=>[k.slice(prefix.length),v]));
 ensure(['id','kind','version','checksum'].every(k=>meta[k]===p[k])&&meta.platformRange===row.platformRange,'市场产品清单不符');
 ensure(payloadHash(body)===p.checksum,'市场内容摘要不符');
 if(p.kind==='component-package'){
   const pkg=json(body['package.json']);
   ensure(pkg.name===p.id.split(':').pop()&&pkg.version===p.version,'组件声明不符');
 }
 if(p.kind==='skill'){
   ensure(same(Object.keys(body).sort(),skillFiles)&&same(row.fileHashes,
     Object.fromEntries(skillFiles.map(k=>[k,hash(body[k])]))),'技能文件摘要不符');
 }
 return {meta,body};
}

export function dependencies(meta,products){
 const deps=meta.inputs.filter(i=>i.type==='package');
 ensure(deps.length===4&&meta.inputs.filter(i=>i.inputType==='AGENT').length===1,'应用依赖不完整');
 for(const p of products.slice(1)){
   const range=deps.find(d=>d.id===p.id)?.versionRange;
   ensure(range?.split(' || ').includes(p.version),'应用不接受依赖版本 '+p.file);
 }
}

export function auditArchive(row,bytes){
 ensure(hash(bytes)===row.sha256,'插件文件摘要不符');
 const files=unpack(bytes);
 const {file,sha256,...description}=row;
 ensure(same(row.products.map(p=>p.file),names)&&same(Object.keys(files).sort(),[...names,'plugin.json','agent.md'].sort()),'组合包成员异常');
 ensure(same(json(files['plugin.json']),description),'插件清单不符');
 const products=row.products.map(p=>product(files[p.file],p,row));
 dependencies(products[0].meta,row.products);
 return {row,products,prompt:hash(files['agent.md'])};
}

// Only remove known per-domain export substitutions, after verifying the original bytes.
function neutral(body,domainId,app){
 const files={...body};
 const normalize=(key,count)=>{
   const parts=Buffer.from(files[key]).toString().split(domainId);
   ensure(parts.length===count+1,'候选域引用数量不符');
   files[key]=Buffer.from(parts.join('<domain>'));
 };
 if(app){
   const key='application.json',index='ontoplato-package.json';
   const pkg=json(files[index]),ref=pkg.files.find(f=>f.path===key);
   ensure(ref?.sha256===hash(files[key])&&ref.size===files[key].length,'应用文件索引不符');
   normalize(key,1);
   ref.sha256=hash(files[key]);
   ref.size=files[key].length;
   files[index]=Buffer.from(JSON.stringify(pkg));
   normalize(index,1);
 }else{
   normalize('geo.cjs',2);
   normalize('tiles.cjs',2);
 }
 return payloadHash(files);
}

export function fingerprint({row,products,prompt}){
 const pins=products.map(({meta,body})=>{
   const {checksum,...declaration}=meta;
   const content=meta.kind==='component-package'?checksum:neutral(body,row.domainId,meta.kind==='application');
   return {id:meta.id,version:meta.version,content,manifest:hash(JSON.stringify(declaration))};
 });
 return {version:row.version,platformRange:row.platformRange,prompt,products:pins};
}

export function checkCandidate(archive){
 if(archive.row.version!=='1.2.3')return;
 const pin=json(readFileSync(new URL('candidate-1.2.3.json',import.meta.url)));
 const found=fingerprint(archive);
 for(const [i,p] of pin.products.entries())ensure(same(p,found.products[i]),names[i]+' 与锁定候选不符');
 ensure(same(found,pin),'候选平台范围或智能体提示词漂移');
}

export function readDelivery(folder,row){
 const result=auditArchive(row,readFileSync(join(folder,row.file)));
 checkCandidate(result);
 return result;
}

// An offline preview has no domain application or full Skill. Compare only the shared components.
export function checkOfflineComponents(version,files){
 if(version!=='1.2.3')return;
 const lock=json(readFileSync(new URL('candidate-1.2.3.json',import.meta.url)));
 const changed=[];
 for(const p of lock.products.slice(1,4)){
   const name=p.id.split(':').pop();
   if(payloadHash(unpack(files[name+'.zip']))!==p.content)changed.push(name);
 }
 ensure(!changed.length,'离线组件与锁定候选不符 '+changed.join(', '));
}

export function candidateChain(releases){
 const pin=json(readFileSync(new URL('candidate-1.2.3.json',import.meta.url)));
 const index=releases.findIndex(r=>r.version==='1.2.2');
 ensure(index>=0,'缺少候选前驱版本');
 const [app,history,editor,workspace,spatial]=pin.products.map(p=>p.version);
 const next={version:app,history,editor,workspace,spatial};
 const existing=releases.find(r=>r.version===app);
 ensure(app===pin.version&&(!existing||same(existing,next)),'候选版本与版本表不一致');
 return [...releases.slice(0,index+1),next];
}
