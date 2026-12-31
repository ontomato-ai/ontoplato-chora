// Local compatibility fixtures only. Never publish these coordinates.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,copyFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {readMarketPackage,createMarketPackage,dependency,meta,inventory,install} from '../m15/install.mjs';
import {exportApplication} from '../m14/export.mjs';
import {domain,lab} from '../m15/local.mjs';

export const hash=value=>createHash('sha256').update(value).digest('hex');
export const read=(kit,file)=>readFileSync(join(kit,file),'utf8');
export async function context(side){
 const {api,domainId}=await domain(side);
 const kit=read(lab,side+'.kit');
 const record=JSON.parse(read(kit,'installed.json'));
 assert.equal(record.domainId,domainId);
 return {...record,side,api,kit};
}
export async function application({kit,api},next){
 const records=(await inventory(api)).filter(r=>r.id.startsWith('local15:')&&!r.id.endsWith(':chora'));
 const folder=mkdtempSync(join(lab,'app-'));
 try{
   const binding=JSON.parse(read(kit,'binding.json'));
   const source=read(kit,'application.source.json');
   assert.equal(hash(source),binding.source);
   const files=JSON.parse(source);
   const file=files.find(f=>f.path==='application.json');
   const app=JSON.parse(file.content);
   app.declaration.descriptions['zh-CN']+=' · 升级验证';
   file.content=JSON.stringify(app);
   const data=JSON.stringify(files);
   for(const name of Object.keys(binding.archives)){
     assert(/^chora-[a-z]+\.zip$/.test(name));
     copyFileSync(join(kit,name),join(folder,name));
   }
   writeFileSync(join(folder,'application.source.json'),data);
   writeFileSync(join(folder,'binding.json'),JSON.stringify({...binding,source:hash(data)}));
   return await exportApplication(process.env.OP,next?folder:kit,records,{...meta,id:'local15:application:chora',title:'地理 Chora',version:next?'0.0.2':'0.0.1'});
 }finally{rmSync(folder,{recursive:true,force:true})}
}
export function candidate(kit,name){
 const {manifest,files}=readMarketPackage(dependency(kit,name));
 const skill=manifest.kind==='skill';
 const version=skill?'0.0.3':manifest.version.replace(/-m1\.\d+$/,'-m1.2');
 if(skill)files.set('SKILL.md',Buffer.concat([files.get('SKILL.md'),Buffer.from('\n<!-- M1.6 local -->\n')]));
 else files.set('package.json',Buffer.from(JSON.stringify({...JSON.parse(files.get('package.json')),version})));
 return createMarketPackage(files,{...manifest,version},'private',skill?name+'/':'');
}
export async function probe(ctx){
 const records=await inventory(ctx.api);
 const refused=[];
 for(const name of ['chora-history','chora-workspace','chora-editor','chora-spatial','chora']){
  const bytes=name==='chora'?await application(ctx,true):candidate(ctx.kit,name);
  const from=records.find(r=>r.id===readMarketPackage(bytes).manifest.id);
  try{
    await install(ctx.api,bytes,ctx.domainId,undefined,{preview:true,from});
    console.log(name,'preflight OK');
  }catch(e){
    console.log(name,e.message);
    if(e.status!==403)throw e;
    refused.push(name);
  }
 }
 if(refused.length)throw Error('平台预检拒绝 '+refused.join('、'));
}
