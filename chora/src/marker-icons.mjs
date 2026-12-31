import {t} from './locale.mjs';

const icons=new Map([
  ['boxes',t('对象类型','Object type')],['layers',t('图层','Layers')],
  ['cpu',t('处理器','Processor')],['server',t('服务器','Server')],
  ['cable',t('连接线','Cable')],['plug',t('插头','Plug')],
  ['network',t('网络','Network')],['activity',t('活动信号','Activity')]
]);
export function markerIcon(key){
  const img=document.createElement('img');
  img.className='system-marker-icon';img.alt='';img.width=19;img.height=19;
  img.src='./system-icons/'+(icons.has(key)?key:'boxes')+'.svg';
  return img;
}
export function iconDialog(host,save){
  let scope,target,current,chosen,busy=false;
  const heading=document.createElement('h2'),options=document.createElement('div'),notice=document.createElement('p');
  const confirm=document.createElement('button'),cancel=document.createElement('button');
  options.className='marker-icon-grid';notice.setAttribute('role','status');
  confirm.textContent=t('保存图标','Save icon');cancel.textContent=t('关闭','Close');
  host.append(heading,options,notice,confirm,cancel);
  cancel.onclick=()=>host.close();
  host.addEventListener('cancel',event=>{if(busy)event.preventDefault()});
  confirm.onclick=async()=>{
    busy=true;confirm.disabled=cancel.disabled=true;
    for(const b of options.children)b.disabled=true;
    notice.textContent=t('正在保存到本体…','Saving to the ontology…');
    try{await save(scope,target,chosen);host.close()}
    catch(e){notice.textContent=e.message}
    finally{busy=false;cancel.disabled=false;confirm.disabled=chosen===current;for(const b of options.children)b.disabled=false}
  };
  return (level,id,value,enabled)=>{
    scope=level;target=id;current=chosen=value;
    heading.textContent=(level==='type'?t('设备类型默认图标','Device type default icon'):t('单台设备图标','Device icon'))+' · '+id;
    notice.textContent=enabled?'':t('本域尚未开放图标保存动作。','Icon editing is unavailable in this domain.');
    options.replaceChildren();confirm.disabled=true;
    const choices=level==='device'?[['inherit',t('继承设备类型','Inherit from device type')],...icons]:icons;
    for(const [key,label] of choices){
      const b=document.createElement('button');b.dataset.icon=key;b.disabled=!enabled;
      if(key!=='inherit')b.append(markerIcon(key));
      b.append(label);b.setAttribute('aria-pressed',String(key===chosen));
      b.onclick=()=>{chosen=key;confirm.disabled=chosen===current;for(const item of options.children)item.setAttribute('aria-pressed',String(item.dataset.icon===key))};
      options.append(b);
    }
    host.showModal();
  };
}
