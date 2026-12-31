const fileRef=/^([\w-]+)\.([\w-]+)\.([a-f0-9]{8}-[a-f0-9]{3})\.([a-f0-9]{64})$/;
export const draftRef=/^draft-([a-f0-9]{32})$/;
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
export async function digest(text){
 return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)));
}
export function parseReference(ref){
 const parts=typeof ref==='string'&&ref.match(fileRef);
 if(parts){
   const [,session,run,suffix,sha]=parts;
   return {session,run,path:'outputs/geo-'+suffix+'.json',sha};
 }
 const draft=typeof ref==='string'&&ref.match(draftRef);
 if(draft)return {key:draft[1]};
 throw Error('请从地理智能体的地图链接或已保存的草稿打开。');
}
export async function resourceKey(ref,owner){
 const {key}=parseReference(ref);
 return key??(await digest(JSON.stringify([owner.domainId,owner.id,ref]))).slice(0,32);
}
