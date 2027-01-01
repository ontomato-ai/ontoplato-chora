import {previewStart,latestMap,confirmedTurn,visibleTurn} from './preview-start.mjs';
import {historyPreview} from './history-preview.mjs';
import {verifiedApplicationOrigin,indexApplications,analysisThread} from './application-origin.mjs';
import {accountStorage,startupIdentity} from './history-account.mjs';
import {defineComponent,onBeforeUnmount} from 'vue';
import {usePanelContext} from '@ontomato/sdk/panel';
import {request} from '../../src/spatial-assets.mjs';
import {mapAccess} from './access.mjs';
import {identity} from '../../portable/current-user.mjs';
import {historyPosition} from './history-position.mjs';
import {analysisSources,analysisWork,sessionPurpose} from './history-reader.mjs';

import {historyRequests} from './history-requests.mjs';
export const ChoraHistory=defineComponent({name:'ChoraHistory',setup(_,{expose}){
 performance.clearMarks('chora:history-setup');
 performance.mark('chora:history-setup');
 const controller=new AbortController(),life=controller.signal;
 const transport=historyRequests(request,life);
 const current=startupIdentity(()=>identity(transport(life)));
 const {applicationFiles,instance}=usePanelContext();
 const stop=signal=>AbortSignal.any([signal,life,AbortSignal.timeout(12000)]);
 onBeforeUnmount(()=>controller.abort());
 async function accountHistory(app,agent,expired=()=>{}){
   const actor=await current();
   life.throwIfAborted();
   const store=accountStorage(window.localStorage,actor,window,life,()=>{
     controller.abort();
     expired();
   });
   return historyPosition(store,actor,app,agent);
 }
 let previews,start;
 const preview=()=>previews??=historyPreview(instance,applicationFiles,life,start??=previewStart());
 expose({
   get entryCard(){return preview().entryCard},
   analysisThread(origin,agent,signal,create){
     const s=stop(signal);
     return analysisThread(applicationFiles,transport(s),origin,agent,s,create);
   },
   async indexApplications(id,agent,refs,signal){
     const s=stop(signal);
     return indexApplications(applicationFiles,await identity(transport(s)),id,agent,refs,s);
   },
   async applicationOrigin(ref,agent,signal){
     const s=stop(signal),api=transport(s);
     return verifiedApplicationOrigin(applicationFiles,api,await identity(api),ref,agent,s);
   },
   accountHistory,historyPosition:accountHistory,
   sessionPurpose(id,agent,signal,runs,pending){
     const s=stop(signal);
     return sessionPurpose(transport(s),id,agent,s,runs,pending);
   },
   async checkHistoryMap(ref,signal){
     const s=stop(signal);
     const read=transport(s);
     const grant=await mapAccess((path,options)=>options?.method==='POST'?
       request(path,'POST',options.body,{signal:s}):read(path),ref,instance?.manifest?.components);
     s.throwIfAborted();
     return grant;
   },
   analysisWork(id,agent,paths,signal,cache){
     const s=stop(signal);
     const requestHistory=transport(s);
     let prepareImage,turn;
     const work=analysisWork(async path=>{
       const history=await requestHistory(path);
       if(path==='/api/assistant/sessions/'+id&&!document.hidden){
         performance.clearMarks('chora:history-response');
         performance.mark('chora:history-response');
         turn=latestMap(history,id,agent);
         if(turn){
           const {read}=preview();
           prepareImage=start.prepare(turn,s,read);
         }
         if(!confirmedTurn(history,turn,agent))prepareImage=undefined;
       }
       return history;
     },applicationFiles,id,agent,paths,s,cache);
     return {...work,prepareImage:(history,canShow)=>{
       if(s.aborted||document.hidden||!turn||!prepareImage)return;
       if(visibleTurn(history,turn,agent)&&canShow(turn.runId)){
         performance.clearMarks('chora:history-permit');
         performance.mark('chora:history-permit');
         prepareImage();
       }
     }};
   },
   analysisSources(id,agent,paths,signal){
     const s=stop(signal);
     return analysisSources(transport(s),applicationFiles,id,agent,paths,s);
   }
 });
 return ()=>null;
}});
