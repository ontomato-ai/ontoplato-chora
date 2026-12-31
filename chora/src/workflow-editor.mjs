import {readBoundaries,boundaryLimit} from './region-analysis.mjs';
import {gridGeoJSON,defaultGridLevel,gridLevels} from './quadbin-grid.mjs';
import {t} from './locale.mjs';
import {ports,deviceFields,inspectionFields,columns,newFlow,sources,cell,executeFlow} from './workflow.mjs';
const labels={region:t('按区域统计','Aggregate by region'),grid:t('Quadbin 网格聚合','Quadbin aggregation'),device:t('本体设备','Devices'),inspection:t('巡检上报','Inspections'),join:t('字段关联','Join'),filter:t('筛选','Filter'),pie:t('饼图','Pie'),time:t('时间序列','Time series'),map:t('设备地图','Map')};
function make(tag,text=''){const n=document.createElement(tag);n.textContent=text;return n}
function btn(s,fn){const n=make('button',s);n.onclick=fn;return n}
export function workflowEditor(body,d,data){
  const f=d.workflow,palette=make('section'),board=make('div'),side=make('section'),preview=make('section');
  palette.append(make('h3',t('组件库','Components')));board.className='design-board wf-board';side.className='design-options';preview.className='wf-preview';
  body.replaceChildren(palette,board,side,preview);
  let selected=Object.keys(f.nodes).at(-1),from=null;
  function add(k,x,y){if(!f.nodes[k])f.nodes[k]={x,y,inputs:{}};selected=k;draw()}
  for(const [i,k] of Object.keys(ports).entries()){
    const b=btn(labels[k],()=>add(k,[2,25,49,75,30][Math.floor(i/2)],8+(i%2)*49));b.draggable=true;b.ondragstart=e=>e.dataTransfer.setData('text/plain',k);palette.append(b)
  }
  board.ondragover=e=>e.preventDefault();board.ondrop=e=>{e.preventDefault();const k=e.dataTransfer.getData('text/plain');if(!Object.hasOwn(ports,k))return;const r=board.getBoundingClientRect();add(k,clamp((e.clientX-r.left)*100/r.width),clamp((e.clientY-r.top)*100/r.height))};
  const clamp=v=>Math.min(80,Math.max(0,v));
  function choice(label,items,value,change){const l=make('label',label),s=make('select');for(const [k,v] of items)s.add(new Option(v,k));s.value=value;s.onchange=()=>{change(s.value);draw()};l.append(s);side.append(l)}
  function show(){
    preview.replaceChildren();if(!selected)return;
    const result=executeFlow(d,data.rows,data.inspections).out[selected],keys=(selected==='region'||(selected==='map'&&f.nodes.map.inputs.source==='region'))?['region','name','devices','reports']:(selected==='grid'||(selected==='map'&&f.nodes.map.inputs.source==='grid'))?['quadbin','devices','reports']:['pie','time'].includes(selected)?['value','count']:columns.filter(k=>result.some(r=>cell(r,k)!=null));
    preview.append(make('h3',labels[selected]+' · '+t('数据预览','Preview')+' · '+result.length+t(' 行',' rows')));
    if(!data.inspections&&['inspection','join','time'].includes(selected))preview.append(make('p',t('巡检数据不可用，请核对读取权限。','Inspection data unavailable. Check access.')));
    if(!result.length){preview.append(make('p',t('没有输出。请检查输入、字段和值。','No output. Check the inputs, fields and values.')));return}
    if(keys.includes('region')||keys.includes('quadbin'))preview.append(btn(keys.includes('region')?t('下载分区统计 GeoJSON','Download region GeoJSON'):t('下载网格 GeoJSON','Download grid GeoJSON'),()=>{
      const href=URL.createObjectURL(new Blob([JSON.stringify(gridGeoJSON(result))],{type:'application/geo+json'}));
      const link=make('a');link.href=href;link.download=keys.includes('region')?'region-counts.geojson':'quadbin-grid.geojson';link.click();setTimeout(()=>URL.revokeObjectURL(href),1000);
    }));
    const table=make('table'),head=table.createTHead().insertRow();for(const key of keys)head.append(make('th',({region:t('区域编号','Region ID'),name:t('名称','Name'),devices:t('设备数','Device count'),reports:t('上报数','Report count')})[key]??key));
    const tbody=table.createTBody();for(const r of result.slice(0,100)){const tr=tbody.insertRow();for(const k of keys)tr.insertCell().textContent=(k.includes('.')?cell(r,k):r[k])??'—'}preview.append(table);
    if(result.length>100)preview.append(make('p',t('预览前 100 行','Showing first 100 rows')))
  }
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  function lines(){svg.replaceChildren();for(const [k,n] of Object.entries(f.nodes))for(const source of Object.values(n.inputs)){
    const a=board.querySelector('[data-node="'+source+'"]'),b=board.querySelector('[data-node="'+k+'"]');if(!a||!b)continue;
    const line=document.createElementNS(svg.namespaceURI,'path'),x=a.offsetLeft+a.offsetWidth,y=a.offsetTop+a.offsetHeight/2,xx=b.offsetLeft,yy=b.offsetTop+b.offsetHeight/2;
    line.setAttribute('d',`M${x} ${y} C${x+24} ${y} ${xx-24} ${yy} ${xx} ${yy}`);svg.append(line)
  }}
  function draw(){
    board.replaceChildren(svg);side.replaceChildren(make('h3',selected?labels[selected]:t('工作流','Workflow')));
    side.append(make('p',from?labels[from]+t(' → 选择目标输入',' → choose input'):t('从组件库拖入节点，点击节点预览。先点输出再点目标输入，或在这里选择数据源。','Drag components, select a node to preview, then connect its output to an input.')));
    for(const [k,n] of Object.entries(f.nodes)){
      const card=make('div');card.className='design-node';card.dataset.node=k;card.dataset.selected=k===selected;card.style.left=n.x+'%';card.style.top=n.y+'%';board.append(card);
      const h=btn(labels[k],()=>{selected=k;draw()});card.append(h);h.draggable=true;
      h.ondragstart=e=>{const r=board.getBoundingClientRect();const dx=e.clientX-r.left-n.x*r.width/100,dy=e.clientY-r.top-n.y*r.height/100;h.ondragend=end=>{if(end.clientX||end.clientY){n.x=clamp((end.clientX-r.left-dx)*100/r.width);n.y=clamp((end.clientY-r.top-dy)*100/r.height);selected=k;draw()}}};
      for(const p of ports[k])card.append(btn(p==='source'?t('输入','In'):labels[p],()=>{if(from&&sources(k,p).includes(from)){n.inputs[p]=from;from=null}selected=k;draw()}));
      if(!['map','pie','time'].includes(k))card.append(btn(t('输出','Out'),()=>{from=k;selected=k;draw()}));
    }
    if(selected){const n=f.nodes[selected];for(const p of ports[selected])choice(p==='source'?t('输入来源','Input'):labels[p], [['','—'],...sources(selected,p).filter(k=>f.nodes[k]).map(k=>[k,labels[k]])],n.inputs[p]||'',v=>{if(v)n.inputs[p]=v;else delete n.inputs[p]});
      const props=(label,keys,prop)=>choice(label,keys.map(k=>[k,k]),f[prop],v=>f[prop]=v);
      if(selected==='region'){
        const upload=make('input');upload.type='file';upload.accept='.geojson,.json';const label=make('label',t('导入区域边界（GeoJSON）','Import region boundaries (GeoJSON)'));label.append(upload);side.append(label);
        const message=make('p');message.setAttribute('role','status');
        upload.onchange=async()=>{const file=upload.files[0];if(!file)return;
          try{if(file.size>boundaryLimit)throw Error('size');const next=readBoundaries(JSON.parse(await file.text()));if(!side.contains(upload))return;f.boundaries=next;draw()}
          catch{message.textContent=t('边界无效。请使用 32 KB 以内的 WGS84 面数据，每个区域需有唯一 id 或 name，坐标环需闭合。','Invalid boundaries. Use WGS84 polygons up to 32 KB, with closed rings and a unique id or name.')}
        };
        const sample=new URL('./examples/pump-zones.geojson',location.href);
        side.append(btn(t('载入演示分区','Load sample regions'),async()=>{
          try{const response=await fetch(sample);if(!response.ok)throw Error();const next=readBoundaries(await response.json());if(!side.contains(upload))return;f.boundaries=next;draw()}
          catch{message.textContent=t('演示边界读取失败','Could not load sample boundaries')}
        }));
        const link=make('a',t('下载示例边界','Download sample boundaries'));link.href=sample;link.download='pump-zones.geojson';side.append(link,message);
      }
      if(selected==='grid')choice(t('网格分辨率','Grid resolution'),gridLevels.map(n=>[String(n),String(n)]),String(f.gridLevel??defaultGridLevel),v=>f.gridLevel=Number(v));
      if(selected==='join'){props(t('设备关联字段','Device key'),Object.keys(deviceFields),'left');props(t('巡检关联字段','Inspection key'),Object.keys(inspectionFields),'right');side.append(make('p',t('内连接：每个字段值相等的设备与上报输出一行。','Inner join: one row per matching pair.')))}
      if(selected==='filter'){props(t('筛选字段','Filter field'),columns,'field');const l=make('label',t('等于（留空表示全部）','Equals (blank for all)')),v=make('input');v.maxLength=160;v.value=f.value;v.oninput=()=>{f.value=v.value;show()};l.append(v);side.append(l)}
      side.append(btn(t('移除节点','Remove node'),()=>{delete f.nodes[selected];for(const other of Object.values(f.nodes))for(const [p,k] of Object.entries(other.inputs))if(k===selected)delete other.inputs[p];selected=null;from=null;draw()}))
    }
    show();lines()
  }
  const observer=new ResizeObserver(lines);observer.observe(board);draw();return ()=>observer.disconnect()
}
export {newFlow};
