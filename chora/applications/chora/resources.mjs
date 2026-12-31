import {viewerId} from '../../portable/viewer-id.mjs';
import {mapDialog} from './map-dialog.mjs';
import {visibleEditorProjection} from './maps.mjs';
import {BaseRoles} from './base-roles.mjs';
import {defineComponent,h,ref,reactive} from 'vue';
import {identity,canBuild} from '../../portable/protocol.mjs';
import {customStyle} from '../../src/basemap-provider.mjs';
import {globalStyle} from '../../src/base.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';

const componentId='domain-package:chora-workspace:ChoraMapEditor';
const builtins=[['planet','OpenFreeMap'],['amap','高德地图'],['none','无底图']];
import {formats as kinds,tileEndpoint} from '../../src/tile-endpoint.mjs';
export function options(reg){
 return [...builtins,...(reg?.items??[]).filter(x=>!reg?.paused?.includes(x.id)).map(x=>[x.id,x.name])];
}
export function checked(item){
 const {name,id,kind,url,attribution}=item;
 if(!/^base-[a-f0-9]{32}$/.test(id)||!name?.trim()||!Object.hasOwn(kinds,kind))throw Error('请填写底图名称并选择类型。');
 if(!/^https:\/\//.test(url)||/[?#@\s]/.test(url)||new URL(url).username||new URL(url).password)throw Error('请使用不带凭据和查询参数的 HTTPS 地址。');
 if(['vector','raster'].includes(kind)&&!['{x}','{y}','{z}'].every(v=>url.includes(v)))throw Error('请填写包含 {z}/{x}/{y} 的瓦片地址。');
 if(!attribution?.trim()||/[<>]/.test(attribution))throw Error('请填写纯文本来源署名。');
 tileEndpoint(item);
 return {name:name.trim(),id,kind,url,attribution:attribution.trim(),
   ...['wms','wmts'].includes(kind)?{layer:item.layer}:{},...kind==='wmts'?{matrix:item.matrix}:{}};

}
export async function registry(api,app){
 const actor=await identity(api);
 const id='chora-bases-'+app.replace(/^app-/,'');
 const path='/api/product-projections/'+id;
 let record;
 try{if(await visibleEditorProjection(api,id))record=(await api(path)).projection}
 catch(e){if(![403,404].includes(e.status))throw e;if(e.status===403)return {items:[],defaultId:'planet'}}
 let readonly=false;
 if(record&&String(record.ownerId)!==actor.id){
   const {data}=await api('/api/data-query/platform/applications?purpose=navigation');
   if(String(data.find(a=>a.id===app)?.ownerUserId)!==String(record.ownerId))throw Error('无法核对应用与目录所有者。');
   readonly=true;
 }
 if(record&&(record.componentId!==componentId||String(record.domainId)!==actor.domainId||record.visibility!=='private'||
   record.id!==id||record.description!=='Chora basemap catalogue'))throw Error('底图资源归属不匹配。');
 const data=record?JSON.parse(record.config.baseCatalogue):{defaultId:'planet',items:[]};
 data.items=data.items.map(checked);
 if(!options(data).some(([v])=>v===data.defaultId))throw Error('默认底图配置无效。');
 return {...data,paused:data.paused??[],readonly,revision:record?.revision??0,actor};
}
export async function persist(api,app,current,data){
 const [latest,info,allowed]=await Promise.all([registry(api,app),api('/api/data-query/platform/applications?purpose=navigation'),canBuild(api)]);
 if(!allowed||!current.actor||String(info.data.find(a=>a.id===app)?.ownerUserId)!==current.actor.id||!sameConfig(latest,current))throw Error('仅应用所有者可维护，若版本变化请刷新。');
 if(!latest.items.every((item,i)=>sameConfig(item,data.items[i])))throw Error('已登记的服务不能覆盖，请以新名称添加版本。');
 if(new Set([...builtins.map(([,name])=>name),...data.items.map(v=>v.name.trim())]).size!==data.items.length+builtins.length)
   throw Error('请使用不同的底图名称。');
 const path='/api/product-projections/chora-bases-'+app.replace(/^app-/,'');
 const next={items:data.items.map(checked),defaultId:data.defaultId,paused:data.paused??current.paused??[]};
 if(!Array.isArray(next.paused)||next.paused.some(id=>!next.items.some(item=>item.id===id)))throw Error('停用的底图不存在。');
 if(!options(next).some(([id])=>id===next.defaultId))throw Error('默认底图不可用。');
 await api(path,{method:'PUT',body:{name:'地图底图资源',description:'Chora basemap catalogue',componentId,visibility:'private',
   revision:latest.revision,inputs:{},outputs:{},operations:{},data:{},config:{baseCatalogue:JSON.stringify(next)}}});
 const saved=await registry(api,app);
 if(!sameConfig(saved.items,next.items)||!sameConfig(saved.paused,next.paused)||saved.defaultId!==next.defaultId)throw Error('回读不一致，请刷新。');
 return saved;
}
async function probe(item){
 const signal=AbortSignal.timeout(10000);
 const style=await customStyle(checked(item),globalStyle(),signal);
 for(const src of Object.values(style.sources)){
   let url=src.tiles?.[0];
   if(src.url?.startsWith('pmtiles://'))continue;
   if(src.url){
     const reply=await fetch(src.url,{signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
     if(!reply.ok)throw Error('无法读取瓦片目录。');
     url=(await reply.json()).tiles?.[0];
   }
   if(!url?.startsWith('https://'))throw Error('未找到 HTTPS 瓦片。');
   const tile=await fetch(url.replace(/\{[xyz]\}/g,'0').replace('{bbox-epsg-3857}','-20037508.342789244,-20037508.342789244,20037508.342789244,20037508.342789244'),{signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
   if(!tile.ok||!(await tile.blob()).size)throw Error('测试瓦片不可用，请核对范围或跨域配置。');
 }
}
export async function referencedBy(api,id){
 const actor=await identity(api);
 const refs=[];
 const seen=new Set();
 let cursor='';
 do{
   if(seen.has(cursor))throw Error('目录分页异常，请刷新。');
   seen.add(cursor);
   const q=new URLSearchParams({componentId:viewerId,scope:'all',limit:'50'});
   if(cursor)q.set('cursor',cursor);
   const page=await api('/api/product-projections?'+q);
   const list=page.items.filter(p=>String(p.ownerId)===actor.id&&/^chora-(edit|map|template|board)-[a-f0-9]{32}(-live)?$/.test(p.id));
   for(let i=0;i<list.length;i+=3){
     const batch=await Promise.all(list.slice(i,i+3).map(p=>api('/api/product-projections/'+p.id)));
     for(const {projection:p} of batch){
       if(String(p.ownerId)!==actor.id||String(p.domainId)!==actor.domainId)throw Error('资源归属发生变化。');
       if(JSON.parse(p.config.definition).maps.some(m=>m.provider===id))refs.push(p.name);
     }
   }
   cursor=page.nextCursor;
 }while(cursor);
 return refs;
}
export const ResourcePanel=defineComponent({
 props:['api','registry','app','close'],
 setup(props){
   const current=ref(props.registry);
   const tab=ref('服务'),health=reactive({});
   const form=reactive({name:'',kind:'raster',url:'',attribution:'',layer:'',matrix:''});
   const busy=ref(false),message=ref(''),passed=ref('');
   const item=()=>({...form,id:'base-'+crypto.randomUUID().replaceAll('-','')});
   const act=async fn=>{
     busy.value=true;message.value='';
     try{await fn()}catch(e){message.value=e.message}finally{busy.value=false}
   };
   const save=async data=>{
     current.value=await persist(props.api,props.app,current.value,data);
     Object.assign(props.registry,current.value);
     message.value='已保存，只影响新地图。';
   };
   const test=async()=>{await probe(item());passed.value=JSON.stringify(form);message.value='服务检查通过，请在地图中核对实际覆盖范围。'};
   const field=(key,label,placeholder)=>h('label',[label,h('input',{value:form[key],placeholder,onInput:e=>form[key]=e.target.value})]);
   const tabs=()=>current.value.readonly||!current.value.actor?['服务']:['服务','添加服务',...(current.value.revision?['授权']:[])];
   const testItem=async item=>{
     try{await probe(item);health[item.id]='可访问'}
     catch(e){health[item.id]='未通过';throw e}
   };
   function listing(){
     const reg=current.value,owner=reg.actor&&!reg.readonly;
     return [
       h('small',owner?'默认底图用于新建地图。停用后不再提供给新选择，旧图仍可访问。':'可使用管理员提供的底图。'),
       ...[...builtins.map(([id,name])=>({id,name})),...reg.items].map(item=>{
         const {id,name}=item,paused=reg.paused?.includes(id),active=reg.defaultId===id;
         return h('section',{class:'mc-base',key:id},[
           h('div',{class:'mk-line'},[h('strong',name),h('small',active?'默认':paused?'已停用':health[id]||kinds[item.kind]||'内置')]),
           item.kind&&active?h('small',health[id]||kinds[item.kind]):null,
           h('div',{class:'mk-tabs'},[
             owner&&!paused&&!active?h('button',{onClick:()=>act(()=>save({...reg,defaultId:id}))},'设为默认'):null,
             item.kind?h('button',{onClick:()=>act(()=>testItem(item))},'检查服务'):null,
             item.kind&&owner?h('button',{onClick:()=>act(async()=>{const refs=await referencedBy(props.api,id);message.value=refs.length?'本人资源中有 '+refs.length+' 份引用：'+refs.join('、'):'本人资源没有使用此服务。'})},'查看引用'):null,
             item.kind&&owner&&!active?h('button',{onClick:()=>act(()=>save({...reg,paused:paused?reg.paused.filter(k=>k!==id):[...reg.paused,id]}))},paused?'恢复':'停止新增使用'):null
           ])
         ]);
       })
     ];
   }
   return ()=>h('dialog',mapDialog('地图资源',busy,props.close),[
     h('header',[h('strong','地图资源'),h('button',{onClick:props.close,disabled:busy.value},'关闭')]),
     h('nav',{class:'mk-tabs',style:{padding:'10px 20px 0'}},tabs().map(name=>h('button',{disabled:busy.value,'aria-pressed':name===tab.value,onClick:()=>{tab.value=name;message.value=''}},name))),
     h('fieldset',{disabled:busy.value},tab.value==='授权'?[h(BaseRoles,{api:props.api,app:props.app})]:tab.value==='服务'?listing():[
       h('strong','添加底图服务'),field('name','名称','例如 园区电子地图'),
       h('label',['服务类型',h('select',{value:form.kind,onChange:e=>form.kind=e.target.value},Object.entries(kinds).map(([value,v])=>h('option',{value},v)))]),
       field('url','地址',['raster','vector'].includes(form.kind)?'https://…/{z}/{x}/{y}.png':'HTTPS 服务根地址或归档地址'),
       ['wms','wmts'].includes(form.kind)?field('layer','图层标识','服务中登记的图层名'):null,
       form.kind==='wmts'?field('matrix','矩阵集','层级编号为 0、1、2…'):null,
field('attribution','来源署名','地图提供方'),
       h('small','仅登记有权使用的服务。请勿填写密钥。使用 Web Mercator 瓦片，矢量服务须匹配图层样式。'),
       h('button',{onClick:()=>act(test)},'测试连接'),
       h('button',{class:'mk-primary',disabled:passed.value!==JSON.stringify(form),onClick:()=>act(async()=>{
         await save({items:[...current.value.items,item()],defaultId:current.value.defaultId});
         tab.value='服务';passed.value='';form.name='';form.url='';
       })},'保存底图')
     ]),h('p',{role:'status'},busy.value?'正在核对…':message.value)
   ]);
 }
});
