export function ensure(ok,reason){if(!ok)throw Error(reason)}
export function same(a,b){
 if(a===b)return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
}
export async function sha256(bytes){
 const buf=typeof bytes==='string'?new TextEncoder().encode(bytes):bytes;
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),v=>v.toString(16).padStart(2,'0')).join('');
}
export function validate(catalog,domain){
 ensure(Array.isArray(catalog)&&catalog.length,'无可用插件版本');
 const ids=['application:chora','component-package:chora-history','component-package:chora-editor','component-package:chora-workspace','skill:chora-spatial'];
 for(const [i,r] of catalog.entries()){
   const prev=catalog[i-1];
   ensure(r.id==='chora'&&r.format===1&&r.domainId===domain&&r.publisher===catalog[0].publisher&&/^[a-z0-9-]+$/.test(r.publisher),'发布者或目标域不符');
   ensure(/^\d+\.\d+\.\d+$/.test(r.version)&&r.file==='chora-'+r.version+'.zip'&&r.previous===(prev?.version??null),'版本链无效');
   if(prev){
     const diff=r.version.split('.').map((v,j)=>Number(v)-Number(prev.version.split('.')[j])).find(n=>n!==0);
     ensure(diff>0,'版本必须递增');
   }
   ensure(r.products.length===5&&r.products[0].version===r.version,'产品不完整');
   r.products.forEach((p,j)=>{
     ensure(p.id===r.publisher+':'+ids[j]&&p.kind===ids[j].split(':')[0]&&/^sha256:[a-f0-9]{64}$/.test(p.checksum),'产品身份错误');
     if(prev&&prev.products[j].version===p.version)ensure(prev.products[j].checksum===p.checksum,'版本内容发生漂移');
   });
 }
}
export const matches=(row,p)=>row?.id===p.id&&row.version===p.version&&row.checksum===p.checksum;
export function select(rows,r){
 return r.products.map(p=>{
   const found=rows.filter(x=>x.id===p.id);
   ensure(found.length<=1&&found.every(x=>x.scope.kind==='domain'&&x.scope.domainId===r.domainId),'实例重复或跨域');
   return found[0]??null;
 });
}
export function state(catalog,rows){
 const current=select(rows,catalog[0]);
 if(current.every(x=>!x))return null;
 const version=catalog.find(r=>r.products.every((p,i)=>matches(current[i],p)));
 ensure(version,'存在部分安装或未知版本，请核对安装清单');
 return version;
}
export function steps(before,target,rows,initial){
 const current=select(rows,target);
 const order=!before?[1,2,3,4,0]:target.previous===before.version?[0,1,2,3,4]:[4,3,2,1,0];
 if(before)ensure(target.previous===before.version||before.previous===target.version,'只允许相邻版本切换');
 return order.filter(i=>{
   const row=current[i];
   if(initial[i])ensure(row?.instanceId===initial[i].instanceId,'安装实例已变化');
   if(matches(row,target.products[i]))return false;
   ensure(before?matches(row,before.products[i]):!row,'安装内容已变化');
   return true;
 });
}

// A receipt identifies a transition. Only the authenticated catalog supplies package data.
export function resume(receipt,catalog,rows,actor){
 const before=catalog.find(r=>r.sha256===receipt.from);
 const target=catalog.find(r=>r.sha256===receipt.to);
 ensure(receipt.format===1&&receipt.actor===actor&&before&&target,'恢复单账号或版本不符');
 const current=select(rows,target);
 ensure(current.every(Boolean)&&same(current.map(r=>r.instanceId),receipt.instances),'恢复单实例不符');
 const initial=current.map(({instanceId})=>({instanceId}));
 const remaining=steps(before,target,rows,initial);
 const order=before.previous===target.version?[4,3,2,1,0]:[0,1,2,3,4];
 const changed=order.filter(i=>!matches(before.products[i],target.products[i]));
 ensure(remaining.length>0&&remaining.length<changed.length&&same(remaining,changed.slice(-remaining.length)),'不是可恢复的部分写入');
 return {before,target:target.version,digest:target.sha256,initial};
}

export function targets(catalog,current,pending){
 if(pending){
   const selected=catalog.filter(r=>r.version===pending.target&&r.sha256===pending.digest);
   ensure(selected.length===1,'交付目录缺失待恢复版本或摘要已变化');
   return selected;
 }
 return catalog.filter(r=>!current||r.previous===current.version||current.previous===r.version).reverse();
}
