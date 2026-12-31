import {regionStore} from './regions/store.mjs';
import {defineComponent,h,ref,shallowRef,onBeforeUnmount} from 'vue';
import {identity} from '../../portable/protocol.mjs';
import {design,verifyDesign} from '../../geo-agent/design.mjs';
import {Composer} from '../../src/multi/page.mjs';
import {sessionTiles} from './session-tiles.mjs';
import {listBackups,saveBackup,restoreBackup,checkBackup} from './demo-backup.mjs';

export const DemoBackups=defineComponent({
 props:['api','files','session','actor'],
 setup(props){
   const box=ref(),busy=ref(false),message=ref(''),entries=shallowRef([]),record=shallowRef(),view=shallowRef();
   let actor,timer,controller,checking=false;
   function clear(){
     clearInterval(timer);controller?.abort();record.value=null;view.value=null;entries.value=[];busy.value=false;
     document.removeEventListener('visibilitychange',guard);
     window.removeEventListener('focus',guard);
   }
   async function guard(){
     if(checking||!box.value?.open)return;
     const current=controller;
     checking=true;
     try{await checkBackup(props.api,actor,record.value?.turns)}
     catch{if(current===controller){clear();message.value='权限核验失败，已隐藏备份。请关闭后重试。'}}
     finally{checking=false}
   }
   async function task(fn){
     if(busy.value||controller?.signal.aborted)return;
     const {signal}=controller;
     busy.value=true;message.value='正在核验…';
     try{
       const status=await fn(signal);
       if(!signal.aborted)message.value=status;
     }catch{
       if(!signal.aborted){
         record.value=null;view.value=null;
         message.value='操作未完成。请检查权限、原轮次是否为完整组合专题及当前数据来源。';
       }
     }finally{if(!signal.aborted)busy.value=false}
   }
   async function reload(signal){
     const rows=await listBackups(props.api,props.files,actor);
     signal.throwIfAborted();entries.value=rows;
   }
   function open(){
     clear();controller=new AbortController();
     box.value.showModal();
     task(async signal=>{
       actor=props.actor??await identity(props.api);
       await reload(signal);
       timer=setInterval(guard,5000);
       document.addEventListener('visibilitychange',guard);
       window.addEventListener('focus',guard);
       return entries.value.length?'':'暂无备份';
     });
   }
   function save(){
     task(async signal=>{
       const row=await saveBackup(props.api,props.files,actor,props.session,signal);
       const restored=await restoreBackup(props.api,props.files,actor,row);
       await reload(signal);
       return '已备份并回读 · '+restored.turns.length+' 轮';
     });
   }
   function recover(row){
     task(async signal=>{
       const entry=await restoreBackup(props.api,props.files,actor,row);
       signal.throwIfAborted();record.value=entry;view.value=null;
       return '已恢复只读副本 · '+entry.turns.length+' 轮';
     });
   }
   function show(turn){
     task(async signal=>{
       view.value=null;
       await checkBackup(props.api,actor,record.value.turns);
       const item=await design(props.api,turn.config,turn.prompt,signal);
       verifyDesign(turn.facts,item.facts,turn.version);
       const tileStore=await sessionTiles(item.plan,item.data,item.config,signal);
       await checkBackup(props.api,actor,record.value.turns);
       signal.throwIfAborted();view.value={...item,tileStore};
       return '已按当前权限重新取数 · 只读';
     });
   }
   function discard(row){
     if(!window.confirm('仅移除此备份版本？原对话、草稿和其他版本均保留。'))return;
     task(async signal=>{
       await checkBackup(props.api,actor);signal.throwIfAborted();
       await props.files.remove(row.path,{ifMatch:row.revision});
       await reload(signal);return '已移除该备份版本';
     });
   }
   onBeforeUnmount(clear);
   const button=(label,onClick)=>h('button',{type:'button',onClick,disabled:busy.value,style:'padding:6px 10px;margin:4px;border-radius:6px;background:#e5f2fa;color:#13496a;border:0;width:auto;height:auto;cursor:pointer'},label);
   const line={style:'padding:10px 0;border-bottom:1px solid #d7e3eb;white-space:pre-wrap;overflow-wrap:anywhere'};
   return ()=>[h('button',{type:'button',onClick:open},props.session?'备份对话':'对话备份'),
     h('dialog',{ref:box,class:'chora-demo-backups',onClose:clear,
       style:'position:fixed;inset:0;margin:auto;width:min(920px,92vw);height:auto;max-height:86vh;overflow:auto;background:white;color:#1b3747;border-radius:12px;padding:20px;border:1px solid #cfdae2;box-shadow:0 12px 42px #19364a33;font:14px/1.6 system-ui;text-align:left;white-space:normal'},[
       h('button',{type:'button',style:'float:right',onClick:()=>box.value.close()},'关闭备份'),
       h('strong','演示对话备份'),
       h('p','保留完整组合专题的提问、最终回复和制图配置。仅本人可回放，不包含工具记录、原附件或业务明细表。'),
       h('p',{role:'status'},message.value),
       record.value?button('返回备份列表',()=>{record.value=null;view.value=null;message.value=''}):props.session?button('备份当前对话',save):null,
       record.value?record.value.turns.map((turn,i)=>h('section',line,[h('strong','第 '+(i+1)+' 轮 · '+turn.question),h('p',turn.answer),button('回放第 '+(i+1)+' 轮地图',()=>show(turn))])):
         entries.value.map(row=>h('div',{...line,'data-backup':row.session},[new Date(row.stamp).toLocaleString()+' · 会话尾号 '+row.session.slice(-6),
            button('恢复副本',()=>recover(row)),button('移除此版本',()=>discard(row))])),
       view.value?h('section',{class:'ce-root ce-map-view xp-design',style:'height:62vh;overflow:auto'},[
         h(Composer,{plan:view.value.plan,reader:async s=>view.value.data[s.id],adapters:{regions:()=>regionStore(props.files,()=>props.api,()=>actor),externalRefresh:true,readOnly:true,lockSources:true,tileStore:view.value.tileStore}})]):null
     ])];
 }
});
