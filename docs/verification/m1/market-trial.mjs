// Offline M1 only. Arguments: clean develop checkout and a target directory or four original ZIPs in the order below.
import {exportApplication} from '../m14/export.mjs';
import assert from 'node:assert/strict';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {build} from '../../../chora/applications/chora/build.mjs';
import {createHash} from 'node:crypto';
import {skillFiles} from '../../../chora/applications/chora/market-agent.mjs';
const [root,...paths]=process.argv.slice(2).map(x=>resolve(x));
const names=['chora-history','chora-workspace','chora-editor','chora-spatial'];
const kit=paths.length===1?paths[0]:null;
const zips=kit?names.map(n=>join(kit,n+'.zip')):paths;
const binding=kit?JSON.parse(readFileSync(join(kit,'binding.json'))):null;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const target=binding?.domainId??'audit-target';
const mod=p=>import(pathToFileURL(join(root,'packages/workbench-server',p)).href);
const {default:Zip}=await mod('node_modules/adm-zip/adm-zip.js');
const {readCurrentAppSdkRelease}=await mod('src/services/app-builder/sdk.ts');
const {createApplicationPackage,inspectApplicationPayload}=await mod('src/services/app-builder/application-package.ts');
const {prepareApplicationExportInputs,applicationProvidedMembers,bindApplicationInputs}=await mod('src/services/app-builder/market-inputs.ts');
const {createMarketPackage,marketPayloadChecksum,readMarketArchive,readMarketPackage}=await mod('src/services/market/manifest.ts');
const {manifest:{version,executionContext,hostTransport,messageBridge}}=await readCurrentAppSdkRelease();
const sdk={version,executionContext,hostTransport,messageBridge};
const temp=mkdtempSync(join(tmpdir(),'chora-audit-'));
const cli=(...args)=>JSON.parse(execFileSync(process.execPath,['--import','./packages/contracts/node_modules/tsx/dist/loader.mjs',
 'packages/workbench-server/src/services/market/market-cli.ts',...args,'--source','private','--public-index',join(temp,'public.json')],
 {cwd:root,encoding:'utf8'}));
