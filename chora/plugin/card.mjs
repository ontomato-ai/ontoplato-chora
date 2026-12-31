import {openMarket} from './market.mjs';
async function mount(host){
 const card=document.createElement('section');
 host.append(card);
 card.innerHTML=`<style>
 .chora-release{border:1px solid var(--sdk-border-color,#ddd);border-radius:12px;display:flex;align-items:center;flex-wrap:wrap;gap:16px;padding:18px 20px;font:14px/1.6 system-ui}
 .chora-release h3{font-size:17px;margin:0}.chora-release small{font-size:13px;color:var(--sdk-text-color-secondary,#676767)}
 .chora-release select,.chora-release button{font:inherit;border-radius:7px;padding:6px 13px;cursor:pointer}
 .chora-release select{color:inherit;background:transparent;border:1px solid var(--sdk-border-color,#ddd)}
 .chora-release button{background:var(--el-color-primary,#0868ef);color:white;border:0}
 .chora-release button:disabled{opacity:.6;cursor:wait}
 </style>
 <div class="chora-release"><svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><rect width="44" height="44" rx="11" fill="#e3f3ff"/><path d="M8 13l10-4 9 4 9-4v22l-9 4-9-4-10 4zM18 9v22m9-18v22" stroke="#0066d6" fill="none" stroke-width="2"/><circle cx="23" cy="21" r="4" fill="#087766" stroke="white" stroke-width="2"/></svg>
 <div style="flex:1;min-width:220px"><h3>地理 Chora</h3><small>地图工作区、编辑器、历史回放和空间分析 Skill · 新装自动创建并绑定智能体</small>
 <div role="status" aria-live="polite">正在核对已安装版本…</div></div>
 <select hidden aria-label="Chora 目标版本"></select><button hidden type="button"></button></div>`;
 const message=card.querySelector('[role=status]'),button=card.querySelector('button'),select=card.querySelector('select');
 const progress=text=>{message.textContent=text};
 function fail(error){
   progress('未完成 · '+error.message.slice(0,120)+'。请核对后重试。');
   button.disabled=false;button.hidden=false;button.textContent='重新检查';
   button.onclick=()=>{card.remove();mount(host)};
 }
 try{
   const store=await openMarket();
   if(!store){card.hidden=true;return}
   if(store.listingOnly){progress(store.notice+' · 本域尚未配置交付包');return}
   if(store.restore){
     progress('版本不一致 · 请导入本次切换前保存的恢复单，核对后继续');
     const input=document.createElement('input');
     input.type='file';input.accept='.json';input.setAttribute('aria-label','导入恢复单');
     input.onchange=async()=>{
       const file=input.files[0];
       if(!file)return;
       input.disabled=true;
       try{
         if(file.size>8192)throw Error('恢复单过大');
         const receipt=JSON.parse(await file.text());
         await navigator.locks.request('chora-market-'+store.domain,()=>store.restore(receipt));
         card.remove();await mount(host);
       }catch{input.remove();fail(Error('恢复单或当前安装状态校验失败'))}
     };
     card.querySelector('.chora-release').append(input);
     return;
   }
   const {choices,current,pending,change,domain}=store;
   const label=current?'已安装 '+current.version:'尚未安装';
   progress(pending?'上次操作未完成 · '+label:label+' · 私有插件'+(store.notice?' · '+store.notice:''));
   if(!choices.length)return;
   for(const r of choices)select.add(new Option('v'+r.version,r.version));
   select.hidden=choices.length===1;
   const chosen=()=>choices[select.selectedIndex];
   const verb=()=>pending?'继续完成':!current?'一键安装':chosen().previous===current.version?'一键升级':'一键回退';
   select.onchange=()=>{button.textContent=verb()+' '+chosen().version};
   select.onchange();button.hidden=false;
   if(current&&!pending){
     const save=document.createElement('a');
     save.textContent='保存恢复单';
     const refresh=()=>{
       save.download='chora-'+current.version+'-to-'+chosen().version+'.json';
       save.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(store.receipt(chosen())));
     };
     refresh();select.addEventListener('change',refresh);
     button.before(save);
   }
   button.onclick=async()=>{
     const action=verb(),target=chosen();
     select.disabled=button.disabled=true;
     progress('正在校验交付包…');
     try{
       await navigator.locks.request('chora-market-'+domain,{ifAvailable:true},async lock=>{
         if(!lock)throw Error('其他窗口正在操作');
         await change(target,progress);
       });
       card.remove();
       await mount(host);
       const status=host.querySelector('[role=status]');
       if(status?.textContent.startsWith('已安装 '+target.version+' '))status.prepend(action+'成功 · ');
     }catch(e){fail(e)}
   };
 }catch(e){fail(e)}
}
function sync(){
 if(location.hash.split('?')[0]!=='#/applications')return;
 for(const host of document.querySelectorAll('[data-section="market"] [data-market-bundles]')){
   if(!host.childElementCount)mount(host);
 }
}
new MutationObserver(sync).observe(document.body,{childList:true,subtree:true});
sync();
