// Offline only. Load the same pinned host modules as the compatibility probe.
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {checkDelivery} from '../../../chora/portable/market-binding.mjs';
import {skillFiles} from '../../../chora/applications/chora/market-agent.mjs';

const check=(ok,reason)=>{if(!ok)throw Error(reason)};
const hash=data=>createHash('sha256').update(data).digest('hex');
export async function exportApplication(root,kit,records,metadata){
 const load=p=>import(pathToFileURL(join(root,'packages',p)).href);
 const {marketInstallationSchema,marketApplicationExportRequestSchema}=await load('contracts/src/market.ts');
 const {readMarketArchive,marketPayloadChecksum,createMarketPackage}=await load('workbench-server/src/services/market/manifest.ts');
 const {prepareApplicationExportInputs,applicationProvidedMembers}=await load('workbench-server/src/services/app-builder/market-inputs.ts');
 const {createApplicationPackage,inspectApplicationPayload}=await load('workbench-server/src/services/app-builder/application-package.ts');
 const {readCurrentAppSdkRelease}=await load('workbench-server/src/services/app-builder/sdk.ts');
 const deps=marketInstallationSchema.array().length(4).safeParse(records);
 const request=marketApplicationExportRequestSchema.safeParse(metadata);
 check(deps.success&&request.success&&request.data.sourceLevel==='private'&&!request.data.inputs,'请核对四条安装回执及私有应用发布信息。');
 const binding=JSON.parse(readFileSync(join(kit,'binding.json')));
 const source=readFileSync(join(kit,'application.source.json'));
 check(hash(source)===binding.source,'应用源码摘要不一致。');
 const files=JSON.parse(source);
 checkDelivery(JSON.parse(files.find(f=>f.path==='application.json').content).delivery,binding.domainId);
 const expected=new Set();
 for(const name of ['chora-editor','chora-history','chora-workspace','chora-spatial']){
   const archive=readFileSync(join(kit,name+'.zip'));
   check(hash(archive)===binding.archives[name+'.zip'],'交付归档摘要不一致。');
   let members=readMarketArchive(archive);
   if(name==='chora-spatial'){
     check(members.size===skillFiles.length,'技能成员数量不一致。');
     members=new Map(skillFiles.map(path=>{
       const data=members.get(name+'/'+path);
       check(data&&hash(data)===binding.fileHashes[path],'技能成员摘要不一致。');
       return [path,data];
     }));
   }
   expected.add(marketPayloadChecksum(members));
 }
 for(const dep of deps.data)check(dep.scope.kind==='domain'&&dep.scope.domainId===binding.domainId&&
   expected.delete(dep.checksum),'安装域或已装依赖的市场摘要不一致。');
 const {manifest:{version,executionContext,hostTransport,messageBridge}}=await readCurrentAppSdkRelease();
 const sdk={version,executionContext,hostTransport,messageBridge};
 const pack=items=>readMarketArchive(createApplicationPackage('Chora',items,sdk,'zh-CN'));
 const inspect=payload=>inspectApplicationPayload(payload,sdk,'zh-CN');
 const prepared=prepareApplicationExportInputs(inspect(pack(files)),deps.data);
 const payload=pack(prepared.files);
 const ids=new Set(prepared.inputs.map(i=>i.id).filter(Boolean));
 check(ids.size===4&&deps.data.every(d=>ids.has(d.id))&&prepared.inputs.filter(i=>!i.id).length===1&&
   prepared.inputs.some(i=>!i.id&&i.inputType==='AGENT'),'依赖或智能体绑定不完整。');
 return createMarketPackage(payload,{...request.data,kind:'application',inputs:prepared.inputs,
   provides:applicationProvidedMembers(inspect(payload).source),checksum:marketPayloadChecksum(payload)},'private');
}

if(import.meta.url===pathToFileURL(process.argv[1]).href){
 const args=process.argv.slice(2).map(p=>resolve(p));
 check(args.length===5,'参数为平台目录、交付目录、安装记录 JSON、发布信息 JSON、输出文件。');
 const [root,kit,records,metadata,out]=args;
 function read(path){
   try{return JSON.parse(readFileSync(path))}catch{throw Error('无法读取安装记录或发布信息。')}
 }
 writeFileSync(out,await exportApplication(root,kit,read(records),read(metadata)),{flag:'wx'});
}
