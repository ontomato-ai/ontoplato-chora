import {build} from 'esbuild';
import {gunzipSync,gzipSync} from 'node:zlib';
import Pbf from 'pbf';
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
// Keep the original MVT bytes of every layer the canvas actually draws.
export function readerAtlas({maxzoom,tiles}){
 const result={};
 for(const [key,encoded] of Object.entries(tiles)){
   const output=new Pbf();
   new Pbf(gunzipSync(Buffer.from(encoded,'base64'))).readFields((tag,_,input)=>{
     if(tag!==3)return;
     const layer=input.readBytes();
     let name;
     new Pbf(layer).readFields((field,_,body)=>{if(field===1)name=body.readString()},{});
     if(name==='land'||name==='lakes')output.writeBytesField(tag,layer);
   },{});
   result[key]=gzipSync(output.finish(),{level:9}).toString('base64');
 }
 return {maxzoom,tiles:result};
}
export async function bundleHistory(folder){
 const dest=await mkdtemp(join(folder,'history-'));
 const entry='dist/history.mjs';
 const manifest={name,version:'1.0.28',author:'Chora',type:'module',
   ontomato:{components:'components.json',entries:{[name]:entry}}};
 const member={module:name,componentId:id,exportName,role:'presentation',meaning:'Chora 分析记录与会话归属核验',
   config:[],ports:{props:[],events:[],slots:[]},inputs:{},outputs:{},data:{}};
 const atlas=JSON.parse(await readFile(new URL('./overview.json',import.meta.url),'utf8'));
 const result=await build({entryPoints:[fileURLToPath(new URL('./history-entry.mjs',import.meta.url))],
   plugins:[historyGrid],define:{CHORA_DOMAIN_VIEWER:'true',CHORA_READER_ATLAS:JSON.stringify(JSON.stringify(readerAtlas(atlas)))},bundle:true,write:false,format:'esm',charset:'utf8',minify:true,external:['vue','@ontomato/sdk/panel'],legalComments:'eof'});
 await mkdir(join(dest,'dist'));
 await Promise.all([writeFile(join(dest,'package.json'),JSON.stringify(manifest)),
   writeFile(join(dest,'components.json'),JSON.stringify([member])),
   writeFile(join(dest,entry),consolidateStaticImports(result.outputFiles[0].text))]);
 const zip=join(dest,name+'.zip');
 execFileSync('zip',['-qr',zip,'package.json','components.json','dist'],{cwd:dest});
 return zip;
}
