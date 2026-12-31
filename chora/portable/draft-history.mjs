import {defineComponent,h,ref,shallowRef} from 'vue';
import {sameConfig} from '../src/spatial-assets.mjs';
import {plain} from '../src/multi/model.mjs';
import {identity,portablePlan} from './protocol.mjs';

function folder(id){
 if(!/^chora-edit-[a-f0-9]{32}$/.test(id))throw Error('地图编号无效');
 return 'chora-draft-versions-v1/'+id+'/';
}
async function versions(files,id){
 const prefix=folder(id),seen=new Set(),rows=[];
 let cursor;
 do{
   const page=await files.listFiles({prefix,limit:100,...cursor&&{cursor}});
   for(const e of page.entries){
     if(!e.path.startsWith(prefix)||!e.revision||!/^v[1-9]\d*\.json$/.test(e.path.slice(prefix.length)))throw Error('历史版本路径异常');
     rows.push({...e,number:Number(e.path.slice(prefix.length+1,-5))});
   }
   cursor=page.nextCursor;
   if(cursor&&seen.has(cursor))throw Error('历史版本分页重复');
   seen.add(cursor);
 }while(cursor);
 return rows.sort((a,b)=>b.number-a.number);
}
export async function removeHistory(files,id){
 const entries=await versions(files,id);
 for(const entry of entries)await files.remove(entry.path,{ifMatch:entry.revision});
}
export async function keepVersion(files,session,prior){
 if(!files||!prior||prior.revision===session.draft.revision||!prior.plan.choraLayers)return;
 const id=session.ids.draft;
 const value={id,owner:session.actor,revision:prior.revision,plan:portablePlan(prior.plan)};
 const path=folder(id)+'v'+prior.revision+'.json';
 if(!sameConfig(await identity(session.api),session.actor))throw Error('当前身份已变化');
 const receipt=await files.writeFile(path,JSON.stringify(value),{ifNoneMatch:'*'});
 const {metadata,data}=await files.readFile(path);
 if(!receipt.revision||metadata.revision!==receipt.revision||!sameConfig(JSON.parse(await data.text()),value))
   throw Error('历史版本未确认');
}
export async function recoverVersion(files,session,entry){
 const id=session.ids.draft;
 if(entry.path!==folder(id)+'v'+entry.number+'.json'||entry.number>=session.draft.revision)throw Error('版本不可恢复');
 const {metadata,data}=await files.readFile(entry.path);
 const v=JSON.parse(await data.text());
 if(entry.revision!==metadata.revision||v.id!==id||v.revision!==entry.number||!sameConfig(v.owner,session.actor)||
   !sameConfig(await identity(session.api),session.actor))throw Error('历史版本已变化');
 const plan=portablePlan(v.plan);
 for(const key of ['sources','relations','choraLayers'])if(!sameConfig(plan[key],session.draft.plan[key]))throw Error('来源不一致');
 return plan;
}
export const Versions=defineComponent({props:['files','session','state','disabled','validate'],setup(props){
 const rows=shallowRef(),busy=ref(false),message=ref('');
 async function load(entry){
   if(busy.value||props.disabled)return;
   busy.value=true;message.value='';
   const {files,session,state}=props;
   const before=plain(state.p);
   try{
     if(!entry){rows.value=await versions(files,session.ids.draft);return}
     const plan=await recoverVersion(files,session,entry);
     await props.validate(plan);
     if(props.disabled||!sameConfig(before,plain(state.p)))throw Error('编辑中');
     state.reset();
     plan.maps=plan.maps.map(map=>{
       const old=state.p.maps.find(m=>m.id===map.id);
       if(!old)return map;
       for(const k of Object.keys(old))if(!Object.hasOwn(map,k))delete old[k];
       return Object.assign(old,map);
     });
     for(const k of Object.keys(state.p))if(!Object.hasOwn(plan,k))delete state.p[k];
     Object.assign(state.p,plan);
     state.active.value=plan.layers.at(-1)?.id;
     rows.value=null;
   }catch{message.value='无法核实历史版本、权限或数据，已保留当前编辑。'}
   finally{busy.value=false}
 }
 const button=(label,click)=>h('button',{type:'button',disabled:busy.value||props.disabled,onClick:click},label);
 return ()=>[
   button('版本历史',()=>rows.value?rows.value=null:load()),
   rows.value?h('section',{class:'ce-inline-review'},[
     h('small',rows.value.length?'恢复后只修改当前画布，保存草稿后生效。':'尚无可恢复版本。'),
     ...rows.value.map(entry=>button('恢复 v'+entry.number,()=>load(entry))),
     button('关闭历史',()=>rows.value=null)
   ]):null,
   message.value?h('small',{role:'status'},message.value):null
 ];
}});
