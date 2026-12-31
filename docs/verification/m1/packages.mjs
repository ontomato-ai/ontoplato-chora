import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const base=resolve(process.argv[2],'packages/workbench-server/src/services/component-packages/release.ts');
const {inspectComponentPackage}=await import(pathToFileURL(base));
const releases=[];
for(const name of ['chora-history','chora-workspace','chora-editor']){
 try{
  const {release}=await inspectComponentPackage({archive:await readFile('dist/m1/'+name+'.zip')});
  releases.push({name:release.name,version:release.version,digest:release.digest});
 }catch(error){
  process.exitCode=1;
  console.error(name,error.message.slice(0,230));
 }
}
console.log(JSON.stringify(releases,null,2));
