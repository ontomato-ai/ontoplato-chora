import {pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import './domain-viewer.mjs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {domain,post,lab,password,login,dq,origin} from './local.mjs';
import {readMap} from '../../../chora/portable/data.mjs';
import {sharing} from '../../../chora/applications/chora/sharing.mjs';
import {mapAccess} from '../../../chora/applications/chora/access.mjs';
export async function exercise(verify,profile='east'){
assert(['east','analyst','viewer','retain'].includes(profile));
const side=profile==='retain'?'retain':profile==='east'?'east':'blank';
const {api,domainId}=await domain(side);
const {api:other}=await domain(origin==='http://127.0.0.1:19327'?'east':side==='east'?'west':'clean');
const kit=readFileSync(join(lab,side+'.kit'),'utf8');
const {appId,agentId}=JSON.parse(readFileSync(join(kit,'installed.json')));
const key=readFileSync(join(kit,'map.key'),'utf8'),ref='live-'+key;
const check=async(client,view,analysis)=>{
 const result=await mapAccess(client,ref);
 console.log('access',result);
 assert.deepEqual(result,{view,analysis,owner:false});
};
await check(other,false,false);
const {data:app}=await api(dq+'/platform/applications/catalogue/'+appId);
const panel=app.panelUses[0].panelId;
const response=await api('/api/product-panels/'+panel);
let service=sharing(api,appId,agentId,key,{panel,manifest:response.panel.manifest});
const user={retain:'chora111member',east:'chora15member',analyst:'chora110member',viewer:'chora110viewer'}[profile];
const call=async(path,body)=>{
 const r=await api(dq+'/'+path,post(body));
 if(r.kind&&r.kind!=='success')throw Error(path+' '+r.kind+' '+r.code);
 return r.data;
};
const list=async()=>(await call('user/getUserInfoPage',{pageNum:1,pageSize:50,cdt:user})).data.filter(u=>u.loginCode===user);
if(!(await list()).length)await call('panel/governance/users/save',{values:{userName:user,loginCode:user,loginPasswd:password(user),roleIds:[]}});
const members=await list();
assert.equal(members.length,1);
const target=(await service.directory()).members.find(m=>m.id===members[0].id);
assert(target);
const member=await login(user,domainId);
const initial=await service.review(target);
assert(!initial.view&&!initial.analysis&&!initial.map,'测试成员已有地图授权，保留原状并停止');
await check(member,false,false);
const description=side==='retain'?'M111 retain':side==='east'?'M15 east':'M110 '+profile;
const postName=description+' station fields';
const findPolicy=async()=>(await call('post/getPostInfoPage',{pageNum:1,pageSize:50,cdt:postName})).data.find(p=>p.postName===postName);
let addedPolicy;
async function detach(){
 if(!addedPolicy)return;
 const policy=await findPolicy();
 assert.equal(policy?.id,addedPolicy.id);
 assert.equal(policy.postDesc,description);
 const role=(await call('user/getEffectivePermissions',{userId:target.id})).effectiveRoles.find(r=>r.roleName==='Chora · 成员 · '+target.id);
 assert.equal(role?.id,addedPolicy.roleId);
 const attached=async()=>(await call('role/getRolePosts',{id:role.id})).some(r=>r.postId===policy.id);
 if(await attached())await call('panel/governance/roles/remove-policies',{id:role.id,policyIds:[policy.id]});
 assert.equal(await attached(),false);
}
try{
 const view=await service.setAccess(target,'view');
 console.log('view gaps',view.gaps,view.missing);
 if(view.missing.length){
  const role=(await call('user/getEffectivePermissions',{userId:target.id})).effectiveRoles.find(r=>r.roleName==='Chora · 成员 · '+target.id);
  assert(role);
  await check(member,false,false);
  const existing=await findPolicy();
  const policy=existing??await call('panel/governance/policies/save',{values:{postName,postType:2,postDesc:description,
    dataPermissions:{m15site:{fieldPermissions:{id:1,name:1,lon:1,lat:1,amount:1},rowPermission:''}}}});
  assert(policy.id);
  assert(!(await call('role/getRolePosts',{id:role.id})).some(r=>r.postId===policy.id),'字段授权已存在');
  addedPolicy={id:policy.id,roleId:role.id};
  await call('panel/governance/roles/add-policies',{id:role.id,policyIds:[policy.id]});
 }
 await check(member,true,false);
 async function readRows(){
  const {projection}=await member('/api/product-projections/chora-map-'+key+'-live');
  const plan=JSON.parse(projection.config.definition);
  const {data}=await readMap(member,plan);
  assert.deepEqual(data[plan.sources[0].id].map(r=>r.id).sort(),side==='east'?['E1','E2','E3']:['W1','W2']);
  console.log('member rows verified');
 }
 await readRows();
 if(process.argv.includes('--ui')&&profile!=='viewer'){
  const child=spawn(process.execPath,[join(import.meta.dirname,'ui.mjs'),side,'live','member'],{stdio:'inherit',timeout:180000});
  const [code]=await once(child,'close');
  assert.equal(code,0,'成员页面检查未完成');
 }
 await check(other,false,false);
 const analysis=!['viewer','retain'].includes(profile);
 if(analysis)await service.setAccess(target,'analysis');
 await check(member,true,analysis);
 if(verify)await verify({target,call,member,replace:next=>{assert.equal(profile,'retain');service=next},check,readRows,permissions:()=>call('user/getEffectivePermissions',{userId:target.id})});
 await check(member,true,analysis);
 await check(other,false,false);
}finally{
 try{await service.setAccess(target,'none')}finally{await detach()}
 await check(member,false,false);
 if(['retain','blank'].includes(side)){
   await assert.rejects(member('/api/product-projections/chora-map-'+key+'-live'),error=>[403,404].includes(error.status));
   console.log(profile,'revocation verified');
 }
}
}
if(import.meta.url===pathToFileURL(process.argv[1]).href)await exercise();
