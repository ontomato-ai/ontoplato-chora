import {exportProject,importProject,projectLimit} from './workflow-project.mjs';
import {palettes} from './category-colors.mjs';
import {workflowEditor,newFlow} from './workflow-editor.mjs';
import {t} from './locale.mjs';
import {nodes,fields,placeCard} from './panel-design.mjs';
const names={
  device:t('本体设备','Devices'),filter:t('筛选','Filter'),pie:t('饼图','Pie chart'),time:t('时间序列','Time series'),map:t('设备地图','Device map'),
  left:t('左侧面板','Left panel'),right:t('地图右侧','Map sidebar'),alarm_state:t('告警状态','Alarm status'),name:t('设备名称','Device name'),id:t('设备编号','Device ID'),
  minute:t('分钟','Minute'),hour:t('小时','Hour'),day:t('日期','Day')
};
const svgNS='http://www.w3.org/2000/svg';
function element(tag,text='',cls=''){const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el}
function button(label,fn){const el=element('button',label);el.type='button';el.onclick=fn;return el}
function choices(title,entries,value,change,id){
  const label=element('label',title),sel=element('select');sel.id=id;
  for(const [key,text] of entries)sel.add(new Option(text,key));sel.value=value;sel.onchange=()=>change(sel.value);label.append(sel);return label
}
const fieldOptions=Object.keys(fields).map(key=>[key,names[key]+' · '+key]);
export function openDesigner(initial,save,afterSave,data,initialTab='layout',shared=false){
  let d=structuredClone(initial);const dialog=element('dialog','','design-dialog');document.body.append(dialog);
  let tab=initialTab,pending=false,from=null;
  const title=element('h2',t('设备地图设计','Device map design'));
  const layoutBtn=button(t('面板编辑','Panels'),()=>{tab='layout';draw()});
  const graphBtn=button(t('工作流画布','Workflow canvas'),()=>{tab='graph';draw()});
  const close=button(t('取消','Cancel'),()=>dialog.close());
  const commit=button(shared?t('保存到本体','Save to ontology'):t('保存到我的设备地图','Save to my device map'),async()=>{
    if(pending)return;pending=true;download.disabled=upload.disabled=true;commit.disabled=close.disabled=true;body.inert=true;layoutBtn.disabled=graphBtn.disabled=true;
    note.textContent=t('正在保存…','Saving…');
    try{await save(structuredClone(d));afterSave();dialog.close()}
    catch(err){note.textContent=err.message}
    finally{pending=false;download.disabled=upload.disabled=false;commit.disabled=close.disabled=body.inert=layoutBtn.disabled=graphBtn.disabled=false}
  });
  commit.className='design-primary';commit.id='design-save';
  const top=element('div','','design-top'),tabs=element('div','','design-tabs'),body=element('div','','design-body'),footer=element('footer'),note=element('span');
  note.setAttribute('role','status');tabs.append(layoutBtn,graphBtn);top.append(title,tabs);footer.append(note,close,commit);dialog.append(top,body,footer);
  const projectFile=element('input');projectFile.type='file';projectFile.accept='.json,application/json';projectFile.hidden=true;
  const download=button(t('导出工作流','Export workflow'),()=>{
    const url=URL.createObjectURL(new Blob([exportProject(d)],{type:'application/json'}));
    const link=element('a');link.href=url;link.download='ontoplato-spatial-workflow.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  const upload=button(t('导入工作流','Import workflow'),()=>projectFile.click());
  projectFile.onchange=async()=>{
    const file=projectFile.files[0];projectFile.value='';if(!file)return;
    try{
      if(file.size>projectLimit)throw new Error('size');
      const imported=importProject(await file.text());if(!dialog.open||pending)return;
      d=imported;from=null;tab=d.workflow?'graph':'layout';draw();
      note.textContent=t('已载入草稿，保存后生效。','Draft loaded. Save to apply.');
    }catch{note.textContent=t('导入失败，请选择有效的 OntoPlato 工作流 JSON（最多 200 KB）。','Import failed. Select a valid OntoPlato workflow JSON (up to 200 KB).')}
  };
  footer.prepend(download,upload,projectFile);
  dialog.addEventListener('cancel',e=>{if(pending)e.preventDefault()});dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  function cardButton(key,zone){
    const card=element('div','','design-card');card.dataset.card=key;card.draggable=true;card.ondragstart=e=>e.dataTransfer.setData('text/plain',key);
    card.append(element('strong',names[key]));
    if(zone){
      const action=button(t('移除','Remove'),()=>{placeCard(d,key,null);draw()});card.append(action);
      card.ondragover=e=>e.preventDefault();card.ondrop=e=>{e.preventDefault();e.stopPropagation();const k=e.dataTransfer.getData('text/plain');if(['pie','time'].includes(k)&&k!==key){placeCard(d,k,zone,key);draw()}};
    }else for(const side of ['left','right'])card.append(button(names[side],()=>{placeCard(d,key,side);draw()}));
    return card
  }
  function layout(){
    const palette=element('section');palette.append(element('h3',t('组件','Widgets')),element('p',t('拖入面板或点选放置位置。','Drag to a panel or choose a destination.')));
    for(const k of ['pie','time'])palette.append(cardButton(k,null));
    const zones=element('div','','design-zones');
    for(const side of ['left','right']){
      const zone=element('section','','design-zone');zone.dataset.zone=side;zone.append(element('h3',names[side]));
      zone.ondragover=e=>e.preventDefault();zone.ondrop=e=>{e.preventDefault();const k=e.dataTransfer.getData('text/plain');if(['pie','time'].includes(k)){placeCard(d,k,side);draw()}};
      for(const k of d.layout[side])zone.append(cardButton(k,side));zones.append(zone);
    }
    const opts=element('section','','design-options');opts.append(element('h3',t('本体字段与联动','Ontology fields and interactions')));
    opts.append(choices(t('饼图分组 · 设备数','Pie grouping · device count'),fieldOptions,d.pieField,v=>{d.pieField=v},'design-pie-field'));
    const swatches=element('div','','palette-preview');
    function paintPalette(name){swatches.replaceChildren();for(const color of palettes[name][5].slice(0,5)){const chip=element('i');chip.style.backgroundColor=color;swatches.append(chip)}}
    opts.append(choices(t('分类配色 · CARTOColors','Category palette · CARTOColors'),Object.keys(palettes).map(k=>[k,k]),d.palette??'Bold',v=>{d.palette=v;paintPalette(v)},'design-palette'),swatches);
    paintPalette(d.palette??'Bold');
    opts.append(choices(t('上报时间 · 巡检数','Report timestamp · report count'),[['created_at','pump_demo_inspection.created_at']],d.timeField,v=>{d.timeField=v},'design-time-field'));
    opts.append(choices(t('时间粒度 · 北京时间','Time interval · Beijing time'),['minute','hour','day'].map(k=>[k,names[k]]),d.bucket,v=>{d.bucket=v},'design-bucket'));
    for(const k of ['pie','time']){
      const label=element('label'),box=element('input');box.type='checkbox';box.checked=d.publish[k];box.id='emit-'+k;box.onchange=()=>{d.publish[k]=box.checked};
      label.append(box,document.createTextNode(names[k]+t('选中时发送筛选',' selection sends a filter')));opts.append(label)
    }
    if(!d.workflow)for(const k of ['map','pie','time'])opts.append(inputSelect(k));
    body.append(palette,zones,opts)
  }
  function inputSelect(k){
    const options=[['',t('断开','Disconnected')],['device',t('全部设备','All devices')]];
    if(k!=='filter')options.push(['filter',t('跟随筛选','Follow filter')]);
    return choices(names[k]+t('的数据源',' input'),options,d.inputs[k]||'',v=>{d.inputs[k]=v||null;draw()},'input-'+k)
  }
  function graph(){
    if(d.workflow){body.dataset.tab='workflow';boardCleanup=workflowEditor(body,d,data);return}

    const board=element('div','','design-board'),svg=document.createElementNS(svgNS,'svg');board.append(svg);
    const cards=new Map(),inspector=element('section','','design-options');
    function lines(){
      svg.replaceChildren();
      for(const [target,source] of Object.entries(d.inputs)){
        if(!source)continue;const a=cards.get(source),b=cards.get(target);
        const x=a.offsetLeft+a.offsetWidth,y=a.offsetTop+a.offsetHeight/2,xx=b.offsetLeft,yy=b.offsetTop+b.offsetHeight/2;
        const path=document.createElementNS(svgNS,'path');path.setAttribute('d','M'+x+' '+y+' C'+(x+35)+' '+y+' '+(xx-35)+' '+yy+' '+xx+' '+yy);svg.append(path);
      }
    }
    function port(label,fn){const p=button(label,fn);p.className='design-port';return p}
    for(const key of nodes){
      const node=element('div','','design-node');node.dataset.node=key;cards.set(key,node);board.append(node);
      const [x,y]=d.positions[key];node.style.left=x+'%';node.style.top=y+'%';
      const handle=element('strong',names[key]);node.append(handle);
      handle.onpointerdown=e=>{e.preventDefault();handle.setPointerCapture(e.pointerId);const startX=e.clientX,startY=e.clientY;
        handle.onpointermove=m=>{const clamp=v=>Math.min(80,Math.max(0,v));d.positions[key]=[clamp(x+(m.clientX-startX)*100/board.clientWidth),clamp(y+(m.clientY-startY)*100/board.clientHeight)];node.style.left=d.positions[key][0]+'%';node.style.top=d.positions[key][1]+'%';lines()};
        handle.onpointerup=()=>{handle.onpointermove=null;draw()};};
      if(key!=='device')node.append(port(t('输入','In'),()=>{if(!from||key===from||(key==='filter'&&from!=='device'))return;d.inputs[key]=from;from=null;draw()}));
      if(['device','filter'].includes(key))node.append(port(t('输出','Out'),()=>{from=key;draw()}));
    }
    inspector.append(button(t('新建字段关联工作流','Create join workflow'),()=>{d.workflow=newFlow();from=null;draw()}));
    inspector.append(element('h3',t('连接与筛选','Connections and filters')),element('p',from?names[from]+t(' → 请选择目标输入',' → select an input'):t('点击输出，再点击目标输入。拖动节点标题可移动节点。','Click an output, then an input. Drag a node title to move it.')));
    for(const k of ['filter','map','pie','time'])inspector.append(inputSelect(k));
    inspector.append(choices(t('筛选字段','Filter field'),fieldOptions,d.match.field,v=>{d.match.field=v},'match-field'));
    const match=element('label',t('等于（留空表示全部）','Equals (blank for all)')),v=element('input');v.id='match-value';v.maxLength=160;v.value=d.match.value;v.oninput=()=>{d.match.value=v.value};match.append(v);inspector.append(match);
    body.append(board,inspector);requestAnimationFrame(lines);
    const observer=new ResizeObserver(lines);observer.observe(board);boardCleanup=()=>observer.disconnect();
  }
  let boardCleanup;
  function draw(){boardCleanup?.();body.replaceChildren();body.dataset.tab=tab;layoutBtn.setAttribute('aria-pressed',tab==='layout');graphBtn.setAttribute('aria-pressed',tab==='graph');if(tab==='layout')layout();else graph()}
  dialog.addEventListener('close',()=>boardCleanup?.(),{once:true});dialog.showModal();draw()
}
