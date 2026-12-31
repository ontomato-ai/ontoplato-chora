import {tr} from './sample-locale.mjs';
import {platformIntent} from './platform-model.mjs';
import {labels} from './intent.mjs';
export function bindAssistant(apply){
  const el=id=>document.getElementById(id);
  let pending,request;
  const clear=()=>{pending=undefined;el('accept').hidden=true};
  el('instruction').oninput=()=>{clear();request?.abort();el('candidate').textContent=''};
  el('cancel').onclick=()=>request?.abort();
  el('ask').onsubmit=async event=>{
    event.preventDefault();clear();
    const controller=new AbortController();request=controller;
    el('interpret').disabled=true;el('cancel').hidden=false;el('candidate').textContent=tr('平台模型正在解析…');
    try{
      const action=await platformIntent(el('instruction').value,AbortSignal.any([controller.signal,AbortSignal.timeout(60000)]));
      controller.signal.throwIfAborted();
      if(action==='unsupported'){el('candidate').textContent=tr('当前支持显示或隐藏流向线、站点，以及切换深浅底图。');return}
      pending=action;el('candidate').textContent=tr('候选操作 · ')+tr(labels[action]);el('accept').hidden=false;
    }catch(error){el('candidate').textContent=controller.signal.aborted?tr('已取消'):error.name==='TimeoutError'||error instanceof TypeError?tr('平台模型未响应，可重试或使用图层控件。'):error.message}
    finally{request=undefined;el('interpret').disabled=false;el('cancel').hidden=true}
  };
  el('accept').onclick=()=>{if(!pending)return;apply(pending);el('candidate').textContent=tr('已应用 · ')+tr(labels[pending]);clear()};
  addEventListener('pagehide',()=>request?.abort(),{once:true});
}
