import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,rmSync,mkdtempSync,existsSync,copyFileSync,constants} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash,randomUUID} from 'node:crypto';
import {zipSync,strToU8} from 'fflate';
import {exportApplication} from '../../docs/verification/m14/export.mjs';
import {pathToFileURL} from 'node:url';

import {auditArchive,checkCandidate,candidateChain} from './archive.mjs';
import {validate} from './plan.mjs';

const args=process.argv.slice(2);
const pinned=args.at(-1)==='--candidate=1.2.3';
if(pinned)args.pop();
assert(args.length<=4&&!args.some(arg=>arg.startsWith('--candidate')),'未知候选参数');
const [kit,out,publisher,previousDir]=args;
assert(kit&&out&&publisher&&/^[a-z0-9]+(-[a-z0-9]+)*$/.test(publisher??''),'需要按域交付目录、输出目录和发布者');
const root=resolve(process.env.OP);
const {readMarketArchive,createMarketPackage,readMarketPackage}=await import(pathToFileURL(join(root,'packages/workbench-server/src/services/market/manifest.ts')));
const {id,platformRange,releases:listed,publisher:owner}=JSON.parse(readFileSync(new URL('versions.json',import.meta.url)));
const releases=pinned?candidateChain(listed):listed;
assert.equal(publisher,owner,'发布者不匹配');
const hash=b=>createHash('sha256').update(b).digest('hex');
const binding=JSON.parse(readFileSync(join(kit,'binding.json')));
const {domainId}=binding;
const meta={platformRange,description:'地理 Chora · 空间分析与地图编辑',sourceLevel:'private',
 maintainer:{name:publisher,contact:'https://github.com/ontomato-ai/ontoplato-chora'}};
