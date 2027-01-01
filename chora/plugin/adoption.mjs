import {execFileSync} from 'node:child_process';
import {ensure,same} from './plan.mjs';
import {hash} from './instance.mjs';
import {binding} from './catalog.mjs';
import {payloadHash} from './archive.mjs';
import {skillFiles,bindMarketAgent} from '../applications/chora/market-agent.mjs';

export function legacyProducts(rows,domain){
 const appId='ontomato-ai:application:chora';
 const one=items=>{ensure(items.length===1,'旧安装缺失或不唯一');return items[0]};
 const app=one(rows.filter(r=>r.id===appId));
 const inputs=Object.values(app.inputs).filter(i=>i.inputType==='PACKAGE');
 ensure(inputs.length===4,'旧应用依赖数量异常');
 const installed=inputs.map(i=>{
   const entry=one(rows.filter(r=>r.instanceId===i.installationId));
   ensure(entry.products.some(p=>p.id===i.id)&&i.scope.domainId===domain,'旧依赖归属不符');
   return entry;
 });
 const order=[app,...['history','editor','workspace','spatial'].map(key=>{
   const prefix='ontomato-ai:'+(key==='spatial'?'skill':'component-package')+':chora-'+key;
   return one(installed.filter(p=>p.id===prefix||key==='workspace'&&p.id.startsWith(prefix+'-')));
 })];
 ensure(order.every(r=>r.scope.kind==='domain'&&r.scope.domainId===domain&&/^sha256:[a-f0-9]{64}$/.test(r.checksum)&&
   /^\d+\.\d+\.\d+(-[\w.-]+)?$/.test(r.version)),'旧安装身份、摘要或版本异常');
 const workspace=order[3].id.split(':').at(-1);
 ensure(/^chora-workspace-[a-z0-9]+(-[a-z0-9]+)*$/.test(workspace)&&
   order[3].products.some(p=>p.id==='domain-package:'+workspace+':ChoraMapEditor'),'已有安装，请指定原状态目录');
 return {order,workspace,ids:binding(app)};
}
export async function adopt(api,rows,domain,version){
 const {order,workspace,ids}=legacyProducts(rows,domain);
 const products=order.map(({id,version,checksum,instanceId})=>({id,version,checksum,instanceId}));
 const parts=v=>v.split('-')[0].split('.').map(Number);
 ensure(parts(version).map((v,i)=>v-parts(products[0].version)[i]).find(n=>n)>0,'仅接管低于目标版本的旧实例');
 const files={};
 for(const path of skillFiles){
   const {content}=await api('/api/skills/chora-spatial/file?path='+encodeURIComponent(path));
   ensure(typeof content==='string','技能源文件不可读');
   files[path]=Buffer.from(content);
 }
 ensure(payloadHash(files)===products[4].checksum,'旧 Skill 内容与市场记录不符');
 const row={domainId:domain,products,fileHashes:Object.fromEntries(skillFiles.map(k=>[k,hash(files[k])]))};
 const status=await bindMarketAgent(api,row,ids.appId,ids.agentId);
 ensure(status.status==='ready'&&!status.changed,'请先核对旧应用的智能体绑定');
 return {row:{...row,sha256:hash(JSON.stringify(row))},ids,aliases:{'chora-workspace':workspace}};
}

// Reuse the existing service and its volume. Read only public identity and routing fields.
export function legacyService({network,platform,origin},appId){
 const run=(...args)=>execFileSync('docker',args,{encoding:'utf8',timeout:15000,stdio:['ignore','pipe','pipe']}).trim();
 const containers=run('ps','--filter','network='+network,'--filter','name=scene-acl','--format','{{.ID}}').split('\n').filter(Boolean);
 const found=[];
 for(const id of containers){
   const env=run('inspect','--format','{{range .Config.Env}}{{$k := index (split . "=") 0}}{{if or (eq $k "APPLICATION") (eq $k "PLATFORM") (eq $k "ORIGIN")}}{{println .}}{{end}}{{end}}',id).split('\n');
   if(!env.includes('APPLICATION='+appId))continue;
   ensure(env.includes('PLATFORM='+platform)&&env.includes('ORIGIN='+origin),'旧授权服务来源不符');
   const match=/^\d+\/tcp -> 127\.0\.0\.1:(\d+)$/.exec(run('port',id));
   ensure(match,'旧服务必须使用唯一回环端口');
   found.push({port:match[1],pin:run('exec',id,'cat','/data/identity.pub'),bind(data){
     ensure(same([data.appId,data.origin],[appId,origin]),'授权服务与接管目标不符');
   }});
 }
 ensure(found.length===1,'未找到唯一匹配的原场景授权服务，保留原实例');
 return found[0];
}
