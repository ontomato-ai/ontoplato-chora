import {compactAssets} from './compact-assets.mjs';
import {fleetPlugin} from '../../fleet-build.mjs';
import {maplibreBundle} from '../../maplibre-build.mjs';
import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,writeFile,copyFile,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {torqueAnimator} from '../../torque-build.mjs';
import {mapProtocol} from '../../workbench/preview-assets.mjs';
import {mapComponents} from '../../portable/registration.mjs';
import {consolidateStaticImports} from './static-imports.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
export const name='chora-workspace';
export const componentId='domain-package:'+name+':ChoraMapEditor';
export const selectionPort={kind:'scalar',type:'string'};
const editor=mapComponents.find(c=>c.exportName==='ChoraMapEditor');
const member={...editor,module:name,componentId:name+':ChoraMapEditor',
  meaning:'Chora 工作区地图编辑器，按图层提供临时圈选统计。',
  config:[{name:'historyArchive',type:'string',required:false,description:'仅供所有者查阅的离线历史模拟地图'},
    {name:'styleCatalogue',type:'string',required:false,description:'当前应用的设计模板'},
    {name:'baseCatalogue',type:'string',required:false,description:'当前应用底图资源'},
    {name:'demoOrders',type:'string',required:false,description:'仅供当前私有应用的模拟工单'},
    {name:'hideComparisonShare',type:'boolean',required:false,description:'仅独立对比页面隐藏顶部分享栏'},
    {name:'conversationPreview',type:'boolean',required:false,description:'在会话浮窗中只读查看原轮次快照'}],
  inputs:{...editor.inputs,analysisFocus:selectionPort},outputs:{...editor.outputs,selectionSummary:selectionPort}};
const manifest={name,version:'1.46.266',author:'Chora',type:'module',
  ontomato:{components:'components.json',entries:{[name]:'dist/editor.mjs'}}};
const sdk={name:'workspace-sdk',setup(b){
  b.onResolve({filter:/^@ontomato\/sdk\/panel$/},a=>[join(root,'portable/entry.mjs'),join(root,'applications/chora/component.mjs')].includes(a.importer)?
    {path:a.path,external:true}:{path:join(root,'workbench/src/ports.mjs')});
  // Bundle the widget runtime once so the host need not embed another module URL.
}};
export async function bundle(folder,scenePin='CHORA_SERVICE_BINDING_V1'){
  const dest=await mkdtemp(join(folder,'workspace-'));
  const dist=join(dest,'dist'),site=join(dist,'site');
  await mkdir(site,{recursive:true});
  const options={absWorkingDir:root,entryPoints:['applications/chora/component.mjs'],outfile:join(dist,'editor.mjs'),
    bundle:true,minify:true,charset:'utf8',format:'esm',external:['vue'],loader:{'.css':'text'},
    define:{CHORA_SCENE_PIN:JSON.stringify(scenePin),CHORA_DOMAIN_VIEWER:'true',global:'globalThis',CHORA_OVERVIEW:await readFile(join(root,'applications/chora/overview.json'),'utf8'),CHORA_PORTABLE_PREVIEW:'true',CHORA_INDEPENDENT:'true'},
    plugins:[compactAssets,fleetPlugin,maplibreBundle({defer:true}),mapProtocol,torqueAnimator,sdk],legalComments:'eof'};
  const assets=['chora-react.mjs','CARTO-react-core-LICENSE.md','CARTO-react-ui-LICENSE.md','Torque-LICENSE.txt','Deck-CARTO-LICENSE.txt','Agentic-LICENSE.txt'];
  const editorBundle=build({...options,write:false}).then(({outputFiles})=>{
    if(outputFiles.length!==1||outputFiles[0].path!==options.outfile)throw Error('编辑器组件构建产物不匹配。');
    // The host embeds dependencies in a data URL. Keep it out of every stack frame.
    const code=consolidateStaticImports(outputFiles[0].text);
    return writeFile(options.outfile,code+`\n//# sourceURL=chora-workspace/${manifest.version}/editor.mjs\n`);
  });
  await Promise.all([editorBundle,writeFile(join(dest,'package.json'),JSON.stringify(manifest)),
    writeFile(join(dest,'components.json'),JSON.stringify([member])),
    ...assets.map(f=>copyFile(join(root,'package/dist',f),join(dist,f))),
    copyFile(join(root,'node_modules/maplibre-gl/dist/maplibre-gl.css'),join(site,'libre.css')),
    copyFile(join(root,'vendor/cartocolor/ATTRIBUTION.txt'),join(site,'CARTOColors-ATTRIBUTION.txt'))]);
  const zip=join(dest,name+'.zip');
  execFileSync('zip',['-qr',zip,'package.json','components.json','dist'],{cwd:dest});
  return zip;
}
