import {ensure,same} from './plan.mjs';

// Mirror only component USE on the original Chora roles. Original policies remain immutable.
export function componentAccess(api,app,aliases){
 const marker='地理 Chora 共享专用 · '+app;
 const post=async(path,body)=>{
   const result=await api('/api/data-query/'+path,{method:'POST',body});
   ensure(result.data!=null&&(!result.kind||result.kind==='success'),'无法确认组件授权');
   return result.data;
 };
 const grants=policyId=>post('platform/governance/policy-configuration/objects',{policyId});
 const usage=id=>post('panel/governance/policies/usage',{id});
 async function directory(){
   const rows=[];
   for(let pageNum=1;;pageNum++){
     const page=await post('post/getPostInfoPage',{pageNum,pageSize:50,cdt:''});
     ensure(Number.isSafeInteger(page.totalPages)&&Array.isArray(page.data),'授权策略目录异常');
     rows.push(...page.data);
     if(pageNum>=page.totalPages)return rows;
     ensure(page.data.length,'授权目录不完整');
   }
 }
 async function sources(){
   const rows=[];
   for(const policy of (await directory()).filter(p=>p.postDesc===marker&&p.postType===3)){
     const ids=(await grants(policy.id)).filter(g=>g.verb==='USE'&&g.target.kind==='COMPONENT')
       .map(g=>aliases[g.target.id]).filter(Boolean).sort();
     if(!ids.length)continue;
     const data=await usage(policy.id);
     const roles=data.roles.map(r=>r.id).sort();
     ensure(roles.length===data.roleCount&&new Set(roles).size===roles.length,'策略绑定不完整');
     if(roles.length)rows.push({source:policy.id,ids,roles});
   }
   return rows.sort((a,b)=>String(a.source).localeCompare(String(b.source)));
 }
 async function apply({source,ids,roles},version){
   const postName='Chora · 组件使用 · '+version+' · '+source;
   const postDesc='Chora component USE · '+app;
   const found=(await directory()).filter(p=>p.postName===postName);
   ensure(found.length<=1,'同名组件策略不唯一');
   const item=found[0]??await post('panel/governance/policies/save',{values:{postName,postType:3,postDesc}});
   const id=item.id;
   ensure(id&&(!found.length||item.postType===3&&item.postDesc===postDesc),'组件策略归属不符');
   const current=await usage(id);
   ensure(current.roles.every(r=>roles.includes(r.id)),'额外的策略使用者');
   if(!(await grants(id)).length){
     ensure(!current.roleCount&&!current.userCount,'组件策略已授权但内容为空');
     await post('panel/governance/policies/save',{id,values:{componentGrants:Object.fromEntries(ids.map(k=>[k,'use']))}});
   }
   const actual=await grants(id);
   ensure(actual.every(g=>g.target.kind==='COMPONENT'&&g.verb==='USE')&&same(actual.map(g=>g.target.id).sort(),ids),'组件策略不一致');
   for(const role of roles){
     if(current.roles.some(r=>r.id===role))continue;
     ensure((await usage(source)).roles.some(r=>r.id===role),'原角色已撤权');
     await post('panel/governance/roles/add-policies',{id:role,policyIds:[id]});
   }
   ensure(same((await usage(id)).roles.map(r=>r.id).sort(),roles),'组件角色回读失败');
 }
 async function sync(version,retired=false){
   const wanted=await sources();
   const prefix='Chora · 组件使用 · '+version+' · ';
   const owned=(await directory()).filter(p=>p.postDesc==='Chora component USE · '+app&&p.postName.startsWith(prefix));
   ensure(new Set(owned.map(p=>p.postName)).size===owned.length,'重复的组件授权策略');
   for(const item of owned){
     const source=item.postName.slice(prefix.length);
     const target=wanted.find(r=>String(r.source)===source);
     const active=await usage(item.id);
     const rules=await grants(item.id);
     ensure(source&&item.postType===3&&active.roles.length===active.roleCount&&
       rules.every(g=>g.verb==='USE'&&g.target.kind==='COMPONENT'&&Object.values(aliases).includes(g.target.id)),
       '组件授权归属异常，停止同步');
     const ids=rules.map(g=>g.target.id).sort();
     const change=target&&!same(target.ids,ids);
     for(const role of active.roles){
       if(!change&&target?.roles.includes(role.id))continue;
       ensure(same(await sources(),wanted),'同步期间来源变化');
       await post('panel/governance/roles/remove-policies',{id:role.id,policyIds:[item.id]});
       ensure(!(await usage(item.id)).roles.some(r=>r.id===role.id),'组件撤权回读失败');
     }
     if(change&&!retired){
       const now=await usage(item.id);
       ensure(!now.roleCount&&!now.userCount&&same(await grants(item.id),rules),'授权策略使用中或内容变化');
       await post('panel/governance/policies/save',{id:item.id,values:{componentGrants:Object.fromEntries(target.ids.map(k=>[k,'use']))}});
     }
   }
   if(!retired)for(const row of wanted){
     ensure(same(await sources(),wanted),'授权来源已改变');
     await apply(row,version);
   }
   ensure(same(await sources(),wanted),'同步后授权来源变化');
   return wanted.length;
 }
 return {sources,apply,sync,directory,grants};
}
