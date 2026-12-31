import {validateStyle} from '../../portable/style-template.mjs';
import {identity,canBuild} from '../../portable/protocol.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';

const path='chora-styles-v1/library.json';
const componentId='domain-package:chora-workspace:ChoraMapEditor';
export const description='Chora style catalogue';
export function validateLibrary(raw){
 if(!Array.isArray(raw)||new Set(raw.map(item=>item?.name)).size!==raw.length)throw Error('模板名称重复或目录格式错误。');
 return raw.map(item=>{
   if(typeof item.name!=='string'||!item.name.trim()||item.name!==item.name.trim()||item.name.length>50||
      typeof item.favorite!=='boolean'||Object.keys(item).length!==3)throw Error('请填写不超过 50 字的模板名称。');
   return {name:item.name,favorite:item.favorite,style:validateStyle(item.style)};
 });
}
export function styleLibrary(files,api,app){
 async function personal(){
   if(!files)throw Error('请从地图应用打开个人模板。');
   try{
     const {data,metadata}=await files.readFile(path);
     return {items:validateLibrary(JSON.parse(await data.text())),revision:metadata.revision,editable:true};
   }catch(e){if(e.status!==404)throw e;return {items:[],revision:0,editable:true}}
 }
 const id='chora-styles-'+app?.slice(4);
 const url='/api/product-projections/'+id;
 async function team(){
   if(!/^app-[a-f0-9-]{36}$/.test(app))throw Error('请从地图应用进入团队模板。');
   const [actor,{data}]=await Promise.all([identity(api),api('/api/data-query/platform/applications?purpose=navigation')]);
   const owner=data.find(v=>v.id===app)?.ownerUserId;
   if(!owner)throw Error('无法核验模板库归属。');
   const editable=actor.id===String(owner)&&await canBuild(api);
   let p;
   try{p=(await api(url)).projection}
   catch(e){
     if(e.status===404&&editable)return {items:[],revision:0,editable};
     if([403,404].includes(e.status))throw Error('没有可读的团队模板库，请联系应用所有者。');
     throw e;
   }
   if(p.id!==id||p.componentId!==componentId||p.description!==description||p.visibility!=='private'||
      String(p.ownerId)!==String(owner)||String(p.domainId)!==actor.domainId)throw Error('团队模板库归属不一致。');
   return {items:validateLibrary(JSON.parse(p.config.styleCatalogue)),revision:p.revision,editable:editable&&p.editable};
 }
 const read=shared=>shared?team():personal();
 async function save(shared,previous,items){
   const current=await read(shared);
   if(!current.editable||!sameConfig(current,previous))throw Error('模板库或权限已变化，请刷新后再操作。');
   const payload=JSON.stringify(validateLibrary(items));
   if(shared){
     await api(url,{method:'PUT',body:{name:'地图设计模板库',description,componentId,visibility:'private',
       revision:current.revision,inputs:{},outputs:{},operations:{},data:{},config:{styleCatalogue:payload}}});
   }else await files.writeFile(path,payload,current.revision?{ifMatch:current.revision}:{ifNoneMatch:'*'});
   const saved=await read(shared);
   if(!sameConfig(saved.items,items))throw Error('模板保存未确认，请刷新后核对。');
   return saved;
 }
 return {read,save};
}
