import {h,ref,shallowRef,watch} from 'vue';

const limit=50;
const fields={height:'高度倍数',radius:'半径',size:'大小',visible:'显示',width:'线宽',opacity:'不透明度',
  color:'颜色',stroke:'描边',fontSize:'字号',speed:'动画速度',name:'名称',background:'底图',palette:'色板',
  position:'位置',row:'行',column:'列',side:'区域',minZoom:'最小缩放',maxZoom:'最大缩放'};
const groups={layers:'图层',nodes:'组件',maps:'地图'};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const short=value=>String(value).slice(0,100);
const display=v=>v==null?'默认':typeof v==='boolean'?(v?'是':'否'):typeof v==='object'?'自定义':short(v);

export function describeEdit(before,after){
 const changes=[];
 if(before.title!==after.title)changes.push('地图名称 · '+short(before.title)+' → '+short(after.title));
 for(const [key,kind] of Object.entries(groups)){
   const previous=new Map((before[key]||[]).map(x=>[x.id,x]));
   for(const item of after[key]||[]){
     const old=previous.get(item.id);
     previous.delete(item.id);
     if(same(old,item))continue;
     const target=kind+' · '+short(old?.name||item.name||item.id);
     if(!old){changes.push('添加'+target);continue}
     const values=Object.entries(fields).filter(([k])=>!same(old[k],item[k]))
       .map(([k,label])=>label+' '+display(old[k])+' → '+display(item[k]));
     changes.push(target+' · '+(values.join('，')||'属性已调整'));
   }
   for(const item of previous.values())changes.push('移除'+kind+' · '+short(item.name||item.id));
   if(!same(before[key],after[key])&&same(before[key]?.map(x=>x.id).sort(),after[key]?.map(x=>x.id).sort())&&
     !same(before[key]?.map(x=>x.id),after[key]?.map(x=>x.id)))changes.push(kind+'顺序已调整');
 }
 if(!same(before.filterBindings,after.filterBindings))changes.push('联动规则已调整');
 return changes.join('；').slice(0,400)||'地图配置已调整';
}
export function journalFile(draft){
 if(!/^chora-edit-[a-f0-9]{32}$/.test(draft))throw Error('地图编号异常');
 return 'chora-edit-history-v1/'+draft+'.json';
}
export async function readJournal(files,path){
 try{
   const {data,metadata}=await files.readFile(path);
   if(metadata.mime!=='application/json'||data.size>256*1024)throw Error('历史文件异常');
   const value=JSON.parse(await data.text());
   if(value.path!==path||!Array.isArray(value.items)||value.items.length>limit||
     !value.items.every(r=>typeof r?.id==='string'&&typeof r.text==='string'&&r.text.length<=600&&Number.isSafeInteger(r.time)))
     throw Error('历史内容异常');
   return {items:value.items,revision:metadata.revision};
 }catch(e){if(e.status===404)return {items:[]};throw e}
}
export async function appendJournal(files,path,entry){
 for(let i=0;i<2;i++){
   const {items,revision}=await readJournal(files,path);
   if(items.some(x=>x.id===entry.id))return items;
   const updated=[entry,...items].slice(0,limit);
   try{
     await files.writeFile(path,JSON.stringify({path,items:updated}),revision?{ifMatch:revision}:{ifNoneMatch:'*'});
     return updated;
   }catch(e){if(e.status!==412||i)throw e}
 }
}
export function editJournal(state,session,files,dirty,draft){
 const path=journalFile(session.ids.draft);
 const items=shallowRef([]),error=ref(''),dialog=ref(null),syncing=ref(0);
 let queue=Promise.resolve(),cause='';
 function enqueue(task){
   syncing.value++;
   queue=queue.then(task).catch(()=>{error.value='编辑历史同步失败，请检查连接。当前地图仍可编辑。'})
     .finally(()=>{syncing.value--});
 }
 function add(text){
   const entry={id:crypto.randomUUID(),time:Date.now(),revision:draft.value?.revision??null,text};
   items.value=[entry,...items.value].slice(0,limit);
   if(files)enqueue(async()=>{items.value=await appendJournal(files,path,entry)});
 }
 watch(()=>JSON.stringify(state.p),(raw,old)=>{
   const prefix=cause;cause='';
   if(!state.edit.value&&!prefix)return;
   add(prefix+describeEdit(JSON.parse(old),JSON.parse(raw))+(dirty.value?' · 当时未保存':' · 已回到原配置'));
 });
 function show(){
   dialog.value.showModal();
   if(files)enqueue(async()=>{items.value=(await readJournal(files,path)).items});
 }
 function renderDialog(){
   return h('dialog',{ref:dialog,class:'ce-edit-log','aria-label':'地图编辑历史'},[
     h('header',[h('strong','编辑历史'),h('button',{type:'button',onClick:()=>dialog.value.close()},'关闭')]),
     h('p',state.p.title+' · '+(dirty.value?'有未保存修改':draft.value?'草稿 v'+draft.value.revision:'会话原图')),
     h('small',files?'仅本人可见 · 最近 50 项 · 记录不包含可恢复的地图快照':'仅本次打开期间可见'),
     error.value?h('p',{role:'alert'},error.value):null,
     syncing.value?h('p',{role:'status'},'同步中…'):null,
     !items.value.length&&!syncing.value&&!error.value?h('p','还没有编辑记录'):null,
     h('ol',items.value.map(item=>h('li',{key:item.id},[h('time',new Date(item.time).toLocaleString('zh-CN')+(Number.isSafeInteger(item.revision)?' · 草稿 v'+item.revision:'')),h('div',item.text)])))
    ]);
 }
 function render(){
   return [h('button',{type:'button',onClick:show,'aria-label':'编辑历史'},error.value?'编辑历史 · 同步失败':'编辑历史'),renderDialog()];
 }
 return {render,renderDialog,show,mark(label){cause=label+' · '},saved(revision){add('已保存草稿 v'+revision)}};
}
