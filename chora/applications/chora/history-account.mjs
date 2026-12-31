// The server's getCur result is authoritative. Host display metadata may only
// veto a stale browser context, never grant access to a different scope.
// Start at component setup. Only an outstanding lookup may be shared, never a
// settled identity. A later attempt rechecks the server even after an error.
export function startupIdentity(read){
 let pending=read();
 const clear=()=>{pending=undefined};
 pending.then(clear,clear);
 return ()=>pending??read();
}

const userKey='data_agent_user';
const historyKey=/^chora-history-(?:preview|kinds|position)-v1:(\[.*\])$/;
function matches(store,actor){
 try{
   const user=JSON.parse(store.getItem(userKey));
   return !!user&&String(user.userId??user.id)===actor.id&&
     (user.domainId==null||String(user.domainId)===actor.domainId);
 }catch{return false}
}

function purge(store,actor,own){
 for(let i=store.length-1;i>=0;i--){
   const key=store.key(i),match=historyKey.exec(key);
   if(!match)continue;
   let scope;
   try{scope=JSON.parse(match[1])}catch{continue}
   if(!Array.isArray(scope)||scope.length!==4)continue;
   if((scope[0]===actor.domainId&&scope[1]===actor.id)===own)store.removeItem(key);
 }
}

export function accountStorage(store,actor,events,life,expired){
 let invalid=false;
 function current(){
   if(invalid||life.aborted)return false;
   if(matches(store,actor))return true;
   invalid=true;
   try{purge(store,actor,true)}
   finally{expired()}
   return false;
 }
 if(!current())throw Error('账号已切换，请重新进入地理。');
 purge(store,actor,false);
 const check=()=>{current()};
 events.addEventListener('storage',event=>{
   if(event.key===null||event.key===userKey)check();
 },{signal:life});
 for(const name of ['pagehide','pageshow','focus'])events.addEventListener(name,check,{signal:life});
 return {
   getItem:key=>current()?store.getItem(key):null,
   setItem(key,value){if(current())store.setItem(key,value)},
   removeItem(key){if(current())store.removeItem(key)}
 };
}
