import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanup} from './component-cleanup.mjs';
import {legacyProducts} from './adoption.mjs';

test('只接管同域应用实际依赖的唯一实例',()=>{
 const scope={domainId:'d',kind:'domain'};
 const rows=['application:chora','component-package:chora-history','component-package:chora-editor',
   'component-package:chora-workspace-custom','skill:chora-spatial'].map((id,i)=>({
     id:'ontomato-ai:'+id,instanceId:String(i),scope,checksum:'sha256:'+'a'.repeat(64),version:'1.0.0',
     products:[{kind:i?'COMPONENT':'APPLICATION',id:i===3?'domain-package:chora-workspace-custom:ChoraMapEditor':'p'+i}]
   }));
 rows[0].inputs=[{inputType:'AGENT',id:'agent',scope},...rows.slice(1).map(r=>({
   inputType:'PACKAGE',installationId:r.instanceId,id:r.products[0].id,scope
 }))];
 assert.equal(legacyProducts(rows,'d').workspace,'chora-workspace-custom');
 assert.throws(()=>legacyProducts(rows,'other'));
 assert.throws(()=>legacyProducts([...rows,rows[3]],'d'));
 assert.throws(()=>legacyProducts(rows.slice(0,-1),'d'));
});

test('清理必须有实例凭据、无引用且官方允许，写入前重查',async()=>{
 const name='chora-workspace-v1-0-0',id='domain-package:'+name;
 const old={id:'pub:component-package:'+name,instanceId:'old',checksum:'abc',scope:{kind:'domain',domainId:'d'},inputs:{},
   products:[{id,kind:'DOMAIN_COMPONENT_PACKAGE',ownership:'installed'},{id:id+':Editor',kind:'COMPONENT',ownership:'installed'}]};
 for(const reason of ['policy','projection','dependency','403','unmanaged','market','race','eligible']){
   const active={id:'app',inputs:reason==='dependency'?[{installationId:'old'}]:[]};
   let rows=[active,old],calls=0;
   const api=async(path,options)=>{
     if(path==='/api/market/installations')return {installations:rows};
     if(path.startsWith('/api/product-projections?'))return {items:[],nextCursor:null,total:reason==='projection'?1:0};
     if(path.endsWith('/uninstall-preflight')){
       if(reason==='403')throw Object.assign(Error(),{status:403});
       return {installation:old,issues:reason==='market'||reason==='race'&&++calls>1?[{}]:[]};
     }
     assert.equal(options.method,'DELETE');
     assert.equal(reason,'eligible');
     rows=[active];
   };
   const access={directory:()=>[{id:1}],grants:()=>reason==='policy'?[{target:{id}}]:[]};
   const run=()=>cleanup(api,access,{domainId:'d',publisher:'pub',products:[active]},reason==='unmanaged'?[]:[old],true);
   if(reason==='race')await assert.rejects(run(),/引用/);
   else assert.deepEqual((await run())[0].refs,reason==='eligible'?[]:[reason]);
   assert.equal(rows.length,reason==='eligible'?1:2);
 }
});
