import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {consolidateStaticImports} from './static-imports.mjs';

const name='chora-history',exportName='ChoraHistory';
const id=name+':'+exportName;
export const historyPackage={name,componentId:'domain-package:'+id};
export async function bundleHistory(folder){
 const dest=await mkdtemp(join(folder,'history-'));
 const entry='dist/history.mjs';
 const manifest={name,version:'1.0.11',author:'Chora',type:'module',
   ontomato:{components:'components.json',entries:{[name]:entry}}};
 const member={module:name,componentId:id,exportName,role:'presentation',meaning:'Chora 分析记录与会话归属核验',
   config:[],ports:{props:[],events:[],slots:[]},inputs:{},outputs:{},data:{}};
 const result=await build({entryPoints:[fileURLToPath(new URL('./history-entry.mjs',import.meta.url))],
   define:{CHORA_DOMAIN_VIEWER:'true'},bundle:true,write:false,format:'esm',charset:'utf8',minify:true,external:['vue','@ontomato/sdk/panel'],legalComments:'eof'});
 await mkdir(join(dest,'dist'));
 await Promise.all([writeFile(join(dest,'package.json'),JSON.stringify(manifest)),
   writeFile(join(dest,'components.json'),JSON.stringify([member])),
   writeFile(join(dest,entry),consolidateStaticImports(result.outputFiles[0].text))]);
 const zip=join(dest,name+'.zip');
 execFileSync('zip',['-qr',zip,'package.json','components.json','dist'],{cwd:dest});
 return zip;
}
