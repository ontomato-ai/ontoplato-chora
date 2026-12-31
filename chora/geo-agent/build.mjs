import {composeGuide} from './compose-guide.mjs';
import {previewAssets,mapProtocol} from '../workbench/preview-assets.mjs';
import {mkdir,copyFile,readFile,writeFile,mkdtemp} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {build} from 'esbuild';
import {privateMapDefine} from './private-map.mjs';
import {profile} from './profile.mjs';
import {templateProfile} from './enhanced/profile.mjs';
import {readViewAssets} from './enhanced/assets.mjs';
import {describeMember} from '../src/multi/contract.mjs';

const dir=fileURLToPath(new URL('.',import.meta.url));
const renderer=fileURLToPath(new URL('../../dist/catalog/',import.meta.url));
const out=fileURLToPath(new URL('../../dist/geo-agent/',import.meta.url));
const args=process.argv.slice(2);
// Older build scripts may still pass this flag. Both paths ship one Skill.
if(args[0]==='--editor')args.shift();
const market=args[0]==='--market';
if(market)args.shift();
const domain=args[0]&&!args[0].startsWith('--')?args.shift():undefined;
if(domain&&!/^[\w-]+$/.test(domain)||args.length&&(!domain||args[0]!=='--profile'||args.length!==2))
 throw Error('用法 build.mjs [目标域 [--profile 独立配置目录]]。不再内置任何区域。');
const folder=args.length?resolve(args[1]):null;
const registration=process.env.CHORA_MAP_PROJECT;
if(market&&(!domain||folder||registration))throw Error('市场构建只接受目标域，不能混入旧站登记或配置。');
const project=registration?JSON.parse(await readFile(resolve(registration),'utf8')):null;
const workspace=market?{CHORA_MARKET_DOMAIN:JSON.stringify(domain),CHORA_DOMAIN_VIEWER:'true'}:project?privateMapDefine(project,domain):{};
const assets=await readViewAssets();
let hasShowcase=false;
if(folder){
 const config=profile(JSON.parse(await readFile(join(folder,'profile.json'),'utf8')));
 if(config.domainId!==domain)throw Error('目标域与配置不一致');
 const raw=await readFile(join(folder,'showcase.json'),'utf8').catch(e=>{if(e.code!=='ENOENT')throw e});
 if(raw!==undefined){
   const settings=templateProfile(JSON.parse(raw));
   if(settings.domainId!==config.domainId)throw Error('交互专题属于其他业务域');
   hasShowcase=true;
 }
}
await mkdir(out,{recursive:true});
const work=await mkdtemp(join(out,'package-'));
const dist=join(work,'chora-spatial');
await mkdir(dist);
const zip=name=>execFileSync('zip',['-qr',name+'.zip',name],{cwd:work});
async function previewCatalog(){
 const file='catalog.json';
 const catalog=JSON.parse(await readFile(join(renderer,file),'utf8'));
 const name='ChoraCategoryControl';
 const item=catalog.find(c=>c.exportName===name);
 item.choraMapV1.optionalConfig=describeMember(name,{},{[name]:true}).optionalConfig;
 await writeFile(join(dist,file),JSON.stringify(catalog,null,2)+'\n');
}
await Promise.all([
 writeFile(join(work,'deployment.json'),JSON.stringify({domain,profile:!!folder})),
 build({plugins:[mapProtocol],entryPoints:[join(dir,'cli.mjs')],bundle:true,platform:'node',target:'node20',format:'cjs',minify:true,
   legalComments:'eof',outfile:join(dist,'geo.cjs'),loader:{'.md':'text'},
   define:{...workspace,CHORA_ENHANCED_ASSETS:JSON.stringify(assets)}}),
 (async()=>{
   let guide=await readFile(join(dir,'SKILL.md'),'utf8');
   if(market||project?.agentId){
     const config=market?null:{domainId:domain,appId:project.appId,agentId:project.agentId};
     await build({plugins:[mapProtocol],stdin:{contents:'import {main} from "./tile-run.mjs";main(process.env,'+JSON.stringify(config)+')',resolveDir:dir},
       bundle:true,platform:'node',target:'node20',format:'cjs',minify:true,define:workspace,outfile:join(dist,'tiles.cjs')});
     guide=composeGuide(guide,await readFile(join(dir,'tile-guide.md'),'utf8'));
   }
   await writeFile(join(dist,'SKILL.md'),guide);
 })(),
 previewAssets('geo-preview').then(bytes=>writeFile(join(dist,'official-assets.gz.b64'),bytes)),
 previewCatalog(),copyFile(join(renderer,'multi-map.json'),join(dist,'multi-map.json'))
]);
await copyFile(join(dir,'render.py'),join(dist,'render.py'));
if(market)await writeFile(join(dist,'ontoplato.json'),JSON.stringify({callbacks:['page-control']})+'\n');
zip('chora-spatial');
if(folder){
 const target=join(work,'chora-profile');
 await mkdir(target);
 await Promise.all(['profile.json','SKILL.md',...hasShowcase?['showcase.json']:[]].map(f=>copyFile(join(folder,f),join(target,f))));
 zip('chora-profile');
}
console.log(work);
