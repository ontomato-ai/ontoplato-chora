import {draftCamera} from '../../portable/draft-camera.mjs';

// A legacy draft has no saved viewpoint. Keep its first authorized fit separate
// from both its immutable thumbnail and its editable plan.
export function preloadCameras(files,key,maps){
 const task=readCameras(files,key,maps).then(attach=>({attach}),error=>({error}));
 return async(signal,report)=>{
   const {attach,error}=await task;
   signal.throwIfAborted();
   if(error)throw error;
   return attach?.(signal,report);
 };
}
export function openingCameras(files,key,maps,signal,report){
 return preloadCameras(files,key,maps)(signal,report);
}
async function readCameras(files,key,maps){
 if(!files||!maps.some(m=>!m.center)||![key.session,key.stepId].every(s=>typeof s==='string'&&/^[\w-]+$/.test(s))||
    !/^[a-f0-9]{64}$/.test(key.digest))return;
 const base='chora-conversation-images-v1/'+key.session+'/views/'+key.stepId+'-'+key.digest;
 let failed=false;
 const views=new Map();
 const missing=maps.filter(m=>!m.center&&/^[\w-]+$/.test(m.id));
 if(!missing.length)return;
 const path=base+'.json';
 try{
   const {data,metadata}=await files.readFile(path);
   if(metadata.mime!=='application/json'||data.size>65536)throw Error('视角格式异常');
   const record=JSON.parse(await data.text());
   for(const m of missing){
     const view=draftCamera(record[m.id]);
     if(view)views.set(m.id,view);
   }
 }catch(e){
   if(e.status===401||e.status===403)throw e;
   failed=e.status!==404;
 }
 return (signal,report)=>{
 if(failed)report('视角读取失败，按数据定位');
 return {
   get:id=>views.get(id),
   fitted(id,value){
     const view=draftCamera(value);
     if(signal.aborted||!view||views.has(id)||!missing.some(m=>m.id===id))return;
     views.set(id,view);
     if(views.size===missing.length)files.writeFile(path,JSON.stringify(Object.fromEntries(views)),{ifNoneMatch:'*'})
       .catch(e=>{if(!signal.aborted&&e.status!==412)report('未能记住视角，下次按数据定位')});
   }
 };
 };
}
