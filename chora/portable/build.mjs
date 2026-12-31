import {fleetPlugin} from '../fleet-build.mjs';
import {editorVersion} from './editor-version.mjs';
import {maplibreBundle} from '../maplibre-build.mjs';
import {build} from 'esbuild';
import {mkdir,mkdtemp,writeFile,copyFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {torqueAnimator} from '../torque-build.mjs';
import {mapProtocol} from '../workbench/preview-assets.mjs';
import {packageName,standardComponents,mapComponents,registration,skillName} from './registration.mjs';
import {groupedBuild,checkComponentGroups} from '../src/component-purpose.mjs';
import {cp,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const grouped=groupedBuild(process.argv.slice(2));
const components=grouped?mapComponents:standardComponents;
checkComponentGroups(components,grouped);
const root=fileURLToPath(new URL('../',import.meta.url));
const base=join(root,'../dist/chora-portable');
await mkdir(base,{recursive:true});
const out=await mkdtemp(join(base,'build-'));
const pkg=join(out,packageName),dist=join(pkg,'dist'),site=join(dist,'site');
await mkdir(site,{recursive:true});
const entry=join(root,'portable/entry.mjs');
const manifest={name:packageName,version:editorVersion,author:'Chora',type:'module',
 ontomato:{components:'components.json',entries:{[packageName]:'dist/editor.mjs'}}};
const write=(f,d)=>writeFile(f,JSON.stringify(d,null,2)+'\n');
const sdk={name:'native-panel',setup(b){
 b.onResolve({filter:/^@ontomato\/sdk\/panel$/},a=>a.importer===entry?{path:a.path,external:true}:{path:join(root,'workbench/src/ports.mjs')});
 b.onResolve({filter:/chora-react\.mjs$/},()=>({path:'./chora-react.mjs',external:true}));
}};
const skill=execFileSync(process.execPath,['geo-agent/build.mjs'],{cwd:root,encoding:'utf8'}).trim();
const [result]=await Promise.all([
 build({absWorkingDir:root,entryPoints:[entry],outfile:join(dist,'editor.mjs'),bundle:true,metafile:true,
   minify:true,format:'esm',external:['vue'],define:{global:'globalThis',CHORA_PORTABLE_PREVIEW:'true',CHORA_INDEPENDENT:'true'},loader:{'.css':'text'},
   plugins:[fleetPlugin,maplibreBundle(),mapProtocol,torqueAnimator,sdk],legalComments:'eof',
   // The SDK imports a nested data URL. Give browser stack frames a bounded source name.
   footer:{js:'//# sourceURL=chora-editor.mjs'}}),
 write(join(pkg,'package.json'),manifest),write(join(pkg,'components.json'),components),
 write(join(out,'registration.json'),registration),
 copyFile(join(root,'portable/README.md'),join(out,'README.md')),
 copyFile(join(skill,skillName+'.zip'),join(out,skillName+'.zip')),
 copyFile(join(root,'geo-agent/prompt-v16.md'),join(out,'prompt-v16.md')),
 ...['chora-react.mjs','CARTO-react-core-LICENSE.md','CARTO-react-ui-LICENSE.md','Torque-LICENSE.txt','Deck-CARTO-LICENSE.txt','Agentic-LICENSE.txt']
   .map(file=>copyFile(join(root,'package/dist',file),join(dist,file))),
 copyFile(join(root,'node_modules/maplibre-gl/dist/maplibre-gl.css'),join(site,'libre.css')),
 copyFile(join(root,'vendor/cartocolor/ATTRIBUTION.txt'),join(site,'CARTOColors-ATTRIBUTION.txt'))
]);
if(Object.keys(result.metafile.inputs).some(f=>/campus|device-tools|pump-zones|\/examples\//.test(f)))throw Error('含业务样例，停止打包');
await write(join(out,'inputs.json'),{skill,files:Object.keys(result.metafile.inputs)});
execFileSync('zip',['-qr',join(out,packageName+'.zip'),'package.json','components.json','dist'],{cwd:pkg});
await cp(join(skill,skillName),join(out,skillName),{recursive:true});
const hashes=async(dir,names)=>Object.fromEntries(await Promise.all(names.map(async name=>
  [name,await readFile(join(dir,name)).then(b=>createHash('sha256').update(b).digest('hex'))])));
await build({entryPoints:[join(root,'portable/install.mjs')],outfile:join(out,'install.mjs'),
  define:{CHORA_MAP_GROUP:String(grouped)},
  bundle:true,platform:'node',format:'esm',target:'node20',plugins:[mapProtocol],legalComments:'eof'});
await write(join(out,'skill-hashes.json'),await hashes(join(out,skillName),(await readdir(join(out,skillName))).sort()));
const files=[packageName+'.zip',skillName+'.zip','registration.json','install.mjs','prompt-v16.md','skill-hashes.json','README.md'];
await write(join(out,'manifest.json'),{version:manifest.version,files:await hashes(out,files)});
execFileSync('zip',['-q','Chora-Editor-Kit.zip','manifest.json',...files],{cwd:out});
console.log(out);
