// Same receipt namespace as publishComparisonApp. Missing or broken SDK access must not unlock a map.
export async function comparisonReceipts(files){
  const prefix='chora-comparison-app-v1/',seen=new Set(),refs=new Map();
  let cursor;
  do{
    const page=await files.listFiles({prefix,limit:100,...cursor?{cursor}:{}});
    if(!Array.isArray(page?.entries))throw Error('引用目录不可用');
    for(const entry of page.entries){
      const key=/^chora-comparison-app-v1\/([a-f0-9]{32})\.json$/.exec(entry.path)?.[1];
      if(!key||entry.type!=='file')throw Error('引用路径异常');
      refs.set(key,null);
    }
    cursor=page.nextCursor;
    if(cursor!=null&&(typeof cursor!=='string'||!cursor||seen.has(cursor)))throw Error('引用目录分页异常');
    seen.add(cursor);
  }while(cursor);
  return refs;
}

export function guardMapDirectory(root,files){
  const unknown='独立应用引用待核实，已暂停取消发布。请刷新页面重试。';
  const linked='独立应用依赖此地图，取消发布会导致应用无法打开。请先解除引用。';
  const create=tag=>root.ownerDocument.createElement(tag);
  let refs,library,selection,passing,checking,disposed,detail;
  const keyOf=a=>/[?&]sourceRef=(?:live|draft)-([a-f0-9]{32})(?:&|$)/.exec(a?.getAttribute('href'))?.[1];
  function show(a,key){
    const app=refs?.get(key);
    detail=create('dialog');
    detail.className='ce-confirm';
    detail.setAttribute('aria-label','独立应用引用');
    const add=(tag,text)=>{
      const node=create(tag);
      node.textContent=text;
      detail.append(node);
      return node;
    };
    add('h3','独立应用引用');
    add('strong',a.title);
    add('p',app?linked:unknown);
    if(app)Object.assign(add('a','打开引用的独立应用 ↗'),{href:'#/applications/'+app+'/workbench?standalone=1',target:'_blank',rel:'noopener'});
    const close=create('button');
    close.textContent='关闭';
    close.onclick=()=>detail.close();
    add('footer','').append(close);
    detail.onclose=e=>e.target.remove();
    library.append(detail);
    detail.showModal();
  }
  function decorate(a){
    const key=keyOf(a);
    if(!key)return;
    const card=a.closest('article'),blocked=!refs||refs.has(key),app=refs?.get(key);
    let badge=card.querySelector('.chora-reference');
    if(!blocked||refs===undefined)badge?.remove();
    else{
      const label=app?'应用引用中':'引用待核实';
      if(!badge){
        badge=create('button');
        badge.className='chora-reference';
        badge.type='button';
        a.after(badge);
      }
      if(badge.textContent!==label)badge.textContent=label;
      badge.style.cssText='flex:none;font-size:12px;font-weight:600;border-radius:6px;border:1px solid currentColor;padding:3px 6px;cursor:pointer;'+
        (app?'color:#0956a4;background:#e6f2ff':'color:#834700;background:#fff4d9');
      badge.title=app?linked:unknown;
      badge.onclick=()=>show(a,key);
    }
    for(const item of card.querySelectorAll('button[role=menuitem]')){
      if(item.textContent.trim()!=='取消发布')continue;
      item.setAttribute('aria-disabled',String(blocked));
      item.style.opacity=blocked?'0.5':'';
      item.style.cursor=blocked?'not-allowed':'';
      item.title=blocked?app?linked:unknown:'';
    }
  }
  async function refresh(current){
    let next;
    try{next=await comparisonReceipts(files)}catch{next=null}
    if(next)for(const key of next.keys()){
      if(disposed||current!==library)return;
      try{
        const file=await files.readFile('chora-comparison-app-v1/'+key+'.json');
        const r=JSON.parse(await file.data.text());
        if(r.key===key&&typeof r.owner==='string'&&r.owner&&typeof r.domain==='string'&&r.domain&&typeof r.app==='string'&&/^app-[a-z0-9-]{1,60}$/.test(r.app))next.set(key,r.app);
      }catch{/* Null receipt remains protected. */}
    }
    if(disposed||current!==library)return;
    refs=next;
    render();
  }
  function render(){
    const current=root.querySelector('.chora-maps');
    if(library!==current){
      library=current;
      refs=undefined;
      selection=null;
      if(current)refresh(current);
    }
    library?.querySelectorAll('article a.chora-card-link').forEach(decorate);
  }
  async function confirm(button,dialog,chosen){
    if(checking||!chosen)return;
    checking=true;
    button.setAttribute('aria-busy','true');
    const cancel=()=>{selection=null};
    dialog.addEventListener('close',cancel);
    try{
      const latest=await comparisonReceipts(files).catch(()=>null);
      if(disposed||selection!==chosen||!dialog.open||!root.contains(button)||!root.contains(chosen.a)||
         chosen.key!==keyOf(chosen.a)||dialog.querySelector('strong')?.textContent!==chosen.a.title)return;
      if(!latest||latest.has(chosen.key)){
        const warning=create('p');
        warning.setAttribute('role','alert');
        warning.textContent=latest?linked:unknown;
        button.disabled=true;
        dialog.querySelector('footer').before(warning);
        dialog.addEventListener('close',()=>{warning.remove();button.disabled=false},{once:true});
        refresh(library);
        return;
      }
      // Forward only this explicit confirmation to the existing component.
      passing=button;
      button.click();
    }finally{
      passing=null;
      checking=false;
      button.removeAttribute('aria-busy');
      dialog.removeEventListener('close',cancel);
    }
  }
  function intercept(event){
    const button=event.target.closest?.('button');
    if(!button||button===passing)return;
    const label=button.textContent.trim();
    const dialog=button.closest('dialog.ce-confirm[aria-label="取消发布"]');
    if(label==='取消发布'&&button.matches('[role=menuitem]')){
      const a=button.closest('article')?.querySelector('a.chora-card-link'),key=keyOf(a);
      if(key&&refs&&!refs.has(key)){selection={key,a};return}
    }else if(!dialog||label!=='确认取消发布')return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if(dialog)confirm(button,dialog,selection);
  }
  const observer=new MutationObserver(render);
  observer.observe(root,{childList:true,subtree:true,attributeFilter:['href']});
  root.addEventListener('click',intercept,true);
  render();
  return ()=>{
    disposed=true;
    observer.disconnect();
    root.removeEventListener('click',intercept,true);
    detail?.remove();
  };
}
