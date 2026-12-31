import {versionOf} from './conversation-image-store.mjs';
import {boardImage} from './board-image.mjs';
import {digest} from '../../portable/protocol.mjs';

// Bound the hidden Composers for adjacent cards. An explicit open always takes priority.
export function warmSlot(){
 const parked=new Set();
 return {
   claim(release){
     parked.delete(release);
     parked.add(release);
     if(parked.size>2){
       const first=parked.values().next().value;
       parked.delete(first);first();
     }
   },
   drop(release){parked.delete(release)}
 };
}
export function transient(error){
 const status=error?.status??error?.http;
 return [408,429,502,503,504].includes(status)||error?.name==='TimeoutError'||
   error?.name==='TypeError'&&/fetch|network/i.test(error.message);
}
export function singleFlight(api){
 const active=new Map();
 return (path,options)=>{
   if(!/\/(getCur|overview|schema)$/.test(path))return api(path,options);
   const key=JSON.stringify([path,options?.body]);
   // Catalogue and schema are scoped to a single receipt. Never memoize identity or business rows.
   if(!active.has(key)){
     const result=Promise.resolve(api(path,options));
     active.set(key,path.endsWith('/getCur')?result.finally(()=>active.delete(key)):result);
   }
   return active.get(key);
 };
}
export async function previewKey(item){
 const [session,stepId]=item.ref.split('.');
 const draft=item.session?.draft??item.prior;
 const revision=draft?[draft.revision,item.restored]:null;
 const version=await digest(JSON.stringify(['composer-saved-v1',item.ref,item.owner,revision]));
 return {session,stepId,digest:version};
}
export async function savedPreview(item,images,visible){
 const key=await previewKey(item);
 if(visible&&!await visible)return null;
 const hit=await images?.getRound(key.session,key.stepId,key.digest,{immutable:true});
 return {key,image:hit&&versionOf(hit)===1?hit.image:null};
}
export function previewReady(node,frames,errors){
 return !!node?.clientWidth&&!node.querySelector('.ge-loading')&&frames.length>0&&
   frames.every(Boolean)&&!Object.values(errors).some(Boolean);
}
export function observeBoard(root,state,signal,accept){
 const start=performance.now();
 let stableSince=0,shape='',timer;
 const poll=async()=>{
   if(signal.aborted)return;
   const node=root.value?.querySelector('.mx');
   const now=performance.now();
   // Same tile budget as multi/preview-frame. Never relax overlay readiness.
   const allowPartial=now-start>=3000;
   const frames=state.p.maps.map(m=>state.runtime.get(m.id)?.previewFrame?.(allowPartial));
   if(now-start>18000){accept(null);return}
   const ready=previewReady(node,frames,state.errors);
   const size=ready?[node.scrollWidth,node.scrollHeight,...frames.map(f=>[f.base.width,f.partial])].join(':'):'';
   if(!ready||size!==shape){stableSince=now;shape=size}
   if(!ready||now-stableSince<340){timer=setTimeout(poll,120);return}
   try{
     const image=await boardImage(node,frames,signal);
     if(!signal.aborted)accept(image);
   }catch{if(!signal.aborted)accept(null)}
 };
 timer=setTimeout(poll,100);
 signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
}

// Some data readers aggregate failures into a human-readable warning. Preserve
// the transport status for the card without exposing response bodies.
export async function readPreview(api,read){
 let failure;
 const request=singleFlight(async(path,options)=>{
   try{return await api(path,options)}
   catch(error){
     if(error?.status===403||error?.status===401||!failure)failure=error;
     throw error;
   }
 });
 try{
   const result=await read(request);
   if(failure)throw failure;
   return result;
 }catch(error){throw failure??error}
}
