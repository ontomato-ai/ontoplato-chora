import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {componentPackageManifestSchema,componentPackageComponentsSchema} from '../../OntoPlato/ontomato/packages/contracts/src/component-packages.ts';
import {registerProductProjectionRequestSchema,registerProductPanelRequestSchema} from '../../OntoPlato/ontomato/packages/contracts/src/product-panels.ts';
import {readModuleFacts,componentOfficialSpecifiers} from '../../OntoPlato/ontomato/packages/contracts/src/panel-module.ts';
import {registration,standardComponents,mapComponents} from './registration.mjs';
import {groupedBuild,checkComponentGroups} from '../src/component-purpose.mjs';
import {createPanelHumanOperationIntentRequestSchema} from '../../OntoPlato/ontomato/packages/contracts/src/panel-agent.ts';
import {applicationCatalogueCreateSchema} from '../../OntoPlato/ontomato/packages/contracts/src/application-catalogue.ts';
import {projection,panel,creationIntent,locationFor,applicationFiles} from './protocol.mjs';

const root=resolve(process.argv[2]);
const pkg=join(root,'chora-editor');
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const [manifest,defs,materials]=await Promise.all([json(join(pkg,'package.json')),json(join(pkg,'components.json')),json(join(root,'registration.json'))]);
componentPackageManifestSchema.parse(manifest);
const grouped=groupedBuild(process.argv.slice(3));
checkComponentGroups(defs,grouped);
assert.deepEqual(defs,grouped?mapComponents:standardComponents);
if(process.argv.includes('--map-group')){
 const directory=process.argv[process.argv.indexOf('--map-group')+1];
 assert(directory,'--map-group 需要已核实的组件目录');
 const prior=await json(join(resolve(directory),'components.json'));
 assert.deepEqual(defs,prior,'必须与已核实的站点声明逐项一致');
}
if(grouped)for(const entry of defs)assert.equal(entry.group,'地图');
componentPackageComponentsSchema.parse(grouped?defs.map(({group,...rest})=>rest):defs);
assert.deepEqual(materials,registration);
const checkPair=(p,m)=>{
 registerProductProjectionRequestSchema.parse({...p,revision:0});
 registerProductPanelRequestSchema.parse({...m,revision:0});
};
checkPair(materials.projection,materials.panel);
for(const target of ['chora-editor','chora-map-'+'a'.repeat(32)]){
 const ids=locationFor('app-123',target);
 const files=applicationFiles(ids,materials.panel,materials.projection);
 applicationCatalogueCreateSchema.parse(JSON.parse(files[0].content));
 assert.equal(files.length,5);
 createPanelHumanOperationIntentRequestSchema.parse(creationIntent('地图'));
}
checkPair(projection({title:'地图',sources:[{id:'points',type:'sample'}]},0),panel('地图','example-map'));
const visited=new Set();
async function visit(path){
 if(visited.has(path))return;
 visited.add(path);
 const source=await readFile(path,'utf8');
 const facts=await readModuleFacts(source,path);
 for(const {specifier,start,end} of facts.imports){
   if(specifier===null){
     if(/^\s*\.url\s*\)/.test(source.slice(end))){
       const asset=source.slice(0,start).match(/new\s+URL\s*\(\s*["']([^"']+)["']\s*,\s*$/)?.[1];
       if(asset?.startsWith('.'))assert((await stat(resolve(dirname(path),asset))).isFile());
     }
   }else if(specifier?.startsWith('.'))await visit(resolve(dirname(path),specifier));
   else assert(componentOfficialSpecifiers.includes(specifier),String(specifier));
 }
 if(path.endsWith('editor.mjs')){
   assert(!/\/api\/app-builder\/spatial\/|127\.0\.0\.1:|pump_demo|analysis-object-preview\.js/.test(source),'Unexpected platform extension or deployment reference');
   for(const d of defs)assert(facts.exports.some(f=>f.name===d.exportName),d.exportName);
 }
}
await visit(join(pkg,manifest.ontomato.entries[manifest.name]));
for(const name of ['chora-editor','chora-spatial'])execFileSync('unzip',['-tq',join(root,name+'.zip')]);
console.log({components:defs.length,modules:visited.size,registration:true,zip:true});
const manifestFiles=await json(join(root,'manifest.json'));
const archiveNames=execFileSync('unzip',['-Z1',join(root,'Chora-Editor-Kit.zip')],{encoding:'utf8'}).trim().split('\n');
assert.deepEqual(archiveNames.sort(),['manifest.json',...Object.keys(manifestFiles.files)].sort());
assert.deepEqual(archiveNames.filter(f=>f.endsWith('.zip')),['chora-editor.zip','chora-spatial.zip']);
assert.equal(await readFile(join(root,'prompt-v16.md'),'utf8'),await readFile(new URL('../geo-agent/prompt-v16.md',import.meta.url),'utf8'));
const extract=(zip,file)=>execFileSync('unzip',['-p',join(root,zip),file],{maxBuffer:10*1024*1024});
for(const [file,hash] of Object.entries(manifestFiles.files)){
 const bytes=extract('Chora-Editor-Kit.zip',file);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),hash,file);
 assert(bytes.equals(await readFile(join(root,file))));
}
for(const file of ['package.json','components.json','dist/editor.mjs','dist/chora-react.mjs','dist/site/libre.css'])
 assert(extract('chora-editor.zip',file).equals(await readFile(join(pkg,file))));
for(const [file,hash] of Object.entries(await json(join(root,'skill-hashes.json')))){
 const bytes=extract('chora-spatial.zip','chora-spatial/'+file);
 if(file==='SKILL.md'){
   assert.match(bytes.toString(),/^name: chora-spatial$/m);
   assert.match(bytes.toString(),/observe_display/);
   assert.match(bytes.toString(),/present\.target/);
 }
 assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
}
console.log('kit, installer, editor and skill digests verified');
