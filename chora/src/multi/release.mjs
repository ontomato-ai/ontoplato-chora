import {choraComponent} from '../../package/dist/chora.mjs';
import {request,sameConfig} from '../spatial-assets.mjs';
import {checkPlan,normalize} from './model.mjs';
import {checkLinks} from './linkage.mjs';

const endpoint=id=>'/api/product-projections/'+encodeURIComponent(id);
const component='chora:ChoraMap';
const stale='正式版本已变化，请重新打开应用。已保存的草稿仍保留。';
const conflict='草稿版本已变化，请退出编辑并重新打开，避免覆盖其他更改。';
const descriptor=record=>'地图草稿 · '+record.id+' · '+record.revision;
const getPlan=record=>checkPlan(normalize(JSON.parse(record.config.definition)));
export function publishedRoute(hash){
 return /^#\/applications(?:[/?]|$)/.test(hash);
}
export function editableMap(record,expected=component){
 return record?.editable===true&&typeof record.componentId==='string'&&choraComponent(record.componentId)===expected&&!!record.id&&Number.isInteger(record.revision);
}
// Offer the editor from catalogue metadata only. The builder rechecks
// access to the actual workspace when the reader asks to enter it.
export async function canOfferProjectEditor(id,api=request){
 if(typeof id!=='string'||!/^app-spatial-[a-f0-9]{32}$/.test(id))return false;
 const navigation=await api('/api/data-query/platform/applications?purpose=navigation');
 if(navigation?.success!==true||!Array.isArray(navigation.data)||!navigation.data.some(app=>app?.id==='app-builder'))return false;
 const metadata=await api('/api/data-query/platform/applications/catalogue/'+id+'?purpose=builder-edit');
 const strings=record=>!!record&&typeof record==='object'&&!Array.isArray(record)&&
   Object.values(record).every(value=>typeof value==='string');
 const info=metadata?.data;
 return metadata?.success===true&&strings(info?.names)&&Object.values(info.names).some(value=>value.trim())&&
   strings(info.descriptions)&&typeof info.icon==='string'&&!!info.icon.trim();
}
async function draftId(record,api){
 const {data:user}=await api('/api/data-query/user/getCur');
 if(!user?.domainId||!user.id)throw Error('无法确认草稿归属，请重新登录');
 const value=JSON.stringify([String(user.domainId),String(user.id),record.id,record.revision]);
 const key=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
 return 'chora-draft-'+Array.from(new Uint8Array(key).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
}
function sameSource(a,b){
 return sameConfig(a.sources,b.sources)&&sameConfig(a.relations,b.relations)&&!b.datasets&&!b.spatialProject;
}
function input(record,plan){
 const {name,description,visibility,componentId,inputs,outputs,operations,data,config}=record;
 return {name,description,visibility,componentId:choraComponent(componentId),inputs,outputs,operations,data,config:{...config,definition:JSON.stringify(plan)}};
}
// Scope a draft to one editor and one published revision. Keep all live bindings on the original projection.
export async function openDraft(record,api=request,expected=component){
 if(!editableMap(record,expected))throw Error('需要地图编辑权限');
 const route=endpoint(record.id);
 async function live(){
  const {projection:p}=await api(route);
  if(!editableMap(p,expected)||p.id!==record.id)throw Error('编辑权限已变更，请重新打开应用');
  if(p.revision!==record.revision||p.config.definition!==record.config.definition)throw Error(stale);
  return p;
 }
 const original=await live(),base=getPlan(original);
 let id=await draftId(original,api),path=endpoint(id);
 async function read(){
  const {projection:d}=await api(path);
  if(!editableMap(d,expected)||d.id!==id||d.description!==descriptor(original)||d.visibility!=='private'||
    !sameConfig(d.data,original.data)||!sameSource(base,getPlan(d)))throw Error('草稿归属或来源不一致，请核对后重试');
  return d;
 }
 let saved;
 try{saved=await read()}catch(e){
   if(e.status!==404)throw e;
   const fresh=id;
   id=fresh.replace(/^chora-draft-/,'carto-draft-');path=endpoint(id);
   try{saved=await read()}catch(old){
     if(old.status!==404)throw old;
     id=fresh;path=endpoint(id);
   }
 }
 async function save(plan){
  checkLinks(checkPlan(plan));
  if(!sameSource(base,plan))throw Error('编辑已发布地图时须保留原数据来源与关系，请通过应用构建调整绑定');
  await live();
  const body={...input(original,plan),visibility:'private',description:descriptor(original),
    name:'草稿 · '+original.name.slice(0,52),revision:saved?.revision??0};
  const {projection:written}=await api(path,'PUT',body);
  const current=await read();
  if(current.revision!==written.revision||!sameConfig(getPlan(current),plan))throw Error(conflict);
  saved=current;
  return current;
 }
 async function publish(){
  if(!saved)throw Error('请先保存草稿');
  const draft=await read();
  if(draft.revision!==saved.revision||!sameConfig(draft.config,saved.config))throw Error(conflict);
  const plan=getPlan(draft);
  checkLinks(plan);
  const current=await live();
  const body={...input(current,plan),revision:current.revision};
  const {projection:written}=await api(route,'PUT',body);
  const {projection:confirmed}=await api(route);
  if(confirmed.revision!==written.revision||!sameConfig(getPlan(confirmed),plan))
    throw Error('发布版本待核对，请重新打开应用检查，不要重复提交');
  return confirmed;
 }
 return {get saved(){return saved},original,save,publish};
}
