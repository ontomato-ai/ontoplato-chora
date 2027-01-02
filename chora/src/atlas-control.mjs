import {atlasFor,setAtlas,registerAtlas,atlasSource,atlasShelf,planAtlas,downloadAtlas} from './region-atlas.mjs';
import {draw} from './region-control.mjs';

function el(tag,text=''){
 const item=document.createElement(tag);item.textContent=text;return item;
}
function action(text,fn){
 const b=el('button',text);b.type='button';b.onclick=fn;
 b.style.cssText='padding:5px 10px;margin:4px 5px 4px 0;background:#edf4fb;color:#185c99;border:1px solid #c9dced;border-radius:5px;font:inherit;cursor:pointer;height:auto;width:auto';
 return b;
}
function inside(row,[x,y]){
 const [w,s,e,n]=row.bounds;
 return x>=w&&x<=e&&y>=s&&y<=n;
}
export function atlasControl(map,lib,root,button,store,activate,manage){
 registerAtlas(lib);
 const status=el('div'),life=new AbortController();
 status.style.cssText='padding:4px 7px;background:#f6faff;color:#285479;border-radius:5px';
 status.hidden=true;root.prepend(status);
 let shelf,preferred,target,task,stop;
 let identity;
 const scope=store.scope().then(async id=>{
   identity=id;shelf=atlasShelf(id);preferred=shelf.current();
   if(preferred&&!await caches.has('chora-atlas-v1-'+preferred.id))preferred=undefined;
   match();
 })
   .catch(()=>{if(!life.signal.aborted)console.warn('无法读取本机区域目录')});
 function apply(row){
   if(life.signal.aborted||row?.id===atlasFor(map)?.id)return;
   setAtlas(map,row);
   activate(row?atlasSource(row,'v'):null);
   status.hidden=!row;
   if(row)status.textContent='本机离线 · '+row.name;
 }
 function match(){
   if(!preferred||life.signal.aborted)return;
   const center=map.getCenter();
   const point=target??[center.lng,center.lat];
   if(inside(preferred,point))apply(preferred);
   else if(atlasFor(map)&&atlasFor(map).id!==preferred.id)apply(null);
   else if(map.getZoom()>5)apply(null);
 }
 map.on('chora-target',e=>{target=e.point;match()});
 map.on('moveend',match);
 map.on('remove',()=>{life.abort();task?.abort();stop?.();dialog.remove()});
 const dialog=el('dialog'),note=el('p'),count=el('p'),list=el('section');
 if(!manage)return;
 dialog.style.cssText='position:fixed;inset:0;margin:auto;padding:20px;width:min(420px,90vw);max-height:84vh;overflow:auto;border:1px solid #d7e1eb;border-radius:10px;background:white;color:#22354a;font:14px/1.5 system-ui;box-shadow:0 8px 32px #102d4930';
 for(const key of ['click','dblclick','mousedown','wheel','touchstart'])dialog.addEventListener(key,e=>e.stopPropagation());
 const input=(label,value,type='number')=>{
   const field=el('input');field.type=type;field.value=value;field.setAttribute('aria-label',label);
   field.style.cssText='width:'+(type==='text'?190:72)+'px;padding:5px;border:1px solid #bdccda;border-radius:4px;color:#203449;background:white;margin:4px';
   field.oninput=estimate;return field;
 };
 const name=input('区域名称','','text'),min=input('起始级别',6),max=input('详细级别',12);
 name.placeholder='自定义名称';name.maxLength=40;
 const coords=['西','南','东','北'].map(k=>input(k,0));
 const spec=()=>({name:name.value.trim()||'区域 '+new Date().toLocaleDateString(),bounds:coords.map(c=>c.valueAsNumber),min:min.valueAsNumber,max:max.valueAsNumber});
 function estimate(){
   const {bounds,min,max}=spec();
   try{
     const p=planAtlas(bounds,min,max);
     count.textContent='卫星 '+p.image+' · 矢量 '+p.vector+' · 地形 '+p.dem+'　共 '+p.keys.length+' 张';
     save.disabled=!!task;
   }catch(e){count.textContent=e.message;save.disabled=true}
   save.style.opacity=save.disabled?'0.45':'1';
 }
 function bounds(box){coords.forEach((c,i)=>c.value=box[i].toFixed(6));estimate()}
 function choose(row){
   shelf.select(row);preferred=row;
   if(row)match();else apply(null);
   render();
 }
 function render(){
   list.replaceChildren();
   for(const row of shelf.rows()){
     const block=el('section');
     block.style.cssText='border-top:1px solid #e1e7ec;padding:10px 0';
     const selected=preferred?.id===row.id;
     const remove=action('删除',async()=>{
       if(remove.textContent==='删除'){remove.textContent='确认删除';return}
       try{if(selected)choose(null);await shelf.remove(row);render()}catch{note.textContent='删除失败，请重新打开管理器'}
     });
     block.append(el('strong',row.name),el('div',row.bounds.map(v=>v.toFixed(4)).join(' / ')),
       el('div',row.min+'–'+row.max+' 级 · '+row.count+' 张 · '+(row.bytes/1e6).toFixed(2)+' MB'),
       action(selected?'停用':'启用',()=>choose(selected?null:row)),
       action('定位',()=>{dialog.close();map.fitBounds(row.bounds,{padding:32,duration:0})}),remove);
     list.append(block);
   }
 }
 const cancel=action('取消下载',()=>task?.abort());cancel.hidden=true;
 note.setAttribute('role','status');
 const save=action('下载到本机',async()=>{
   if(!shelf||task)return;
   task=new AbortController();cancel.hidden=false;estimate();
   note.textContent='获取公开瓦片目录…';
   try{
     if(await store.scope()!==identity)throw Error('身份已变更，请重新打开');
     const row=await downloadAtlas(identity,spec(),task.signal,(n,total,b)=>{
       note.textContent='已下载 '+n+' / '+total+' · '+(b/1e6).toFixed(2)+' MB';
     });
     choose(row);note.textContent='已保存并启用，进入范围后自动使用';
   }catch(e){note.textContent=task.signal.aborted?'已取消下载':'下载失败，请检查网络或缩小区域。'+e.message}
   finally{task=null;cancel.hidden=true;estimate()}
 });
 save.style.background='#0966bd';save.style.color='white';
 dialog.append(el('strong','本机离线区域'),el('p','NASA 卫星概览至 8 级，OpenFreeMap 矢量至 14 级，真实地形至 12 级。最多 360 张、50 MB。仅本浏览器使用。'),
   '名称 ',name,el('br'),action('框选范围',()=>{dialog.close();stop=draw(map,b=>{bounds(b);dialog.showModal()})}),
   action('当前视野',()=>bounds(map.getBounds().toArray().flat())),el('br'),
   ...coords.flatMap((c,i)=>[el('span','西南东北'[i]),c]),el('br'),'级别 ',min,' 至 ',max,count,save,cancel,action('关闭',()=>dialog.close()),note,list);
 const legacy=el('details');
 legacy.append(el('summary','其他矢量底图工具'));
 dialog.append(legacy);
 map.getContainer().append(dialog);
 button('离线区域',async()=>{
   map.fire('chora-pause-tour');
   if(!task)bounds(map.getBounds().toArray().flat());
   dialog.showModal();await scope;
   if(shelf)render();else note.textContent='当前无法读取本机区域目录';
 });
 return (label,run)=>{
   const b=action(label,()=>{
     if(preferred)choose(null);
     dialog.close();run();
   });
   legacy.append(b);return b;
 };
}
