import {t} from './locale.mjs';
import {evaluateNodes,loadSource,resultData} from './app-flow.mjs';
const names={source:t("本体数据源","Ontology source"),join:t("字段关联","Join fields"),filter:t("筛选","Filter"),view:t("地图与图表","Map and charts")};
const elt=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
function button(label,fn){const b=elt('button',label);b.type='button';b.onclick=fn;return b}
function dropdown(parent,label,items,value,change){
  const l=elt('label',label),s=elt('select');s.setAttribute('aria-label',label);s.add(new Option(t("请选择","Select"),''));
  for(const [k,v] of items)s.add(new Option(v,k));s.value=value||'';s.onchange=()=>change(s.value);l.append(s);parent.append(l);
}
export function editAppFlow(initial,types,cache,apply){
  const flow=structuredClone(initial),dlg=elt('dialog'),tools=elt('nav'),board=elt('section'),props=elt('section'),preview=elt('section'),status=elt('p'),footer=elt('footer');
  dlg.className='app-flow';dlg.append(elt('h2',t("工作流画布","Workflow canvas")),tools,board,props,preview,status,footer);document.body.append(dlg);
  board.className='flow-board';board.setAttribute('aria-label',t("节点画布","Workflow nodes"));preview.className='flow-preview';props.className='flow-props';status.setAttribute('role','status');
  let selected=flow.nodes[0].id,busy=false,serial=0;
  const identity=n=>n.id+' · '+(n.kind==='source'?(n.type||names.source):names[n.kind]);
  const choices=a=>a.map(k=>[k,k]);
  function add(kind){
    if(!['source','join','filter'].includes(kind))return;
    let i=flow.nodes.length+1;while(flow.nodes.some(n=>n.id==='s'+i))i++;
    const n={id:'s'+i,kind};if(kind==='filter')n.value='';flow.nodes.push(n);selected=n.id;draw()
  }
  for(const k of ['source','join','filter']){
    const b=button('＋ '+names[k],()=>add(k));b.draggable=true;b.ondragstart=e=>e.dataTransfer.setData('text/plain',k);tools.append(b);
  }
  board.ondragover=e=>e.preventDefault();board.ondrop=e=>{e.preventDefault();add(e.dataTransfer.getData('text/plain'))};
  async function refresh(type){
    if(!type||cache.has(type))return;
    const ticket=++serial;busy=true;status.textContent=t("正在读取 ","Reading ")+type;
    try{cache.set(type,await loadSource(type))}catch(e){cache.set(type,{error:e.message})}
    if(ticket===serial){busy=false;status.textContent='';if(dlg.open)draw()}
  }
  function draw(){
    board.replaceChildren();props.replaceChildren();preview.replaceChildren();
    const outputs=evaluateNodes(flow.nodes,cache),n=flow.nodes.find(x=>x.id===selected);
    const choose=id=>{selected=id;draw()};
    for(const node of flow.nodes){
      const b=button(identity(node),()=>choose(node.id));b.setAttribute('aria-pressed',String(node.id===selected));board.append(b);
      const ins=node.kind==='join'?[node.left,node.right]:[node.input];if(ins.some(Boolean))b.append(elt('small','← '+ins.filter(Boolean).join(' + ')));
    }
    const view=button(t("地图与图表","Map and charts"),()=>choose('view'));view.setAttribute('aria-pressed',String(selected==='view'));view.append(elt('small','← '+(flow.output||'…')));board.append(view);
    const set=(obj,k,v)=>{obj[k]=v;draw()};
    const prior=(n?flow.nodes.slice(0,flow.nodes.indexOf(n)):flow.nodes).map(x=>[x.id,identity(x)]);
    const fieldChoices=id=>choices(outputs.get(id)?.fields||[]);
    if(!n){
      dropdown(props,t("输出数据","Output source"),prior,flow.output,v=>set(flow,'output',v));
      for(const [k,label] of Object.entries({longitude:t("经度","Longitude"),latitude:t("纬度","Latitude"),label:t("点位名称","Point label"),category:t("饼图分组字段","Pie grouping field"),time:t("时间序列字段","Time series field")}))dropdown(props,label,fieldChoices(flow.output),flow.mapping[k],v=>set(flow.mapping,k,v));
    }else if(n.kind==='source'){
      dropdown(props,t("对象类型","Object type"),choices(types),n.type,v=>{n.type=v;draw();refresh(v)});
      if(cache.get(n.type)?.error)props.append(button(t("重试读取","Retry loading"),()=>{cache.delete(n.type);refresh(n.type)}));
    }else if(n.kind==='join'){
      for(const [side,key,label] of [['left','lkey',t("左","Left")],['right','rkey',t("右","Right")]]){
        dropdown(props,label+t("输入"," input"),prior,n[side],v=>{n[key]='';set(n,side,v)});
        dropdown(props,label+t("关联字段"," join field"),fieldChoices(n[side]),n[key],v=>set(n,key,v));
      }
    }else{
      dropdown(props,t("输入来源","Input source"),prior,n.input,v=>set(n,'input',v));dropdown(props,t("筛选字段","Filter field"),fieldChoices(n.input),n.field,v=>set(n,'field',v));
      const l=elt('label',t("等于（留空表示全部）","Equals (blank for all)")),v=elt('input');v.value=n.value??'';v.onchange=()=>set(n,'value',v.value);l.append(v);props.append(l);
    }
    if(n&&flow.nodes.length>1)props.append(button(t("移除节点","Remove node"),()=>{flow.nodes=flow.nodes.filter(x=>x!==n);selected='view';draw()}));
    const out=outputs.get(n?.id??flow.output);
    preview.append(elt('h3',t("节点预览 · ","Node preview \u00b7 ")+(out?.rows.length??0)+t(" 行"," rows")));
    if(out?.error){preview.append(elt('p',out.error));return}
    if(out){const table=elt('table'),head=table.createTHead().insertRow();for(const k of out.fields)head.append(elt('th',k));
      const tbody=table.createTBody();for(const r of out.rows.slice(0,30)){const tr=tbody.insertRow();for(const k of out.fields)tr.insertCell().textContent=r[k]??'—'}preview.append(table)}
  }
  footer.append(button(t("取消","Cancel"),()=>dlg.close()),button(t("应用工作流","Apply workflow"),async()=>{
    if(busy)return;
    try{const results=evaluateNodes(flow.nodes,cache);for(const r of results.values())if(r.error)throw Error(r.error);
      resultData(flow,results);busy=true;footer.inert=board.inert=props.inert=tools.inert=true;await apply(flow);dlg.close()
    }catch(e){status.textContent=e.message}finally{busy=false;footer.inert=board.inert=props.inert=tools.inert=false}
  }));
  dlg.addEventListener('cancel',e=>{if(busy)e.preventDefault()});dlg.addEventListener('close',()=>dlg.remove(),{once:true});dlg.showModal();draw();return dlg;
}
