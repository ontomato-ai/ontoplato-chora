import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {content} from '../m16/snapshot.mjs';
import {identity} from '../../../chora/portable/current-user.mjs';
import {domainViewer} from '../../../chora/portable/viewer-id.mjs';

export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const path=id=>'/api/product-projections/'+id;
const fields=['name','description','visibility','componentId','config','inputs','outputs','operations','data'];
export const mapId=(key,type)=>type==='live'?'chora-map-'+key+'-live':'chora-'+type+'-'+key;
export const journal=(app,key)=>'/api/application-files/'+app+'/files/chora-edit-history-v1/chora-edit-'+key+'.json?use=workbench';

async function projection(api,id,owner,optional=false){
 const data=await api(path(id),{optional});
 if(!data&&optional)return null;
 const p=data.projection;
 assert(p.id===id&&p.editable&&p.visibility==='private'&&String(p.ownerId)===owner.id&&String(p.domainId)===owner.domainId);
 assert.equal(p.componentId,id.startsWith('chora-analysis-')?'domain-package:chora-workspace:ChoraMapEditor':domainViewer);
 return {id,revision:p.revision,body:Object.fromEntries(fields.filter(k=>p[k]!==undefined).map(k=>[k,p[k]]))};
}

export async function sessions(ctx){
 const hashes=await content(ctx);
 const id=readFileSync(join(ctx.kit,'session.id'),'utf8');
 assert(hashes[id]);
 const key=readFileSync(join(ctx.kit,'map.key'),'utf8');
 delete hashes[mapId(key,'edit')];
 delete hashes[mapId(key,'live')];
 const {artifacts}=await ctx.api('/api/assistant/sessions/'+id);
 return {hashes,artifacts:digest(JSON.stringify(artifacts??[]))};
}

export async function capture(ctx,key){
 const {api,appId}=ctx;
 const owner=await identity(api);
 const history=await api(journal(appId,key));
 assert(history.items.length>0&&history.path==='chora-edit-history-v1/chora-edit-'+key+'.json');
 const maps=[];
 for(const type of ['analysis','live','edit'])maps.push(await projection(api,mapId(key,type),owner));
 assert.equal(maps[0].body.description,'地理 Chora 共享专用 · '+appId);
 return {owner,maps,history,sessions:await sessions(ctx)};
}

export async function park(api,{maps,owner}){
 for(const map of maps){
   assert.deepEqual(await projection(api,map.id,owner),map);
   const result=await api(path(map.id)+'?revision='+map.revision,{method:'DELETE'});
   assert.equal(result.success,true);
   assert.equal(await projection(api,map.id,owner,true),null);
   console.log('archived',map.id.split('-')[1],map.revision);
 }
}

export async function restoreData(ctx,backup){
 const {api,appId}=ctx;
 const {owner,maps,key,history}=backup;
 assert.deepEqual(await identity(api),owner);
 for(const m of maps.toReversed()){
   const body=structuredClone(m.body);
   if(m.id===mapId(key,'analysis'))body.description='地理 Chora 共享专用 · '+appId;
   const current=await projection(api,m.id,owner,true);
   if(!current)await api(path(m.id),{method:'PUT',body:{...body,revision:0}});
   const fresh=await projection(api,m.id,owner);
   assert.deepEqual(fresh.body,body);
   console.log('verified',m.id.split('-')[1],m.revision,'=>',fresh.revision);
 }
 const file=journal(appId,key);
 if(!await api(file,{optional:true}))await api(file,{method:'PUT',body:history,createFile:true});
 assert.deepEqual(await api(file),history);
 assert.deepEqual(await sessions(ctx),backup.sessions);
 console.log('journal entries',history.items.length,'sessions and artifact list verified');
}
