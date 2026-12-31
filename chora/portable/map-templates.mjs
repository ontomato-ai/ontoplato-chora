import {identity,projection,viewerId,portablePlan,canBuild} from './protocol.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';

const prefix='chora-template-';
export async function templates(api){
 const owner=await identity(api);
 const list=[],seen=new Set();
 let cursor='';
 do{
   if(seen.has(cursor))throw Error('模板目录分页异常，请刷新。');
   seen.add(cursor);
   const q=new URLSearchParams({componentId:viewerId,scope:'all',limit:'50'});
   if(cursor)q.set('cursor',cursor);
   const page=await api('/api/product-projections?'+q);
   for(const p of page.items)if(/^chora-template-[a-f0-9]{32}$/.test(p.id)&&String(p.ownerId)===owner.id&&p.componentId===viewerId)
     list.push({id:p.id,name:p.name});
   cursor=page.nextCursor;
 }while(cursor);
 return list;
}
export async function readTemplate(api,id){
 if(!/^chora-template-[a-f0-9]{32}$/.test(id))throw Error('模板编号无效。');
 const [owner,{projection:p}]=await Promise.all([identity(api),api('/api/product-projections/'+id)]);
 if(p.id!==id||String(p.ownerId)!==owner.id||String(p.domainId)!==owner.domainId||
    p.componentId!==viewerId||p.visibility!=='private'||p.description!=='ChoraTemplate-v1')throw Error('无权使用此模板。');
 const plan=portablePlan(JSON.parse(p.config.definition));
 if(!sameConfig(p.data,projection(plan,0).data))throw Error('模板绑定已变化。');
 return plan;
}
export async function createTemplate(api,raw,title){
 const plan=portablePlan({...raw,title});
 if(plan.analysisRecipe||plan.blankDraft)throw Error('请选择已绑定本体数据的普通地图。');
 if(!await canBuild(api))throw Error('当前账号不可创建模板。');
 const id=prefix+crypto.randomUUID().replaceAll('-','');
 await api('/api/product-projections/'+id,{method:'PUT',body:{...projection(plan,0),description:'ChoraTemplate-v1',revision:0}});
 const saved=await readTemplate(api,id);
 if(!sameConfig(plan,saved))throw Error('模板回读不一致，请核对目录。');
}
