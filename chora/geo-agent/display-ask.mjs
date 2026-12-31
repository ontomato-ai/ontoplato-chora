import {request} from 'node:http';
import {writeFile} from 'node:fs/promises';

const [socketPath,text,output]=process.argv.slice(2);
async function ask(){
 if(!socketPath||!text||!output?.endsWith('.html'))throw Error('请提供私有套接字路径、独立首问和新的 .html 文件名。');
 const response=await new Promise((resolve,reject)=>{
   const req=request({socketPath,method:'POST',path:'/first-turn',signal:AbortSignal.timeout(20000)},resolve);
   req.on('error',reject);
   req.end(JSON.stringify({text}));
 });
 const parts=[];
 for await(const part of response)parts.push(part);
 if(response.statusCode!==200)throw Error('服务未完成请求，状态码 '+response.statusCode);
 if(!response.headers['content-type']?.startsWith('text/html')){
   console.log('未命中已核验的展示首问，请在地理问答中继续。');
   return;
 }
 await writeFile(output,Buffer.concat(parts),{mode:0o600,flag:'wx'});
 console.log('已生成交互地图',output);
}
ask().catch(e=>{
 console.error(e.code==='EEXIST'?'目标文件已存在，请更换文件名。':e.code?'请检查本机服务与输出路径。':e.message);
 process.exitCode=1;
});
