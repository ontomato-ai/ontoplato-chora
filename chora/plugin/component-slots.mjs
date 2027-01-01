import {createHash} from 'node:crypto';
import {unzipSync,zipSync} from 'fflate';
import {payloadHash,auditArchive} from './archive.mjs';
import {ensure} from './plan.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const json=b=>JSON.parse(Buffer.from(b));
const encode=v=>Buffer.from(JSON.stringify(v));
const zip=items=>zipSync(items,{level:6,mtime:new Date(2020,0,1)});
function relocate(pack,from,to){
 const {body,meta}=pack;
 const pkg=json(body['package.json']),components=json(body['components.json']);
 ensure(pkg.name===from&&Object.keys(pkg.ontomato.entries).length===1&&pkg.ontomato.entries[from],'组件包入口不符');
 pkg.ontomato.entries={[to]:pkg.ontomato.entries[from]};
 pkg.name=to;
 for(const c of components){
   ensure(c.module===from&&c.componentId.startsWith(from+':'),'组件声明不符');
   c.componentId=c.componentId.replace(from,to);
   c.module=to;
 }
 body['package.json']=encode(pkg);
 body['components.json']=encode(components);
 meta.title=to;
 meta.id=meta.id.replace(from,to);
 meta.provides=components.map(c=>c.componentId);
}
function relocateApp({body,meta},names,fresh){
 const index=json(body['ontoplato-package.json']);
 const move=id=>names.get(id.split(':')[0])?id.replace(id.split(':')[0],names.get(id.split(':')[0])):id;
 for(const dep of index.dependencies)if(['COMPONENT','COMPONENT_PACKAGE'].includes(dep.kind))dep.id=move(dep.id);
 for(const f of index.files){
   const file=f.path;
   if(file!=='application.json'&&!file.startsWith('projections/'))continue;
   const item=json(body[file]);
   if(file==='application.json')item.delivery.packages=item.delivery.packages.map(move);
   else if(item.componentId&&move(item.componentId)!==item.componentId)item.componentId=move(item.componentId);
   else continue;
   body[file]=encode(item);f.size=body[file].length;f.sha256=hash(body[file]);
 }
 body['ontoplato-package.json']=encode(index);
 for(const input of meta.inputs){
   if(input.type!=='package'||!names.has(input.id.split(':').at(-1)))continue;
   const name=input.id.split(':').at(-1);
   input.id=input.title=input.id.replace(name,names.get(name));
   input.key='package-'+hash(JSON.stringify(['PACKAGE',null,input.id])).slice(0,16);
   input.uses=input.uses.map(move);
   if(fresh.includes(name))input.versionRange=input.versionRange.split(' || ').at(-1);
 }
}
export function parallel(source,archive,aliases,fresh){
 if(!Object.keys(aliases).length)return {row:source,archive};
 const row=structuredClone(source);
 const {products}=auditArchive(row,archive);
 const names=new Map();
 for(const pack of products.slice(1,4)){
   const name=pack.meta.id.split(':').at(-1);
   if(!Object.hasOwn(aliases,name))continue;
   const alias=aliases[name];
   ensure(name==='chora-workspace'&&/^chora-workspace-[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(alias)||alias.startsWith(name+'-v')&&/^\d+-\d+-\d+$/.test(alias.slice(name.length+2)),'版本组件标识无效');
   names.set(name,alias);
   relocate(pack,name,alias);
 }
 relocateApp(products[0],names,fresh);
 const files=unzipSync(archive);
 for(const [i,{meta,body}] of products.slice(0,4).entries()){
   if(i&&!names.has(source.products[i].id.split(':').at(-1)))continue;
   const item=row.products[i];
   item.id=meta.id;
   item.checksum=meta.checksum=payloadHash(body);
   files[item.file]=zip({...body,'ontoplato-market.json':encode(meta)});
   item.sha256=hash(files[item.file]);
 }
 const {file,sha256,...rest}=row;
 files['plugin.json']=encode(rest);
 const bytes=zipSync(files,{level:0,mtime:new Date(2020,0,1)});
 row.sha256=hash(bytes);
 auditArchive(row,bytes);
 return {row,archive:bytes};
}