const scope={kind:'domain',domainId};
const names=['history','editor','workspace','spatial'];
const source=readFileSync(join(kit,'application.source.json'));
assert.equal(hash(source),binding.source);
function dependency(key,version,folder,updated){
 const name='chora-'+key,skill=key==='spatial',kind=skill?'skill':'component-package';
 const raw=readFileSync(join(kit,name+'.zip'));
 assert.equal(hash(raw),binding.archives[name+'.zip']);
 const files=readMarketArchive(raw);
 if(skill){
   const path=name+'/SKILL.md';
   if(updated)files.set(path,Buffer.concat([files.get(path),Buffer.from('\n<!-- Chora '+version+' -->\n')]));
 }else{
   const pkg=JSON.parse(files.get('package.json'));
   assert.equal(pkg.name,name);
   assert.equal(pkg.version,version,'组件版本与发布清单不一致');
 }
 writeFileSync(join(folder,name+'.zip'),zipSync(Object.fromEntries(files),{level:0}));
 const provides=skill?[name]:JSON.parse(files.get('components.json')).map(c=>c.componentId);
 const payload=skill?new Map([...files].map(([k,v])=>[k.slice(name.length+1),v])):files;
 const bytes=createMarketPackage(payload,{...meta,id:publisher+':'+kind+':'+name,kind,title:name,version,provides,inputs:[]},'private',skill?name+'/':'');
 // These are export slots only. Real instance IDs are allocated by the marketplace.
 const rootId='domain-package:'+name;
 const product=(kind,id,sourceId)=>({kind,id,sourceId,version,ownership:'installed'});
 const products=skill?[product('SKILL',name,name)]:[product('DOMAIN_COMPONENT_PACKAGE',rootId,name),
   ...provides.map(ref=>product('COMPONENT','domain-package:'+ref,ref))];
 const {manifest:m}=readMarketPackage(bytes);
 const slot={id:m.id,version,checksum:m.checksum,platformRange,sourceLevel:'private',scope,instanceId:randomUUID(),products,grants:[],inputs:{}};
 return {bytes,slot};
}
async function release(v,previous,folder,priorInCatalog){
 const deps=names.map(key=>dependency(key,v[key],folder,!!previous));
 const fileHashes=Object.fromEntries([...readMarketPackage(deps[3].bytes).files].map(([k,b])=>[k,hash(b)]));
 const files=JSON.parse(source);
 const descriptor=files.find(f=>f.path==='application.json');
 const app=JSON.parse(descriptor.content);
 app.declaration.descriptions['zh-CN']+=' · Chora '+v.version;
 descriptor.content=JSON.stringify(app);
 const code=JSON.stringify(files);
 writeFileSync(join(folder,'application.source.json'),code);
 const archives=Object.fromEntries(names.map(k=>'chora-'+k+'.zip').map(k=>[k,hash(readFileSync(join(folder,k)))]));
 writeFileSync(join(folder,'binding.json'),JSON.stringify({domainId,fileHashes,archives,source:hash(code)}));
 const bytes=await exportApplication(root,folder,deps.map(d=>d.slot),{...meta,id:publisher+':application:chora',title:'地理 Chora',version:v.version});
 const a=readMarketPackage(bytes);
 const inputs=a.manifest.inputs.map(i=>{
   if(i.type!=='package')return i;
   const key=names[deps.findIndex(d=>d.slot.id===i.id)];
   assert(key);
   return {...i,versionRange:previous?previous[key]+' || '+v[key]:v[key]};
 });
 const parts=[createMarketPackage(a.files,{...a.manifest,inputs},'private'),...deps.map(d=>d.bytes)];
 const payload={};
 const products=parts.map((bytes,i)=>{
   const {id,version,checksum,kind}=readMarketPackage(bytes).manifest;
   const file=(i?names[i-1]:'application')+'.zip';
   payload[file]=bytes;
   return {file,id,kind,version,checksum,sha256:hash(bytes)};
 });
 const manifest={format:1,id,publisher,domainId,platformRange,version:v.version,previous:priorInCatalog?.version??null,products,fileHashes};
 payload['plugin.json']=strToU8(JSON.stringify(manifest,null,2));
 payload['agent.md']=readFileSync(new URL('../geo-agent/prompt-v16.md',import.meta.url));
 const archive=zipSync(payload,{level:0,mtime:new Date(2020,0,1)});
 const file='chora-'+v.version+'.zip';
 const row={...manifest,file,sha256:hash(archive)};
 checkCandidate(auditArchive(row,archive));
 writeFileSync(join(out,file),archive,{flag:'wx'});
 return row;
}
mkdirSync(out,{recursive:true});
assert(!existsSync(join(out,'catalog.json')));
// When extending a catalogue, preserve all published archives byte for byte.
const catalog=previousDir?JSON.parse(readFileSync(join(previousDir,'catalog.json'))):[];
if(previousDir){
 validate(catalog,domainId);
 assert(catalog.length<=releases.length);
 for(const r of catalog){
   const v=releases.find(item=>item.version===r.version);
   assert(v,"历史版本不在发布清单中");
   assert.equal(r.publisher,publisher);
   assert.equal(r.platformRange,platformRange);
   assert.deepEqual(r.products.map(p=>p.version),[v.version,...names.map(k=>v[k])]);
   const path=join(previousDir,r.file);
   const bytes=readFileSync(path);
   assert.equal(hash(bytes),r.sha256,'历史版本归档已变化');
   if(pinned)checkCandidate(auditArchive(r,bytes));
   copyFileSync(path,join(out,r.file),constants.COPYFILE_EXCL);
 }
}

const latest=releases.at(-1),previous=releases.at(-2);
if(catalog.at(-1)?.version!==latest.version){
 if(previousDir)assert.equal(catalog.at(-1)?.version,previous?.version,'缺少上一版归档');
 const folder=mkdtempSync(join(tmpdir(),'chora-export-'));
 try{catalog.push(await release(latest,previous,folder,catalog.at(-1)))}
 finally{rmSync(folder,{recursive:true,force:true})}
}
validate(catalog,domainId);
writeFileSync(join(out,'catalog.json'),JSON.stringify(catalog,null,2),{flag:'wx'});
console.log('Chora',catalog.map(r=>r.version).join(' → '));
