import {captureCameras} from '../../portable/draft-camera.mjs';
import {writePrivate} from './private-write.mjs';
import {turnReview} from './turn-review.mjs';
import {Versions,keepVersion} from '../../portable/draft-history.mjs';
import {readCombined} from '../../geo-agent/combined-map.mjs';
import {commitSession} from './session-draft.mjs';
import {defineComponent,h,ref,onBeforeUnmount,computed} from 'vue';
import {historyFor} from '../../src/multi/project.mjs';
import {plain,checkPlan} from '../../src/multi/model.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';
import {identity} from '../../portable/protocol.mjs';
import {directory} from '../../geo-agent/personal-map.mjs';
import {design,selections} from '../../geo-agent/design.mjs';
import {inspectSources} from '../../geo-agent/map-choice.mjs';

export function checkedCopy(plan,original,title){
 const copy=plain(plan);
 if(!title.trim()||!sameConfig(copy.sources,plain(original.sources)))throw Error('请核对地图名称和来源');
 copy.title=title.trim();
 checkPlan(copy);
 return copy;
}
export async function saveSession({api,files,signal,item,plan,title,key,prior}){
 const copy=checkedCopy(plan,item.plan,title);
 const actor=await identity(api);
 if(prior?.entry.linked)throw Error('已接入正式草稿，请重新打开');
 if(!sameConfig(actor,item.owner))throw Error('身份已变化');
 const layers=selections(item.config,await inspectSources(api,[]));
 const entry={...prior?.entry,version:2,key,title:copy.title,updatedAt:new Date().toISOString(),
   spec:{layers},sessionCopy:{plan:copy,question:item.question,owner:actor}};
 const path=directory+key+'.json';
 return writePrivate(files,path,entry,prior,async()=>{
   signal.throwIfAborted();
   const current=await design(api,item.config,item.question,signal);
   if(!sameConfig(current.facts,item.facts))throw Error('来源已变化');
   if(!sameConfig(actor,await identity(api)))throw Error('身份已变化');
   signal.throwIfAborted();
 });
}

