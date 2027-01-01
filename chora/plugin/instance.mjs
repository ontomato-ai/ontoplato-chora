import {createHash} from 'node:crypto';
import {unzipSync,zipSync} from 'fflate';
import {auditArchive,payloadHash} from './archive.mjs';
import {ensure,validate} from './plan.mjs';

export const slot='CHORATARGETDOMAIN';
export const hash=b=>createHash('sha256').update(b).digest('hex');
export const zip=files=>zipSync(files,{level:6,mtime:new Date(2020,0,1)});
const encode=o=>Buffer.from(JSON.stringify(o));
export function settings(origin,endpoint,pin){
 for(const url of [origin,endpoint]){
   const u=new URL(url);
   ensure(!u.username&&!u.password&&!u.search&&!u.hash&&
     (u.protocol==='https:'||u.protocol==='http:'&&u.hostname==='127.0.0.1'),'请使用 HTTPS 或本机回环地址');
 }
 ensure(new URL(origin).origin===origin&&new URL(endpoint).pathname.endsWith('/scenes')&&
   (!origin.startsWith('https:')||endpoint.startsWith('https:')),'站点或授权地址无效');
 ensure(/^MCowBQYDK2VwAyEA[A-Za-z0-9+/]{43}=$/.test(pin),'授权服务公钥无效');
 return encode({origin,endpoint,pin}).toString('base64');
}
function substitute(body,key,marker,value,count){
 const parts=Buffer.from(body[key]).toString().split(marker);
 ensure(parts.length===count+1,'安装槽位不符 '+key);
 body[key]=Buffer.from(parts.join(value));
}
function bindApp(body,domain){
 substitute(body,'application.json',slot,domain,1);
 const index='ontoplato-package.json';
 substitute(body,index,slot,domain,1);
 const pkg=JSON.parse(body[index]);
 const file=pkg.files.find(f=>f.path==='application.json');
 file.size=body[file.path].length;
 file.sha256=hash(body[file.path]);
 body[index]=encode(pkg);
}
export function materialize(template,bytes,domain,binding,previous=null,legacy){
 validate([template],slot);
 ensure(/^[\w-]+$/.test(domain)&&domain!==slot,'目标域标识无效');
 const {products}=auditArchive(template,bytes);
 const {file,sha256,...manifest}=structuredClone(template);
 manifest.domainId=domain;
 manifest.previous=previous;
 const files={'agent.md':unzipSync(bytes)['agent.md']};
 products.forEach(({meta,body},i)=>{
   const p=manifest.products[i];
   if(i===0){
     bindApp(body,domain);
     if(legacy)for(const input of meta.inputs.filter(v=>v.type==='package')){
       const dep=legacy.products.find(v=>v.id===input.id||(input.id.endsWith(':chora-workspace')&&v===legacy.products[3]));
       ensure(dep,'接管依赖不符');
       input.versionRange=dep.version+' || '+input.versionRange.split(' || ').at(-1);
     }
   }
   if(i===3)substitute(body,'dist/editor.mjs','CHORA_SERVICE_BINDING_V1',binding,1);
   if(i===4)for(const key of ['geo.cjs','tiles.cjs']){
     substitute(body,key,slot,domain,2);
     manifest.fileHashes[key]=hash(body[key]);
   }
   p.checksum=meta.checksum=payloadHash(body);
   body['ontoplato-market.json']=encode(meta);
   const prefix=i===4?'chora-spatial/':'';
   files[p.file]=zip(Object.fromEntries(Object.entries(body).map(([k,b])=>[prefix+k,b])));
   p.sha256=hash(files[p.file]);
 });
 files['plugin.json']=encode(manifest);
 const archive=zipSync(files,{level:0,mtime:new Date(2020,0,1)});
 const row={...manifest,file,sha256:hash(archive)};
 auditArchive(row,archive);
 return {row,archive};
}
