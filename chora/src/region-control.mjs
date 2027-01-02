import {regionFollower} from './region-match.mjs';
import {regionKeys} from './detail-region.mjs';

const el=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node};
export function draw(map,done){
 const host=map.getContainer(),cover=el('div'),box=el('div');
 cover.style.cssText='position:absolute;inset:0;z-index:4;cursor:crosshair;touch-action:none;background:#2342';
 box.style.cssText='position:absolute;border:2px solid #1262cc;background:#4ba3ff40;pointer-events:none';
 const cancel=el('button','取消框选');
 cancel.style.cssText='position:absolute;top:8px;left:8px;padding:8px;background:white;color:#16435b';
 cover.append(box,cancel);host.append(cover);
 let start;
 map.stop();
 for(const event of ['mousedown','dblclick','click','touchstart','touchmove','wheel','contextmenu'])
   cover.addEventListener(event,e=>{e.stopPropagation();if(event==='wheel')e.preventDefault()},{passive:false});
 const stop=()=>cover.remove();
 cancel.onclick=stop;
 cover.onkeydown=e=>{if(e.key==='Escape')stop()};
 cancel.focus();
 const xy=e=>{
   const r=cover.getBoundingClientRect();
   return [Math.min(r.width,Math.max(0,e.clientX-r.left)),Math.min(r.height,Math.max(0,e.clientY-r.top))];
 };
 cover.onpointerdown=e=>{
   if(e.target===cancel)return;
   e.stopPropagation();start=xy(e);cover.setPointerCapture(e.pointerId);
 };
 cover.onpointermove=e=>{
   if(!start)return;
   const [x,y]=xy(e);
   Object.assign(box.style,{left:Math.min(start[0],x)+'px',top:Math.min(start[1],y)+'px',width:Math.abs(start[0]-x)+'px',height:Math.abs(start[1]-y)+'px'});
 };
 cover.onpointercancel=stop;
 cover.onpointerup=e=>{
   if(!start)return;
   const [x,y]=xy(e),[a,b]=start;
   if(Math.min(Math.abs(x-a),Math.abs(y-b))<4){start=null;return}
   const pts=[[a,b],[a,y],[x,b],[x,y]].map(p=>map.unproject(p));
   const xs=pts.map(p=>p.lng),ys=pts.map(p=>p.lat);
   stop();done([Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]);
 };
 return stop;
}
export function regionControl(map,root,button,store,apply,canSwitch){
 const dialog=el('dialog'),note=el('p'),list=el('section'),count=el('p');
 for(const event of ['click','mousedown','wheel','dblclick','touchstart'])dialog.addEventListener(event,e=>e.stopPropagation());
 dialog.style.cssText='position:fixed;inset:0;margin:auto;background:white;color:#183849;width:min(390px,90vw);max-height:80vh;overflow:auto;border:1px solid #cedde3;border-radius:12px;padding:20px;font:14px/1.6 system-ui;box-shadow:0 8px 28px #16364133';
 note.setAttribute('role','status');
 let busy=false,stop,dead=false,failed=false,paused=false,automatic=false;
 const view=()=>map.getBounds().toArray().flat();
 let bounds=view();
 const input=(name,value)=>{
   const field=el('input');
   field.type='number';field.min='0';field.max='14';field.value=value;
   field.setAttribute('aria-label',name);field.style.cssText='width:58px;padding:4px;border:1px solid #acbcc3;background:white;color:#163641';
   field.oninput=estimate;
   return field;
 };
 const min=input('最小级别',6),max=input('最大级别',14);
 const spec=()=>({bounds:bounds.map(v=>+v.toFixed(7)),min:min.valueAsNumber,max:max.valueAsNumber});
 function btn(text,fn){
   const b=el('button',text);b.type='button';b.onclick=fn;
   b.style.cssText='background:#e8f2f8;color:#12516c;font:inherit;padding:6px 10px;margin:4px 5px 4px 0;border:0;border-radius:5px;cursor:pointer;width:auto;height:auto';
   return b;
 }
 function estimate(){
   try{
     const n=regionKeys(spec().bounds,spec().min,spec().max).length;
     count.textContent=bounds.map(v=>v.toFixed(4)).join(' / ')+' · '+n+' 张'+(n>120?'，请缩小范围':'');
     save.disabled=n>120||busy;
   }catch(e){count.textContent=e.message;save.disabled=true}
   save.style.opacity=save.disabled?'0.5':'1';
 }
 async function run(fn){
   if(busy)return;
   busy=true;estimate();
   try{await fn()}catch(e){
     note.textContent=e.status===403?'当前账号无权执行此操作':'操作失败，请检查服务权限和网络或缩小范围后重试';
   }finally{busy=false;estimate()}
 }
 async function reload(){
   const rows=await store.list();
   list.replaceChildren(el('strong','我的区域包 · '+rows.length));
   for(const row of rows){
     const section=el('div'),[w,s,e,n]=row.bounds;
     section.style.cssText='padding:8px 0;border-bottom:1px solid #dce5e9';
     const label=el('div',[(w+e)/2,(s+n)/2].map(v=>v.toFixed(4)).join(', ')+' · '+row.min+'–'+row.max+' 级 · '+new Date(row.stamp).toLocaleString());
     const use=btn('打开',()=>run(async()=>{
       note.textContent='正在核验并读取…';apply(await store.open(row),true);dialog.close();
     }));
     const del=btn('删除',()=>run(async()=>{
       if(del.textContent==='删除'){del.textContent='确认删除此包';return}
       await store.remove(row);note.textContent='已删除服务端文件';await reload();
     }));
     const controls=el('div');controls.append(use,del);section.append(label,controls);list.append(section);
   }
 }
 const save=btn('准备离线包',()=>run(async()=>{
   note.textContent='正在由服务端下载并校验，请保持应用打开…';
   const pack=await store.prepare(spec());
   note.textContent='已保存至服务器 · '+Object.keys(pack.tiles).length+' 张 · '+pack.version;
   await reload();
 }));
 save.style.background='#126582';save.style.color='white';
 const close=btn('关闭',()=>dialog.close());
 dialog.append(el('strong','详细底图缓存'),el('p','框选后由平台从 OpenFreeMap 下载公开瓦片。单次最多 120 张、50 MB。仅当前账号可用。'),
   btn('框选区域',()=>{if(!busy){dialog.close();stop=draw(map,box=>{bounds=box;estimate();dialog.showModal()})}}),
   btn('当前视野',()=>{bounds=view();estimate()}),count,'级别 ',min,' 至 ',max,el('br'),save,close,note,list);
 map.getContainer().append(dialog);
 button('区域缓存',()=>{
   if(!busy){bounds=view();estimate();note.textContent='';void run(reload)}
   dialog.showModal();
 });
 const error=el('div','区域缓存不可用，保留概览');error.hidden=true;error.style.background='white';root.prepend(error);
 const globe=()=>map.getProjection?.()?.type==='globe';
 const follower=regionFollower({
   store,view:()=>[map.getCenter().lng,map.getCenter().lat,map.getZoom()],
   enabled:()=>!busy&&!paused&&!dead&&canSwitch()&&(failed||globe()||automatic),
   show:pack=>{apply(pack,false);automatic=true;error.hidden=true},
   clear:()=>{automatic=false;apply(null,false)},
   error:()=>{error.hidden=false}
 });
 let timer;
 function schedule(){
   clearTimeout(timer);
   if(automatic&&!globe()&&!failed){follower.reset();automatic=false;apply(null,false);return}
   if(globe()||failed)timer=setTimeout(()=>void follower.match(),100);
 }
 map.on('moveend',schedule);
 map.on('chora-projection',()=>{paused=false;schedule()});
 map.on('remove',()=>{dead=true;clearTimeout(timer);follower.reset();stop?.();dialog.remove();store.dispose()});
 const network=ok=>{failed=!ok;error.hidden=true;if(failed)schedule()};
 network.reset=manual=>{clearTimeout(timer);follower.reset();automatic=false;paused=!!manual;failed=false;error.hidden=true};
 return network;
}