export const SessionActions=defineComponent({props:['state','item','services','enter'],setup(props){
 const s=props.state,history=historyFor(s),form=ref(''),busy=ref(false),message=ref('');
 const {item,services}=props,stop=new AbortController();
 const snapshot=computed(()=>JSON.stringify(s.p));
 const saved=ref(item.local?.saved??snapshot.value),exists=ref(!!item.restored),conflict=ref(!!item.local?.conflict);
 const savedLayers=ref(item.session?.draft?.plan.choraLayers??item.prior?.entry.spec?.layers??item.initialLayers??item.choraLayers);
 const dirty=computed(()=>snapshot.value!==saved.value||!!item.expanded&&!sameConfig(savedLayers.value,item.choraLayers));
 const version=ref(item.session?.draft?.revision),live=ref(item.session?.live?.base);
 const review=turnReview(s,services,{
   item,replace:next=>services.replace(next,saved.value),enter:()=>props.enter(),busy:()=>busy.value||!!form.value||conflict.value,
   request(turn,notify){
     if(turn.kind==='save'){
       if(exists.value&&!dirty.value)return notify('当前草稿已保存，无需重复创建。');
       form.value='save';return;
     }
     if(!exists.value||dirty.value)return notify('请先保存草稿，再发布当前版本。');
     if(!item.session)return notify('当前为私有文件，请在「我的地图」核对发布权限。');
     if(turn.privateOnly&&live.value)return notify('请先核对已发布地图的共享范围。');
     if(live.value===version.value)return notify('已发布当前版本，无需重复发布。');
     form.value='publish';
   }
 });
 let prior=item.prior;
 if(conflict.value)message.value='另一页面已经更新了草稿。当前修改仍保留，重新加载会放弃本页修改。';
 if(item.facts?.live)services.guard.refreshLive=next=>{
   if(item.expanded)throw Error('请重新核对扩展来源');
   if(busy.value||review.pending.value||s.cursors.size)return;
   Object.assign(s.rows,next.data);
   item.data=next.data;
   item.facts=next.facts;
 };
 services.guard.stash=()=>dirty.value?{owner:item.owner,ref:item.ref,layers:item.choraLayers,saved:saved.value,plan:JSON.parse(snapshot.value),revision:version.value??prior?.revision}:null;
 services.guard.keep=()=>{
   if(busy.value||review.pending.value)return true;
   if(!dirty.value)return false;
   form.value='close';return true;
 };
 onBeforeUnmount(()=>{delete services.guard.keep;delete services.guard.stash;delete services.guard.refreshLive;history.stop();stop.abort()});
 async function commit(release=false){
   if(busy.value||!s.p.title.trim()||conflict.value||release&&(!exists.value||dirty.value))return;
   busy.value=true;message.value=release?'正在核对发布版本…':'正在保存草稿…';
   const submitted=snapshot.value,plan=JSON.parse(submitted),close=form.value==='close';
   form.value='';
   const guard=()=>{
     stop.signal.throwIfAborted();
     if(snapshot.value!==submitted)throw Error('编辑内容已变化');
   };
   try{
     if(!release)captureCameras(plan.maps,s.runtime);
     let warning='';
     if(item.session){
       const previous=item.session.draft;
       await commitSession(item,plan,release,guard);
       if(!release){
         try{await keepVersion(services.files,item.session,previous)}
         catch{warning='草稿已保存，旧版本备份未确认。'}
       }
       version.value=item.session.draft.revision;
       live.value=item.session.live?.base;

     }else{
       const signal=AbortSignal.any([stop.signal,AbortSignal.timeout(45000)]);
       prior=await saveSession({api:services.transport(signal),files:services.files,signal,item,plan,title:plan.title,key:item.key,prior});
     }
     if(!release&&snapshot.value===submitted){
       for(const [i,map] of plan.maps.entries())Object.assign(s.p.maps[i],map);
       s.p.title=item.session?.draft.plan.title??plan.title;
     }
     exists.value=true;
     savedLayers.value=item.choraLayers;
     saved.value=JSON.stringify({...plan,title:item.session?.draft.plan.title??plan.title});
     message.value=warning;
     item.restored=JSON.parse(saved.value);
     item.prior=prior;
     services.saved?.(prior);
     if(close&&!dirty.value)services.close();
   }catch(error){
     conflict.value=true;
     message.value=item.facts?.live&&error?.message==='业务数据已变化，请重新核对。'
       ?'快照已更新，请核对最新数据后再保存。重新加载会放弃本页修改。'
       :'未确认写入，请核对权限、来源和最新版本。重新加载会放弃本页修改。';
   }finally{busy.value=false}
 }
 const btn=(label,onClick,disabled=false,cls='')=>h('button',{type:'button',class:cls,onClick,disabled:busy.value||disabled},label);
 return ()=>{
   const publish=live.value?'重新发布':'发布';
   const blocked=!s.p.title.trim()||conflict.value||!!review.pending.value;
   if(busy.value)return h('span',{class:'xp-save',role:'status'},message.value);
   if(review.pending.value)return review.render();
   if(form.value){
     const close=form.value==='close',release=form.value==='publish';
     const prompt=close?'修改尚未保存，是否保存后收起？':release?
       (live.value?'更新正式地图，保留链接和共享权限。':'发布后默认私有，可在「我的地图」管理共享。'):
       (exists.value?'仅更新当前草稿，不改变发布版。':'在「我的地图」创建私有草稿。');
     const confirm=close?'保存并收起':release?'确认'+publish:'确认保存';
     return h('div',{class:'xp-save',role:'group','aria-label':prompt,onKeydown:e=>{
       if(e.key==='Escape'){e.stopPropagation();form.value=''}
     }},[
       h('span',{role:'status'},blocked&&close?'暂时无法保存，请取消并检查标题或草稿状态。':prompt),
       h('div',{class:'xp-choices'},[
         btn('取消',()=>{form.value=''}),
         close?btn('放弃修改',services.close,false,'xp-discard'):null,
         btn(confirm,()=>commit(release),blocked||release&&dirty.value,'mx-primary')
       ])
     ]);
   }
   return [
     s.edit.value?btn('撤销',history.back,!history.canBack.value):null,
     s.edit.value?btn('重做',history.forward,!history.canForward.value):null,
     s.edit.value&&item.session&&version.value?h(Versions,{files:services.files,session:item.session,state:s,disabled:busy.value||dirty.value||conflict.value,
       validate:p=>readCombined(item.session.api,p)}):null,
     version.value&&!dirty.value&&!busy.value&&!form.value?h('a',{class:'xp-continue',href:'#'+item.session.ids.address,'data-chora-edit':'true',onClick:()=>queueMicrotask(services.close)},'继续分析'):null,
     dirty.value?h('small',{class:'xp-draft'},'有未保存修改'):null,
     !exists.value||dirty.value?btn('保存草稿',()=>commit(),blocked,'xp-draft mx-primary'):
       s.edit.value?btn('保存当前视角',()=>commit(),blocked,'xp-draft'):
       live.value&&live.value===version.value?null:h('small',{class:'xp-draft'},'草稿已保存'),
     exists.value&&!dirty.value&&item.session&&live.value!==version.value?
       btn(publish,()=>{form.value='publish'},blocked,'xp-draft mx-primary'):null,
     live.value&&!dirty.value?h('small',{class:'xp-draft'},version.value===live.value?'已发布':'有待发布修改'):null,
     message.value?h('small',{class:'xp-status',role:'status'},[message.value,conflict.value?btn('放弃并重新加载',services.reload):null]):null
   ];
 };
}});
