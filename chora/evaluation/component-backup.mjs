import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile,readdir,realpath} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {isDeepStrictEqual} from 'node:util';

const digest=data=>createHash('sha256').update(data).digest('hex');

// Match the platform's release.ts manifest, independent of ZIP timestamps.
async function manifest(root,relative='',files=[]){
  for(const entry of await readdir(join(root,relative),{withFileTypes:true})){
    const key=relative+entry.name;
    if(!/^[a-zA-Z0-9._/-]+$/.test(key)||key.startsWith('-'))throw Error('Unsafe asset path');
    if(entry.isDirectory())await manifest(root,key+'/',files);
    else if(entry.isFile())files.push([key,digest(await readFile(join(root,key)))]);
    else throw Error('Unexpected asset type');
  }
  return files.sort(([a],[b])=>a<b?-1:a>b?1:0);
}

export function assertUnchanged(item,active,archiveHash){
  if((active?.digest??null)!==item.installedDigest||(active?.version??null)!==item.installedVersion||
     (active&&active.name!==item.name)||item.zipSha256!==archiveHash)throw Error('Package changed during inspection');
}

export async function backupInstalled({root,dir,name,installed,inspect}){
  if(!['chora','local-analysis-page'].includes(name)||installed?.name!==name||
     !/^[0-9a-f]{64}$/.test(installed.digest))throw Error('Missing installed release');
  const source=resolve(root,name,installed.digest);
  if(await realpath(source)!==source)throw Error('Unexpected installation path');
  const files=await manifest(source);
  if(digest(JSON.stringify(files))!==installed.digest)throw Error('Installed files differ from release');
  const filename=name+'.zip';
  execFileSync('zip',['-X','-y','-q',resolve(dir,filename),'-@'],{
    cwd:source,input:files.map(([key])=>key+'\n').join(''),timeout:60000,stdio:['pipe','ignore','ignore']
  });
  const bytes=await readFile(join(dir,filename));
  const restored=await inspect(bytes);
  if(!isDeepStrictEqual(installed,restored))throw Error('Rollback archive does not reproduce installed release');
  return {filename,files:files.length,zipSha256:digest(bytes)};
}