const common={platformRange:'~5.1.0',description:'Offline audit fixture',maintainer:{name:'Audit',contact:'https://example.org'}};
function fixture(name,index){
 const input=readFileSync(zips[index]);
 const zip=new Zip(input);
 const skill=name==='chora-spatial',kind=skill?'skill':'component-package';
 if(kit){
  assert.equal(hash(input),binding.archives[name+'.zip']);
  if(skill){
   assert.deepEqual(zip.getEntries().filter(e=>!e.isDirectory).map(e=>e.entryName).sort(),skillFiles.map(f=>name+'/'+f));
   for(const f of skillFiles)assert.equal(hash(zip.readFile(name+'/'+f)),binding.fileHashes[f]);
  }
 }
 const provides=skill?[name]:JSON.parse(zip.readAsText('components.json')).map(c=>c.componentId);
 const release=skill?'0.0.1':JSON.parse(zip.readAsText('package.json')).version;
 const m={...common,id:'audit:'+kind+':'+name,kind,title:name,version:release,provides,inputs:[]};
 const path=join(temp,'packages',name);
 mkdirSync(path,{recursive:true});
 writeFileSync(join(path,'market.json'),JSON.stringify(m));
 writeFileSync(join(path,'payload.zip'),input);
 const products=provides.map(id=>({kind:skill?'SKILL':'COMPONENT',id:skill?id:'domain-package:'+id,sourceId:id,ownership:'installed'}));
 if(!skill)products.push({kind:'DOMAIN_COMPONENT_PACKAGE',id:'domain-package:'+name,sourceId:name,ownership:'installed'});
 const members=readMarketArchive(input);
 const checksum=marketPayloadChecksum(skill?new Map([...members].map(([p,b])=>[p.slice(name.length+1),b])):members);
 return {...m,checksum,instanceId:'00000000-0000-4000-8000-00000000000'+index,scope:{kind:'domain',domainId:binding?.domainId??'audit-source'},products,bytes:input.length};
}
function parse(items){
 const zip=new Zip(createApplicationPackage('Chora',items,sdk,'zh-CN'));
 const payload=new Map(zip.getEntries().map(e=>[e.entryName,e.getData()]));
 return {payload,pack:inspectApplicationPayload(payload,sdk,'zh-CN')};
}
async function trial(mode,deps){
 const source=kit&&readFileSync(join(kit,'application.source.json'));
 if(kit)assert.equal(hash(source),binding.source);
 const files=kit?JSON.parse(source):await build({appId:'app-33333333-3333-4333-8333-333333333333',agentId:'11111111-1111-4111-8111-111111111111',market:{domainId:'audit-source'}});
 const prepared=prepareApplicationExportInputs(parse(files).pack,deps);
 const {payload,pack}=parse(prepared.files);
 const declaration={...common,id:'audit:application:chora',kind:'application',sourceLevel:'private',version:'0.0.1',title:'Chora',
  inputs:prepared.inputs,provides:applicationProvidedMembers(pack.source),checksum:marketPayloadChecksum(payload)};
 let out=createMarketPackage(payload,declaration,'private');
 if(kit){
  const records=deps.map(({instanceId,id,title,version,platformRange,checksum,scope,products})=>({
    instanceId,id,title,version,platformRange,checksum,scope,sourceLevel:'private',grants:[],inputs:{},
    products:products.map(p=>({...p,version}))
  }));
  const {kind,inputs,provides,checksum,...metadata}=declaration;
  const exported=await exportApplication(root,kit,records,metadata);
  assert.deepEqual(readMarketPackage(exported).manifest,readMarketPackage(out).manifest);
  out=exported;
  records[0].scope={kind:"domain",domainId:"other"};
  await assert.rejects(exportApplication(root,kit,records,metadata),/安装域/);
 }
 const folder=join(temp,'packages/app'),dest=join(temp,mode);
 mkdirSync(folder,{recursive:true});
 writeFileSync(join(folder,'package.zip'),out);
 const staged=cli('stage','--packages',join(temp,'packages'),'--previous',join(temp,'private.json'),'--out-dir',dest);
 const plan=cli('plan','--index',join(dest,'index.json'),'--id',declaration.id,'--version',declaration.version,'--platform','5.1.0','--scope','domain');
 const result={mode,platform:staged.platformVersion,artifacts:staged.artifacts.map(a=>a.id),
   ordered:plan.map(p=>p.id),site:plan.flatMap(p=>p.siteInputs.map(s=>s.inputType))};
 assert.equal(plan.length,5);
 assert.deepEqual(new Set(result.ordered),new Set([...deps.map(d=>d.id),declaration.id]));
 assert.equal(result.ordered.at(-1),declaration.id);
 assert.deepEqual(result.site,['AGENT']);
 if(mode==='member'){
  const bindings={},installed=new Map();
  for(const input of prepared.inputs){
   bindings[input.key]={id:input.id??'22222222-2222-4222-8222-222222222222'};
   if(input.id)installed.set(input.key,{...deps.find(d=>d.id===input.id),scope:{kind:'domain',domainId:target}});
  }
  const bound=bindApplicationInputs(pack,prepared.inputs,bindings,installed);
  const app=JSON.parse(bound.find(f=>f.path==='application.json').content);
  result.skillNamespaceAfterBinding=app.delivery.skills[0].namespace.domainId;
  assert.equal(result.skillNamespaceAfterBinding,kit?target:'audit-source');
  assert.deepEqual(app.panelUses[0].defaultAgent,{kind:'id',id:'22222222-2222-4222-8222-222222222222'});
 }
 return result;
}
try{
 for(const source of ['public','private'])writeFileSync(join(temp,source+'.json'),JSON.stringify({source,entries:[]}));
 const deps=names.map(fixture);
 const results=[];
 for(const mode of ['member'])results.push(await trial(mode,deps));
 console.log(JSON.stringify({sdk,fixtures:deps.map(({title,version,bytes})=>({title,version,bytes})),results},null,2));
}finally{rmSync(temp,{recursive:true,force:true})}
