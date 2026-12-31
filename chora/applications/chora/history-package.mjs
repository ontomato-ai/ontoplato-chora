import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {consolidateStaticImports} from './static-imports.mjs';

const name='chora-history',exportName='ChoraHistory';
const id=name+':'+exportName;
export const historyPackage={name,componentId:'domain-package:'+id};
// No grid rendering in the history reader. Allow esbuild to omit the H3
// runtime when all of its callers have been removed by tree shaking.
export const historyGrid={name:'history-grid',setup(builder){
 builder.onResolve({filter:/^h3-js$/},async args=>{
   if(args.pluginData?.resolved)return;
   const resolved=await builder.resolve(args.path,{kind:args.kind,resolveDir:args.resolveDir,pluginData:{resolved:true}});
   return {path:resolved.path,errors:resolved.errors,warnings:resolved.warnings,sideEffects:false};
 });
}};
export async function bundleHistory(folder){
 const dest=await mkdtemp(join(folder,'history-'));
 const entry='dist/history.mjs';
 const manifest={name,version:'1.0.14',author:'Chora',type:'module',
   ontomato:{components:'components.json',entries:{[name]:entry}}};
 const member={module:name,componentId:id,exportName,role:'presentation',meaning:'Chora 分析记录与会话归属核验',
   config:[],ports:{props:[],events:[],slots:[]},inputs:{},outputs:{},data:{}};
 const atlas=JSON.parse(await readFile(new URL('./overview.json',import.meta.url),'utf8'));
 const result=await build({entryPoints:[fileURLToPath(new URL('./history-entry.mjs',import.meta.url))],
   plugins:[historyGrid],define:{CHORA_DOMAIN_VIEWER:'true',CHORA_READER_ATLAS:JSON.stringify(atlas)},bundle:true,write:false,format:'esm',charset:'utf8',minify:true,external:['vue','@ontomato/sdk/panel'],legalComments:'eof'});
 await mkdir(join(dest,'dist'));
 await Promise.all([writeFile(join(dest,'package.json'),JSON.stringify(manifest)),
   writeFile(join(dest,'components.json'),JSON.stringify([member])),
   writeFile(join(dest,entry),consolidateStaticImports(result.outputFiles[0].text))]);
 const zip=join(dest,name+'.zip');
 execFileSync('zip',['-qr',zip,'package.json','components.json','dist'],{cwd:dest});
 return zip;
}
