import {watch,ref,onBeforeUnmount} from 'vue';
import {keySelector} from '../src/multi/model.mjs';
import {prepareDashboard} from './auto-dashboard.mjs';

export function selectionSync(session,s,draft,link,dirty,pending,props){
 const status=ref('');
 let popup,url,timer,running=false,closed=false,queued=false;
 const allowed=()=>!closed&&session.editable&&draft.value&&!dirty.value&&!pending.value&&
   props.currentSource()===session.sourceRef&&s.p.nodes.filter(keySelector).length===2;
 const selection=()=>JSON.stringify(s.p.nodes.filter(keySelector).map(n=>
   s.filters.get(n.id)?.values?.[0]??n.config.initialValue));
 function open(event){
   if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   url=event.currentTarget.href;
   const handle=window.open(url,'_blank');
   if(handle){handle.opener=null;popup=handle;event.preventDefault()}
 }
 async function refresh(path,ids,board){
   if(typeof BroadcastChannel==='function'){
     const channel=new BroadcastChannel('dashboard-cards-v1');
     const request=crypto.randomUUID();
     try{
       const acknowledged=await new Promise(resolve=>{
         const timer=setTimeout(()=>resolve(false),400);
         channel.onmessage=({data})=>{if(data?.acknowledged===request){clearTimeout(timer);resolve(true)}};
         channel.postMessage({board,ids,request});
       });
       if(acknowledged)return;
     }finally{channel.close()}
   }
   if(!popup||popup.closed)return;
   try{
     if(popup.location.href===url&&popup.location.hash==='#'+path)popup.location.reload();
   }catch{status.value='已同步，请刷新仪表盘页面'}
 }
 async function run(){
   if(running||!allowed())return;
   running=true;
   const selected=selection(),saved=draft.value,write=queued;
   queued=false;
   if(write&&link.value)status.value='仪表盘同步中…';
   const current=()=>allowed()&&selected===selection()&&draft.value===saved;
   try{
     const scope=await prepareDashboard(session,s.data.value,s.filters,true);
     if(!current())return;
     if(!scope.values){
       status.value=scope.board&&scope.stats.kind==='pair'?'更新一次仪表盘即可开启联动':'';
       return;
     }
     const path='/dashboards?dashboardId='+scope.board.id;
     if(link.value&&link.value.path!==path)throw Error('目标已变化');
     if(!link.value)link.value={path};
     if(!write){
       status.value=scope.mode==='verify'?'仪表盘联动已开启':'切换后同步仪表盘';
       return;
     }
     status.value='仪表盘同步中…';
     const guard=()=>{if(!allowed()||draft.value!==saved)throw Error('草稿已变化')};
     const result=await session.native(s.p,props.validate,scope,guard,{signal:new AbortController().signal,progress:()=>{}});
     if(current()){status.value='仪表盘已同步';await refresh(path,result.ids,scope.board.id)}
   }catch(e){
     if(current()&&(write||link.value))status.value='联动未确认，请核对仪表盘';
   }finally{
     running=false;
     if(queued&&!closed)schedule();
   }
 }
 function schedule(){clearTimeout(timer);timer=setTimeout(run,160)}
 watch(selection,()=>{if(allowed()){queued=true;schedule()}});
 watch([draft,()=>link.value?.cards,pending],()=>{if(allowed())schedule()},{immediate:true});
 onBeforeUnmount(()=>{closed=true;clearTimeout(timer)});
 return {status,open};
}
