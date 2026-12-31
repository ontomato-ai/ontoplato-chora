import {parseBookmarkLibrary} from './device-bookmark.mjs';
import {t} from './locale.mjs';

export function namedBookmarks(request,capture,apply){
  const el=id=>document.getElementById(id);
  const select=el('bookmark-list'),save=el('save-bookmark'),create=el('bookmark-new'),rename=el('bookmark-rename'),remove=el('bookmark-delete');
  const status=el('bookmark-state'),dialog=el('bookmark-dialog'),input=el('bookmark-name'),title=el('bookmark-title');
  const submit=el('bookmark-submit'),cancel=el('bookmark-cancel');
  save.textContent=t('保存当前视图','Save current view');create.textContent=t('另存为','Save as');rename.textContent=t('重命名','Rename');remove.textContent=t('删除','Delete');
  select.setAttribute('aria-label',t('当前书签','Current bookmark'));cancel.textContent=t('取消','Cancel');
  let revision=null,book=null,busy=false,operation=null;
  const current=()=>book?.entries.find(e=>e.id===book.activeId);
  function controls(){
    const locked=revision===null||busy;
    save.disabled=locked;create.disabled=rename.disabled=remove.disabled=select.disabled=locked||!current();
  }
  function display(){
    select.replaceChildren(...book.entries.map(e=>new Option(e.name,e.id)));
    if(book.activeId===null)select.add(new Option(t('暂无书签','No bookmarks'),''));
    select.value=book.activeId??'';controls();
  }
  async function persist(next,restore,message){
    if(busy)return;
    busy=true;controls();status.textContent=t('正在保存…','Saving…');
    try{
      const data=parseBookmarkLibrary(next);
      const saved=await request('save-bookmark',{revision,bookmark:data});
      book=data;revision=saved.revision;
      if(restore&&current())apply(current().view);
      status.textContent=message;
    }catch{
      status.textContent=t('未确认保存；请重新打开设备地图核对最新书签。','Save not confirmed. Reopen the device map to check the latest bookmarks.');
    }finally{busy=false;display()}
  }
  function prompt(op){
    operation=op;input.setCustomValidity('');input.hidden=op==='delete';input.required=!input.hidden;
    input.value=op==='rename'?current().name:'';
    title.textContent=op==='delete'?t('删除书签','Delete bookmark')+' “'+current().name+'”？':
      op==='rename'?t('重命名书签','Rename bookmark'):t('新书签名称','New bookmark name');
    submit.textContent=op==='delete'?remove.textContent:t('保存','Save');
    dialog.showModal();(op==='delete'?cancel:input).focus();if(op==='rename')input.select();
  }
  function update(view){
    return {...book,entries:book.entries.map(e=>e.id===book.activeId?{...e,view}:e)};
  }
  save.onclick=()=>{
    if(!current())return prompt('create');
    try{persist(update(capture()),false,t('书签已保存','Bookmark saved'))}catch(e){status.textContent=e.message}
  };
  create.onclick=()=>prompt('create');rename.onclick=()=>prompt('rename');remove.onclick=()=>prompt('delete');
  cancel.onclick=()=>dialog.close();input.oninput=()=>input.setCustomValidity('');
  select.onchange=()=>persist({...book,activeId:select.value},true,t('已切换书签','Bookmark switched'));
  dialog.querySelector('form').onsubmit=event=>{
    event.preventDefault();
    if(operation==='delete'){
      const index=book.entries.findIndex(e=>e.id===book.activeId);
      const entries=book.entries.filter(e=>e.id!==book.activeId);
      dialog.close();persist({...book,entries,activeId:entries[Math.min(index,entries.length-1)]?.id??null},true,t('书签已删除','Bookmark deleted'));return;
    }
    const name=input.value.trim();
    if(!name||book.entries.some(e=>e.name===name&&(operation!=='rename'||e.id!==book.activeId))){
      input.setCustomValidity(t('请输入未使用的书签名称','Enter an unused bookmark name'));input.reportValidity();return;
    }
    if(operation==='rename'){
      dialog.close();persist({...book,entries:book.entries.map(e=>e.id===book.activeId?{...e,name}:e)},false,t('书签已重命名','Bookmark renamed'));return;
    }
    try{
      const item={id:crypto.randomUUID(),name,view:capture()};
      dialog.close();persist({...book,activeId:item.id,entries:[...book.entries,item]},false,t('书签已保存','Bookmark saved'));
    }catch(e){dialog.close();status.textContent=e.message}
  };
  return async function restore(){
    if(revision!==null)return;
    const saved=await request('read-bookmark');
    book=parseBookmarkLibrary(saved.bookmark);
    if(current()){apply(current().view);status.textContent=t('已恢复个人书签','Personal bookmark restored')}
    revision=saved.revision;display();
  };
}
