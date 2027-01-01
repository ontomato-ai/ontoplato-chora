import {readFileSync,writeFileSync,renameSync,unlinkSync,existsSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {auditArchive,checkCandidate,readDelivery,dependencies} from './archive.mjs';
import {protect,absentJournal} from './protection.mjs';
import {openCatalog} from './catalog.mjs';
import {ensure,validate} from './plan.mjs';

function journal(folder,origin){
 mkdirSync(folder,{recursive:true,mode:0o700});
 const file=key=>join(folder,createHash('sha256').update(JSON.stringify([origin,key])).digest('hex')+'.json');
 return {
   getItem(key){return existsSync(file(key))?readFileSync(file(key),'utf8'):null},
   setItem(key,value){
     const path=file(key),tmp=path+'.tmp';
     writeFileSync(tmp,value,{mode:0o600,flag:'wx'});
     renameSync(tmp,path);
   },
   removeItem(key){unlinkSync(file(key))}
 };
}

// Use trusted local delivery files. All identity, permission and change requests go to the native host.
export async function openNative({api,origin,folder,domain}){
 const catalog=JSON.parse(readFileSync(join(folder,'catalog.json'),'utf8'));
 validate(catalog,domain);
 ensure(catalog[0].publisher==='ontomato-ai','交付发布者不符');
 const prefix='/api/market/bundles/';
 const local=(path,options={})=>{
   if(!path.startsWith(prefix))return api(path,{...options,idempotencyKey:options.key});
   const name=path.slice(prefix.length);
   if(name==='public/catalog.json')return Promise.resolve([]);
   if(name==='catalog.json')return catalog;
   ensure(options.archive&&catalog.some(r=>r.file===name),'交付包未登记');
   const row=catalog.find(r=>r.file===name);
   const bytes=readFileSync(join(folder,name));
   const target=auditArchive(row,bytes);
   checkCandidate(target);
   if(store.current){
     const current=readDelivery(folder,store.current);
     const [newer,older]=row.previous===store.current.version?[target,current]:[current,target];
     dependencies(newer.products[0].meta,older.row.products);
   }
   return bytes;
 };
 const store=await openCatalog(local,journal(join(folder,'.chora-state'),origin),(client,entry,...args)=>{
   entry.verifyAbsentJournal=(app,path)=>absentJournal(client,app,path);
   return protect(client,entry,...args);
 });
 ensure(!store.restore,'库存为混合版本，请核对同一账号、原目录和操作记录。');
 const lock=join(folder,'.chora-state','change.lock');
 return {...store,async change(target,progress){
   writeFileSync(lock,'Chora', {flag:'wx',mode:0o600});
   try{return await store.change(target,progress)}
   finally{unlinkSync(lock)}
 }};
}

export function label(store,target){
 const action=store.pending?'继续完成':!store.current?'一键安装':target.previous===store.current.version?'一键升级':'一键回退';
 return action+' '+target.version;
}
