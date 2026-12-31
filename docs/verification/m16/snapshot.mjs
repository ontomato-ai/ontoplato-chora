import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {definitions} from '../../../chora/geo-agent/agent-path.mjs';

const inventory=async api=>(await api('/api/market/installations')).installations;
const read=(kit,file)=>readFileSync(join(kit,file),'utf8');
const hash=value=>createHash('sha256').update(value).digest('hex');
const digest=value=>hash(JSON.stringify(value));
const objects=row=>row.products.map(p=>[p.kind,p.sourceId,p.id,p.ownership].join('/')).sort();
async function* pages(api,path,key){
 const seen=new Set();
 let cursor;
 do{
   const query=cursor?'&cursor='+encodeURIComponent(cursor):'';
   const page=await api(path+query);
   assert(Array.isArray(page[key]),'目录响应无效');
   yield* page[key];
   cursor=page.nextCursor;
   if(cursor!=null){
     assert(typeof cursor==='string'&&cursor&&!seen.has(cursor),'分页异常');
     seen.add(cursor);
   }
 }while(cursor);
}

export async function content(ctx){
 const {api,agentId,kit}=ctx;
 const state={};
 const maps='/api/product-projections?scope=all&limit=50&componentId=domain-package%3Achora-editor%3AChoraPublishedMap';
 for await(const {id} of pages(api,maps,'items')){
   if(!/^chora-(edit-[a-f0-9]{32}|map-[a-f0-9]{32}-live|board-[a-f0-9]{32})$/.test(id))continue;
   const {projection:p}=await api('/api/product-projections/'+id);
   assert.equal(p.id,id);
   state[id]=digest([p.revision,p.name,p.ownerId,p.domainId,p.visibility,p.componentId,p.config,p.data]);
 }
 const sessions='/api/assistant/sessions';
 for await(const {id} of pages(api,sessions+'?agentId='+agentId,'sessions')){
   const {session,messages,latestRun}=await api(sessions+'/'+id);
   assert.equal(session.agentId,agentId);
   assert.equal(session.id,id);
   assert(!['running','queued'].includes(session.latestRun?.status),'会话正在运行');
   state[id]=digest([session.agentId,session.title,messages,latestRun?.artifacts]);
 }
 if(existsSync(join(kit,'map.key'))){
   const key=read(kit,'map.key');
   assert(state['chora-edit-'+key]&&state['chora-map-'+key+'-live'],'缺少验收地图');
 }
 if(existsSync(join(kit,'session.id')))assert(state[read(kit,'session.id')],'缺少验收会话');
 return state;
}
export async function snapshot(ctx,grants){
 const {api,appId,agentId}=ctx;
 const state={};
 const rows=await inventory(api);
 for(const row of rows){
   state[row.id]=digest([row.instanceId,row.scope,objects(row),row.inputs,row.grants]);
 }
 state.agent=digest(await api(definitions+'/'+agentId));
 const {data:app}=await api('/api/data-query/platform/applications/catalogue/'+appId);
 state.entry=digest([app.id,app.panelUses,app.entry?.path]);
 Object.assign(state,await content(ctx));
 if(grants){
   await grants.check(grants.member,true,true);
   const permissions=await grants.permissions();
   state.grants=digest([permissions.objectGrants.map(digest).sort(),permissions.effectiveDataPermission]);
   assert(permissions.objectGrants.length);
 }
 return state;
}
