import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate';
import {gunzipSync} from 'node:zlib';
import {ensure,same} from './plan.mjs';

const root=resolve(import.meta.dirname,'../..');
const hash=data=>createHash('sha256').update(data).digest('hex');
const zip=files=>zipSync(files,{level:6,mtime:new Date(2020,0,1)});
const standard=['package.json','components.json'];
const assets=['chora-react.mjs','editor.mjs','Agentic-LICENSE.txt','CARTO-react-ui-LICENSE.md',
 'site/libre.css','site/CARTOColors-ATTRIBUTION.txt','Deck-CARTO-LICENSE.txt','CARTO-react-core-LICENSE.md','Torque-LICENSE.txt'];
const skill=['SKILL.md','catalog.json','geo.cjs','multi-map.json','official-assets.gz.b64','render.py'];

export function checkPublic(body){
 const internal=/\/Users\/|\/home\/[^/]+\/|audit-source|-----BEGIN [A-Z ]*PRIVATE KEY-----|[.]uino[.](cn|com)|["']\d{15}["']|[?&](sessionId|agentId)=([a-f0-9-]{36})/i;
 ensure(body?.length&&!internal.test(strFromU8(body)),'通用包存在异常内容');
}

export function portable(name,version,bytes){
 const expected=name==='spatial'?skill.map(k=>'chora-spatial/'+k):
   [...standard,...(name==='history'?['history.mjs']:assets).map(k=>'dist/'+k)];
 const entries=[];
 const files=unzipSync(bytes,{filter:entry=>{entries.push(entry.name);return true}});
 ensure(new Set(entries).size===entries.length&&same(entries.filter(k=>!k.endsWith('/')).sort(),expected.sort()),'通用包文件清单不符');
 const result={};
 for(const key of expected){
   const body=files[key];
   checkPublic(body);
   if(key.endsWith('.gz.b64'))checkPublic(gunzipSync(Buffer.from(strFromU8(body),'base64')));
   result[key]=body;
 }
 if(name!=='spatial'){
   const pkg=JSON.parse(strFromU8(files['package.json']));
   ensure(pkg.name==='chora-'+name&&pkg.version===version,'组件版本漂移');
 }
 return zip(result);
}

export function distribution(){
 ensure(!process.env.CHORA_MAP_PROJECT,'请清除站点登记');
 const read=file=>readFileSync(join(root,file));
 const json=file=>JSON.parse(read(file));
 const {id,publisher,platformRange,releases}=json('chora/plugin/versions.json');
 const latest=releases.at(-1);
 ensure(latest.version===json('chora/package.json').version,'候选版本不一致');
 const hashes=json('dist/m1/sha256.json');
 const files={LICENSE:read('LICENSE')};
 files['noble-hashes-LICENSE.txt']=read('chora/node_modules/@noble/hashes/LICENSE');
 for(const doc of ['README.md','README.zh-CN.md','CHANGELOG.md','CHANGELOG.zh-CN.md']){
   files[doc]=read('docs/release/'+doc);
   checkPublic(files[doc]);
   ensure(strFromU8(files[doc]).includes(latest.version+'-rc.1'),'文档版本不符');
 }
 files['release.json']=strToU8(JSON.stringify({id,publisher,platformRange,...latest,
   channel:'candidate',format:'offline-components',marketInstallable:false},null,2)+'\n');
 for(const name of ['history','workspace','editor','spatial']){
   const key='chora-'+name+'.zip';
   const bytes=read('dist/m1/'+key);
   ensure(hash(bytes)===hashes[key],'构建产物摘要变化');
   files[key]=portable(name,latest[name],bytes);
 }
 files.SHA256SUMS=strToU8(Object.entries(files).map(([key,b])=>hash(b)+'  '+key+'\n').join(''));
 const archive=zip(files);
 const check=unzipSync(archive);
 ensure(Object.keys(check).length===Object.keys(files).length&&Object.keys(files).every(k=>hash(files[k])===hash(check[k])),'候选包回读失败');
 const dir=join(root,'dist/m114/offline');
 const file='chora-'+latest.version+'-offline-rc.1.zip';
 mkdirSync(dir,{recursive:true});
 writeFileSync(join(dir,file),archive);
 writeFileSync(join(dir,file+'.sha256'),hash(archive)+'  '+file+'\n');
 console.log(file,hash(archive));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)distribution();
