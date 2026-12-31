import {t} from './locale.mjs';
import {editAppFlow} from './app-flow-editor.mjs';
import {initialFlow,loadSource} from './app-flow.mjs';
import {resources,request,createSpatialMap} from './spatial-assets.mjs';

const el=id=>document.getElementById(id), form=el('fields'), input=name=>form.elements.namedItem(name);
for(const item of document.querySelectorAll('[data-en]')){
  const node=item.firstChild;
  if(node?.nodeType===Node.TEXT_NODE)node.textContent=t(node.textContent,item.dataset.en);
}
const roles=['longitude','latitude','label','category','time'];
const api='/api/data-query/ontology/query/';
let draft,loadId=0,available=[];
let draftFlow,types=[],cache=new Map();
async function readTypes(){
  const r=await request(api+'overview');types=(r.data??r).classes.map(c=>c.name);
}
async function prime(flow){
  for(const type of new Set(flow.nodes.filter(n=>n.kind==='source').map(n=>n.type))){
    if(!cache.has(type))cache.set(type,await loadSource(type));
  }
}
async function openFlow(){
  try{
    if(!types.length)await readTypes();
    const type=input('type').value;
    if(!type){message(t("请先选择本体对象","Choose an ontology object first"));return}
    const mapping=Object.fromEntries(roles.map(k=>[k,input(k).value]));
    const flow=draftFlow||initialFlow(type,mapping);
    cache=new Map();await prime(flow);
    editAppFlow(flow,types,cache,async updated=>{
      draftFlow=updated;
      message(t("工作流已应用，创建后保存到当前域。","Workflow applied. Create the app to save it to this domain."));
    });
  }catch(e){failure(e,openFlow)}
}
el('build-flow').onclick=openFlow;
el('back').hidden=window.parent===window;
el('back').onclick=()=>location.assign(new URL('./devices.html',location.href));
const message=text=>{el('status').textContent=text};
function failure(error,retry){
  message(error.message);el('retry').hidden=!retry;
  el('retry').onclick=()=>{el('retry').hidden=true;retry()};
}
function options(select,items,placeholder){
  select.replaceChildren(new Option(placeholder,''));
  for(const [key,label] of items)select.add(new Option(label,key));
}
async function loadFields(type,selected={}){
  const current=++loadId;available=[];
  for(const role of roles)options(input(role),[],role==='label'?t("对象主键","Object key"):roles.indexOf(role)<2?t("请选择字段","Choose a field"):t("无","None"));
  el('save').disabled=true;
  if(!type)return;
  try{
    const result=await request(api+'schema','POST',{classNames:[type]});
    if(current!==loadId)return;
    const attrs=(result.data??result).classes.find(c=>c.className===type)?.attrs;
    if(!Array.isArray(attrs))throw Error(t("未取得对象字段","Object fields could not be loaded"));
    available=attrs.map(a=>a.name);
    for(const role of roles){
      const select=input(role);
      for(const a of attrs)select.add(new Option(a.name+(a.attrDesc?' · '+a.attrDesc:''),a.name));
      select.value=selected[role]||'';
    }
    message(attrs.length?'':t("该对象没有可选字段","This object has no available fields"));el('save').disabled=!attrs.length;
  }catch(e){if(current===loadId)failure(e,()=>loadFields(type,selected))}
}
async function startForm(){
  try{
    el('save').disabled=true;
    await readTypes();const items=types.map(k=>[k,k]);
    options(input('type'),items,t("请选择本体对象","Choose an ontology object"));
    message(items.length?'':t("当前账号没有可选本体对象","No ontology objects available for this account"));
  }catch(e){failure(e,startForm)}
}
input('type').onchange=()=>{draftFlow=null;loadFields(input('type').value)};
form.onsubmit=async event=>{
  event.preventDefault();
  const type=input('type').value,name=input('name').value.trim();
  const mapping=Object.fromEntries(roles.map(k=>[k,input(k).value]));
  if(!name||!mapping.longitude||!mapping.latitude||mapping.longitude===mapping.latitude||
    Object.values(mapping).some(value=>value&&!available.includes(value))){
    message(t("请填写名称，并为经度和纬度选择两个不同的有效字段。","Enter a name and select distinct longitude and latitude fields."));return;
  }
  if(!draft)draft=resources(crypto.randomUUID(),name,type,mapping,draftFlow);
  const controls=[...form.elements];controls.forEach(n=>n.disabled=true);
  message(t("正在保存…","Saving\u2026"));
  try{
    const path=await createSpatialMap(draft);
    form.hidden=true;el('open').href='/#'+path;el('open').hidden=false;
    message(t("地图应用已保存。入口访问按当前域策略执行。","Map saved. Access follows the current domain policy."));
  }catch(e){
    message(e.status===409?t("配置已被更新，请刷新页面后重新编辑。","Configuration changed. Reload before editing."):e.message+t("。可重试保存。",". Retry saving."));
    el('save').disabled=false;
  }
};
startForm();
