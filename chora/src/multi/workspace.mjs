import {computed,ref,shallowRef,onBeforeUnmount,onMounted} from 'vue';
import {canOfferProjectEditor,editableMap,openDraft,publishedRoute} from './release.mjs';
import {sameConfig,request} from '../spatial-assets.mjs';
import {definition} from './data.mjs';
import {relationErrors} from './model.mjs';

export function useWorkspace(props,plan){
 const record=props.member?.projection;
 if(!record||props.snapshot||props.adapters?.readOnly||!publishedRoute(location.hash))return;
 const session=shallowRef(null),opening=ref(false),notice=ref(''),authorized=shallowRef(null);
 async function access(){
   if(plan.spatialProject)return await canOfferProjectEditor(plan.spatialProject)?record:null;
   if(!record.id)return null;
   const {projection:current}=await request('/api/product-projections/'+encodeURIComponent(record.id));
   if(!editableMap(current,props.adapters?.componentId)||current.id!==record.id)return null;
   if(current.revision!==record.revision||current.config.definition!==record.config.definition)
     throw Error('应用版本已变化，请刷新后再编辑');
   return current;
 }
 onMounted(async()=>{
   try{authorized.value=await access()}
   catch(e){if(![403,404].includes(e.status))notice.value='暂时无法核对编辑权限，可继续查看。请重新打开应用后再试。'}
 });
 async function enter(){
   if(opening.value||!authorized.value)return;
   opening.value=true;notice.value='';
   try{
     if(plan.spatialProject){
       const id=encodeURIComponent(plan.spatialProject);
       const result=await request('/api/app-builder/spatial/projects/'+id);
       if(result?.definition?.spatialProject!==plan.spatialProject||!/^[0-9a-f]{40}$/.test(result.head))
         throw Error('无法核对工作区版本，请重新打开应用。');
       location.hash='/app-builder?app='+id+'&pane=full';
     }else session.value=await openDraft(authorized.value,request,props.adapters?.componentId);
   }catch(e){
     if(plan.spatialProject&&[403,404].includes(e.status)){
       authorized.value=null;
       notice.value='没有编辑权限或工作区已不可用，可继续查看正式应用。';
     }else notice.value=plan.spatialProject?'暂时无法进入编辑，正式应用仍可使用。请稍后重试。':'无法进入编辑 · '+e.message;
   }
   finally{opening.value=false}
 }
 return {session,opening,notice,enter,get allowed(){return !!authorized.value},leave(){session.value=null}};
}
export function draftTools(workspace,s,projection){
 const session=workspace?.session.value;
 if(!session)return;
 const {message,p}=s;
 const baseline=ref(JSON.stringify(p)),pending=ref(false),stored=ref(!!session.saved);
 const dirty=computed(()=>!sameConfig(p,JSON.parse(baseline.value)));
 function warn(e){
   if(dirty.value||pending.value){e.preventDefault();e.returnValue=true}
 }
 window.addEventListener('beforeunload',warn);
 onBeforeUnmount(()=>window.removeEventListener('beforeunload',warn));
 function leave(){
   if(pending.value||dirty.value&&!confirm('放弃本页未保存的修改并返回正式应用？已保存的草稿会保留。'))return;
   workspace.leave();
 }
 async function save(){
   if(pending.value||!dirty.value)return;
   pending.value=true;
   try{
     const plan=definition(p);
     const errors=relationErrors(plan,s.data.value);
     if(errors.length)throw Error(errors.join('，'));
     const draft=await session.save(plan);
     baseline.value=JSON.stringify(plan);stored.value=true;
     if(projection){
       projection.projectionId=draft.id;projection.head.value=draft.revision;
       projection.baseline.value=baseline.value;
     }
     message.value='草稿已保存，正式应用尚未更新。';
   }catch(e){message.value='草稿保存失败 · '+e.message}
   finally{pending.value=false}
 }
 async function publish(){
   if(pending.value||dirty.value||!stored.value)return;
   if(!confirm('确认发布已保存的草稿？原入口的使用者重新打开后将看到此版本。'))return;
   pending.value=true;
   try{
     await session.publish();
     pending.value=false;
     window.removeEventListener('beforeunload',warn);
     location.reload();
   }catch(e){
     message.value='发布未确认 · '+e.message+' 请重新打开核对，草稿已保留。';
   }finally{pending.value=false}
 }
 return {dirty,pending,stored,leave,save,publish};
}
