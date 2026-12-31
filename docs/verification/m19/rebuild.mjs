import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const [kit,old,reference]=process.argv.slice(2);
const cwd=fileURLToPath(new URL('../../../chora/',import.meta.url));
const read=dir=>JSON.parse(readFileSync(join(dir,'catalog.json')));
const tmp=mkdtempSync(join(tmpdir(),'chora-compare-'));
function build(name,base){
 const out=join(tmp,name);
 execFileSync(process.execPath,['--import',join(process.env.OP,'packages/contracts/node_modules/tsx/dist/loader.mjs'),
   'plugin/package.mjs',kit,out,'ontomato-ai',...base?[base]:[]],{cwd,timeout:120000});
 return read(out);
}
try{
 const fresh=build('fresh');
 const chain=build('chain',old);
 assert.equal(fresh.length,1);
 assert.equal(fresh[0].previous,null);
 assert.deepEqual(chain,read(reference),'历史版本或新归档不一致');
 assert.deepEqual(fresh[0].products,chain.at(-1).products,'五个产品必须一致');
 assert.deepEqual(build('repeat',join(tmp,'fresh')),fresh);
 console.log('fresh, repeat and upgrade match');
}finally{rmSync(tmp,{recursive:true,force:true})}
