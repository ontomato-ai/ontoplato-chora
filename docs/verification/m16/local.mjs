import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync,mkdirSync,rmdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {lab} from '../m15/local.mjs';

const [action,side,...args]=process.argv.slice(2);
if(!['install','probe','verify','upgrade','rollback','joint'].includes(action)||!['east','west','trial','fresh'].includes(side)){
 throw Error('仅支持本机隔离域。用法见 docs/verification/m16/README.md');
}
const root=resolve(process.env.OP||readFileSync(join(lab,'host.path'),'utf8').trim());
const revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',timeout:10000}).trim();
if(revision!=='e4a707320d3a393a2a44bbc13feb3441532edbf7')throw Error('请使用已验收的独立平台检出');
const lock=join(lab,side+'.market-lock');
mkdirSync(lock);
try{
 const cwd=resolve(import.meta.dirname,'../../../chora');
 if(action==='install'&&!existsSync(join(lab,side+'.kit'))){
   execFileSync('npm',['run','package'],{cwd,stdio:'inherit',timeout:240000});
 }
 execFileSync(process.execPath,['--import',join(root,'packages/contracts/node_modules/tsx/dist/loader.mjs'),
   join(import.meta.dirname,'command.mjs'),action,side,...args],{
    stdio:'inherit',env:{...process.env,OP:root},timeout:900000});
}finally{rmdirSync(lock)}
