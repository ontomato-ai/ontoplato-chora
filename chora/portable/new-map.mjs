import {identity,canBuild,editorLocation,resources,portablePlan,projection,viewerId} from './protocol.mjs';
import {newMapTitle} from './map-title.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {emptyPlan,plain} from '../src/multi/model.mjs';

export function blank(title,provider='planet'){
 const p=emptyPlan(title);
 p.blankDraft=true;
 p.maps[0].provider=provider;
 return p;
}
export async function saveNew(api,raw,app,key,actor,readMap){
 const plan=portablePlan(raw);
 const [owner,editor,can]=await Promise.all([identity(api),editorLocation(api,false,app),canBuild(api)]);
 if(!can||!sameConfig(actor,owner)||app!==editor.app)throw Error('账号或地图应用已变化，请刷新后再试。');
 const ids=resources(key,editor.path);
 await readMap(api,plan);
 plan.title=await newMapTitle(api,owner,editor,plan.title,false);
 const path='/api/product-projections/'+ids.draft;
 const payload={...projection(plan,0),revision:0};
 if(!sameConfig(owner,await identity(api)))throw Error('账号已变化。');
 await api(path,{method:'PUT',body:payload});
 const {projection:p}=await api(path);
 if(p.id!==ids.draft||p.revision!==1||!p.editable||p.visibility!=='private'||p.componentId!==viewerId||
    String(p.ownerId)!==owner.id||String(p.domainId)!==owner.domainId||!sameConfig(payload.data,p.data)||
    !sameConfig(plan,JSON.parse(p.config.definition)))throw Error('未能确认保存结果，请刷新我的地图核对。');
 return ids.address;
}

export async function catalogue(api){
 const reply=await api('/api/data-query/ontology/query/overview');
 const list=(reply.data??reply).classes;
 if(!Array.isArray(list)||list.some(c=>!c.name))throw Error('本体目录不可用。');
 return list.map(c=>({id:c.name,name:c.description||c.name}));
}
export async function describe(api,type){
 const value=await api('/api/data-query/ontology/query/schema',{method:'POST',body:{classNames:[type]}});
 const c=(value.data??value).classes?.find(v=>v.className===type);
 if(!c?.attrs?.length||new Set(c.attrs.map(a=>a.name)).size!==c.attrs.length||c.attrs.filter(a=>a.primaryKey).length!==1)
   throw Error('请选用具有唯一主键和可读字段的对象。');
 return c;
}
export function suggest(attrs,axis){
 const re=axis==='x'?/^(longitude|lon|lng|经度)$/i:/^(latitude|lat|纬度)$/i;
 const found=attrs.filter(a=>re.test(a.name)||re.test(a.attrDesc));
 return found.length===1?found[0].name:'';
}
export function sourceFrom(c,id,x,y){
 const labels=Object.fromEntries(c.attrs.map(a=>[a.name,a.attrDesc||a.name]));
 if(!x||!y||x===y||![x,y].every(k=>Object.hasOwn(labels,k)))throw Error('请选择不同的经度和纬度字段。');
 return {type:c.className,kind:'ontology',name:c.classDesc||c.className,id,key:c.attrs.find(a=>a.primaryKey).name,x,y,display:{labels}};
}
export function withLayer(raw,source,form){
 const p=plain(raw);
 if(p.analysisRecipe)throw Error('分析结果依赖原计算过程，请从数据新建地图。');
 delete p.blankDraft;
 p.sources.push(source);
 const map=p.maps.find(m=>m.id===form.map);
 if(!map)throw Error('请选择地图视图。');
 map.source??=source.id;
 const layer={id:'layer_'+source.id,name:source.name,type:form.type,map:map.id,source:source.id};
 if(form.type==='Column'){
   if(!Number.isFinite(form.height)||form.height<1||form.height>100)throw Error('高度倍数范围是 1 至 100。');
   if(!Object.hasOwn(source.display.labels,form.measure))throw Error('请选择柱高数值。');
   Object.assign(layer,{measure:form.measure,height:form.height, radius:35,palette:'Sunset'});
   map.pitch??=48;
 }
 p.layers.push(layer);
 return p;
}
export function detach(raw,id){
 const p=plain(raw);
 if(p.analysisRecipe||p.relations.some(r=>r.from===id||r.to===id)||p.nodes.some(n=>n.source===id))
   throw Error('请先处理引用此来源的组件、关系或分析。');
 const removed=new Set(p.layers.filter(l=>l.source===id).map(l=>l.id));
 if(p.filterBindings.some(b=>removed.has(b.from))||p.maps.some(m=>m.focus?.source===id))
   throw Error('请先解除关联的筛选和定位。');
 p.sources=p.sources.filter(s=>s.id!==id);
 p.layers=p.layers.filter(l=>!removed.has(l.id));
 for(const m of p.maps)if(m.source===id)delete m.source;
 if(!p.sources.length&&!p.layers.length)p.blankDraft=true;
 return portablePlan(p);
}
