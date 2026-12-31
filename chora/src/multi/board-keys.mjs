import {plain} from './model.mjs';
import {setFlags,expandGroups} from './free-actions.mjs';

export function boardCommand(e){
 if(e.defaultPrevented||e.isComposing||e.altKey||e.target?.closest('input,textarea,select,[contenteditable],dialog,[role=textbox]'))return;
 const key=e.key.toLowerCase();
 if(!e.ctrlKey&&!e.metaKey)return ['delete','backspace'].includes(key)?'remove':key==='escape'?'clear':null;
 if(e.shiftKey)return ({z:'redo',g:'ungroup'})[key];
 return ({z:'undo',y:'redo',g:'group',c:'copy',v:'paste',d:'duplicate',a:'all'})[key];
}
export function shortcuts(s,selected,boxes,feedback,clear){
 const ui=s.adapters.studio;
 let copy;
 return e=>{
   const op=boardCommand(e);
   if(!op||!s.edit.value||!ui||ui.mode==='联动'||ui.batchPreview||e.target.ownerDocument.querySelector('dialog[open]'))return;
   if(op==='copy'&&e.target.ownerDocument.getSelection()?.toString())return;
   const ids=selected.value,nodes=s.p.nodes.filter(n=>ids.includes(n.id));
   if(op==='paste'&&!copy)return;
   if(!ids.length&&!['paste','undo','redo','all'].includes(op))return;
   e.preventDefault();e.stopPropagation();
   if(e.repeat)return;
   try{
     if(op==='clear')return clear();
     if(op==='all'){selected.value=[...boxes.value.keys()];return}
     if(op==='undo'||op==='redo'){ui.travel?.(op);return}
     if(op==='group'||op==='ungroup'){
       if(ids.length<2)throw Error('请先多选要组合的对象。');
       if(expandGroups(boxes.value,ids).some(id=>boxes.value.get(id)?.locked))throw Error('请先解锁位置。');
       setFlags(s.p,ids,'group',op==='group'?crypto.randomUUID():null);
       feedback.value=op==='group'?'已组合':'已取消组合';return;
     }
     if(op==='paste')return ui.paste(s,copy);
     if(nodes.length!==ids.length)throw Error('此操作仅适用于组件，请取消选择地图。');
     if(op==='remove'){
       if(nodes.some(n=>n.freeBox?.locked))throw Error('请先解锁位置。');
       for(const n of nodes)s.remove(n.id);
       clear();ui.select(s.p.nodes[0]?.id||'');feedback.value='已移除画布组件，可撤销。';return;
     }
     if(nodes.length!==1)throw Error('请先选中一个要复制的组件。');
     if(op==='duplicate')return ui.paste(s,nodes[0]);
     copy=plain(nodes[0]);feedback.value='已复制组件，可在本画布粘贴。';
   }catch(err){feedback.value=err.message}
 };
}
