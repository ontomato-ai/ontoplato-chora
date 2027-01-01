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
 return {sources,apply};
}
