// 只新建本地目录，既不登录平台，也不直接操作任何数据库。
import {copyFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {compute} from './compute.mjs';
import {generateSQL} from './sql.mjs';
import {delta} from './model.mjs';

if(!process.argv[2]||process.argv.length!==3)throw Error('请指定一个不存在的输出目录');
const folder=resolve(process.argv[2]);
await mkdir(folder,{recursive:false});
const data=await compute(folder);
await Promise.all([
  generateSQL(folder,data),
  writeFile(join(folder,'ontomap.delta.json'),JSON.stringify(delta,null,2)+'\n'),
  ...['check.mjs','README.md','decision.md','model.mjs','flow.sql','flow-all.sql','check-flow.mjs']
    .map(k=>copyFile(new URL(k,import.meta.url),join(folder,k)))
]);
console.log('已生成商业网点演示数据和数据库脚本。请运行输出目录中的 check.mjs 核对。');
