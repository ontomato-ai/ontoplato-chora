import {authorizedPreview} from './preview-access.mjs';
import {currentCover,existingImage} from './opening-cover.mjs';
import {receipt} from './design-context.mjs';
import {pointScene} from './reading-map.mjs';
import {regionStore} from './regions/store.mjs';
import {design,verifyDesign} from '../../geo-agent/design.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';
import {startDirectory} from './session-draft.mjs';
import {launchReads,readPreview,singleFlight} from './preview-runtime.mjs';

// The result belongs to one visible click. Never hand rows to a different
// receipt, revision, principal or subsequent open, even on the same card.
export function earlyOpening(api,message,files,appId,hit,signal,show,present,verifyMember,trace,previousFacts){
 async function check(reader,result){
   const cover=await authorizedPreview(reader,message,files,appId,existingImage(hit),{
     receipt:result,allowLayout:!!hit.member,readVersion:files?.listFiles?startDirectory(files):undefined});
   signal.throwIfAborted();
   if(!hit.member)return currentCover(hit,cover,signal);
   // The original receipt hash binds the configuration. Never permit
   // a restored draft, a different account or a stored image here.
   if(cover?.layout&&cover.ref===hit.ref&&sameConfig(cover.owner,hit.owner))return hit;
 }
 async function begin(){
   // One click, one receipt. The post-read check below uses the original transport.
   trace?.mark('展开核验');
   const reader=singleFlight(api);
   const result=receipt(reader,message,false,hit.artifact);
   const [checked]=await Promise.all([check(reader,result),verifyMember?.()]);
   if(!checked)throw Error('保存图或访问权限已变化');
   signal.throwIfAborted();
   trace?.mark('核验完成');
   if(!hit.member)show(checked);
   const {version,config,question,grouping}=await result;
   if(checked.draft||checked.continued||typeof grouping==='boolean'||![2,3].includes(version))return;
   trace?.mark('组装数据');
   const item=await readPreview(reader,scoped=>design(scoped,config,question,signal));
   if(present&&!hit.member&&!checked.personal){
     trace?.mark('数据就绪');
     const scene=pointScene(item);
     trace?.mark('点位投影');
     if(scene){
       verifyDesign((await result).facts,item.facts,version);
       if(previousFacts?.live)verifyDesign(previousFacts,item.facts,version);
       // A new scope after the row read. Only concurrent identity reads
       // overlap with the region list. No grant survives a review.
       const review=singleFlight(launchReads(api,signal));
       const store=regionStore(files,()=>review,async()=>checked.owner);
       try{
         trace?.mark('显示前复核');
         trace?.beginReview();
         const [latest,regions]=await Promise.all([check(review,receipt(review,message,false,hit.artifact)),store.list()]);
         signal.throwIfAborted();
         if(!latest)throw Error('地图访问范围已变化');
         trace?.endReview();
         trace?.mark('复核完成');
         if(!regions.length)present(scene,item.facts);
       }finally{trace?.endReview();store.dispose()}
     }
   }
   return {item,config,question};
 }
 let review;
 function reviewAtHandoff(){
   // Start only when the full viewer actually takes over, after page reads.
   return review??=check(api,receipt(api,message,false,hit.artifact))
     .then(current=>({current}),error=>({error}));
 }
 let pending=begin().then(value=>({value}),error=>({error}));
 signal.addEventListener('abort',()=>{pending=null},{once:true});
 const take=async(owner,ref,config,question,active)=>{
   const task=pending;
   pending=null;
   if(!task||signal.aborted)return;
   if(!sameConfig(owner,hit.owner)||ref!==hit.ref)throw Error('预览身份或来源已变化');
   const {value,error}=await task;
   active.throwIfAborted();
   if(error)throw error;
   if(!value)return;
   const reviewed=await reviewAtHandoff();
   if(reviewed.error)throw reviewed.error;
   if(!sameConfig(value.config,config)||value.question!==question||!reviewed.current)throw Error('展开时权限或版本已变化，请重新打开');
   active.throwIfAborted();
   signal.throwIfAborted();
   return value.item;
 };
 // Schedule the full workspace's metadata requests only for the same
 // in-flight click. The consumer still verifies the receipt after rows.
 take.hint=()=>{
   if(!pending||signal.aborted||hit.draft||hit.personal||hit.continued)return null;
   pending.then(({value})=>{if(value&&!signal.aborted)void reviewAtHandoff()});
   return hit.member?null:hit;
 };
 if(present)take.ready=pending.then(({error})=>{if(error)throw error});
 return take;
}
