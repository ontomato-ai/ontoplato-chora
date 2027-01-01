import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {build} from 'esbuild';
import {unzipSync} from 'fflate';
import {hash,slot,zip} from './instance.mjs';
import {auditArchive} from './archive.mjs';
import {ensure} from './plan.mjs';

const out=resolve('../dist/install');
mkdirSync(out,{recursive:true});
const temp=mkdtempSync(join(out,'export-'));
const run=args=>execFileSync(process.execPath,args,{timeout:180000,encoding:'utf8'}).trim();
const read=path=>readFileSync(join(temp,path));
try{
 const [accepted,digest,...extra]=process.argv.slice(2);
 ensure(!extra.length&&(!accepted||/^[a-f0-9]{64}$/.test(digest)),'复打包需要验收构建目录和原组合包 SHA-256');
 const kit=accepted?resolve(accepted):run(['applications/chora/market.mjs',slot]);
 const loader=process.env.CHORA_TSX||join(process.env.OP,'packages/contracts/node_modules/tsx/dist/loader.mjs');
 run(['--import',loader,'plugin/package.mjs',kit,temp,'ontomato-ai']);
 const [row]=JSON.parse(read('catalog.json'));
 ensure(row.domainId===slot&&(!accepted||row.sha256===digest),'目标域占位或验收组合包摘要不符');
 auditArchive(row,read(row.file));
 await build({entryPoints:['plugin/deploy.mjs'],bundle:true,platform:'node',format:'esm',outfile:join(temp,'install.mjs'),minify:true,legalComments:'eof'});
 await build({entryPoints:['plugin/role-worker.mjs'],bundle:true,platform:'node',format:'esm',outfile:join(temp,'worker.mjs'),minify:true,legalComments:'eof'});
 const files={'scene-service/worker.mjs':read('worker.mjs'),'LICENSE':readFileSync('../LICENSE'),'README.md':readFileSync('scene-service/README.md')};
 for(const file of ['install.mjs','catalog.json',row.file])files[file]=read(file);
 for(const file of ['Dockerfile','server.mjs','compose.yaml','roles.yaml','Dockerfile.roles'])files['scene-service/'+file]=readFileSync('scene-service/'+file);
 files.SHA256SUMS=Buffer.from(Object.entries(files).map(([k,b])=>hash(b)+'  '+k+'\n').join(''));
 const bytes=zip(files),check=unzipSync(bytes);
 ensure(Object.keys(files).every(k=>hash(check[k])===hash(files[k])),'安装包回读失败');
 const name='chora-'+row.version+'-install.zip';
 writeFileSync(join(out,name),bytes);
 writeFileSync(join(out,name+'.sha256'),hash(bytes)+'  '+name+'\n');
 console.log(name,hash(bytes));
}finally{rmSync(temp,{recursive:true,force:true})}
