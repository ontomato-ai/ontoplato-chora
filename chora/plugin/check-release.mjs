import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {unzipSync,strFromU8} from 'fflate';
import {ensure,same} from './plan.mjs';
import {checkOfflineComponents,candidateChain} from './archive.mjs';
import {portable,checkPublic} from './distribution.mjs';

const {id,publisher,platformRange,releases}=JSON.parse(readFileSync(new URL('versions.json',import.meta.url)));
const flag=process.argv[2];
ensure(!flag||flag==='--candidate=1.2.3','未知候选参数');
const current=(flag?candidateChain(releases):releases).at(-1);
const name='chora-'+current.version+'-offline-rc.1.zip';
const read=file=>readFileSync(new URL('../../dist/m114/offline/'+file,import.meta.url));
const sum=(data,key)=>createHash('sha256').update(data).digest('hex')+'  '+key+'\n';
const bytes=read(name);
ensure(sum(bytes,name)===read(name+'.sha256').toString(),'ZIP 摘要错误');
const keys=[];
const files=unzipSync(bytes,{filter:f=>{keys.push(f.name);return true}});
const members=['LICENSE','noble-hashes-LICENSE.txt','README.md','README.zh-CN.md','CHANGELOG.md','CHANGELOG.zh-CN.md',
 'release.json','chora-history.zip','chora-workspace.zip','chora-editor.zip','chora-spatial.zip'];
ensure(same(keys,[...members,'SHA256SUMS']),'候选包清单不匹配');
ensure(strFromU8(files.SHA256SUMS)===members.map(k=>sum(files[k],k)).join(''),'文件摘要错误');
ensure(same(JSON.parse(strFromU8(files['release.json'])),{id,publisher,platformRange,...current,
 channel:'candidate',format:'offline-components',marketInstallable:false}),'发布元数据错误');
for(const key of members){
 if(key.endsWith('.zip')){
   const part=key.slice(6,-4);
   ensure(Buffer.from(portable(part,current[part],files[key])).equals(files[key]),'组件文件不一致');
 }else checkPublic(files[key]);
}
checkOfflineComponents(current.version,files);
console.log('Verified',members.length,'members and',sum(bytes,name));
