import {readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {describe} from '../src/multi/features.mjs';

const iterations=31;
const types=['Point','H3','Quadbin'];

async function main([file]){
  if(!file)throw Error('用法：node chora/evaluation/bench-chora-grid.mjs <包含 grid 数组的 JSON>');
  const {grid}=JSON.parse(await readFile(file,'utf8'));
  if(!Array.isArray(grid)||!grid.length||grid.some(row=>!row||row.id==null||
    ![row.x,row.y,row.出发].every(Number.isFinite))){
    throw Error('grid 必须包含带 id、x、y 和出发数值的记录。');
  }
  const plan={sources:[{id:'g',key:'id',x:'x',y:'y'}]};
  const sizes=new Set([Math.min(100,grid.length),Math.min(250,grid.length),grid.length]);
  console.log('rows type features median_ms');
  for(const size of sizes){
    const visible={l:{rows:grid.slice(0,size)}};
    for(const type of types){
      const layer={source:'g',id:'l',type,measure:'出发',operation:'sum',resolution:type==='H3'?9:16};
      const run=()=>describe(plan,layer,visible,{},13).data;
      const count=run().length;
      const timings=Array.from({length:iterations},()=>{
        const start=performance.now();
        run();
        return performance.now()-start;
      }).sort((a,b)=>a-b);
      console.log(size,type,count,timings[Math.floor(timings.length/2)].toFixed(3));
    }
  }
}

main(process.argv.slice(2)).catch(error=>{
  console.error(error.message);
  process.exitCode=1;
});
