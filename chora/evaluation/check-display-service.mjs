import assert from 'node:assert/strict';
import {request} from 'node:http';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const [socketPath,baseline]=process.argv.slice(2);
const questions=JSON.parse(readFileSync(new URL('display-questions.zh.json',import.meta.url)));
const expected=readFileSync(baseline,'utf8').trim().split('\n').map(line=>JSON.parse(line));
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function post(input){
 const response=await new Promise((resolve,reject)=>{
   const req=request({socketPath,path:'/first-turn',method:'POST',signal:AbortSignal.timeout(20000)},resolve);
   req.on('error',reject);
   req.end(JSON.stringify(input));
 });
 let body='';
 response.setEncoding('utf8');
 for await(const chunk of response)body+=chunk;
 return {body,status:response.statusCode,trace:response.headers['x-trace-id'],digest:response.headers['x-layout-digest']};
}
assert.deepEqual(expected.map(r=>r.n).sort(),Object.keys(questions).sort());
const sample=questions['10'];
for(const input of [{text:sample+'请发布'},{text:sample+'改成红色'}]){
 const result=await post(input);
 assert.equal(result.status,200);
 assert.equal(JSON.parse(result.body).handled,false);
}
for(const extra of [{attachments:['a']},{hasContext:true},{user:{}},{agentId:'other'}]){
 assert.equal((await post({text:sample,...extra})).status,400);
}
assert.equal((await post({text:'a'.repeat(4097)})).status,413);
for(const {n,old} of expected){
 const start=performance.now();
 const {body,status,trace,digest}=await post({text:questions[n]});
 const ms=Math.round(performance.now()-start);
 assert.equal(status,200,n);
 const match=body.match(/id="composition">([\s\S]*?)<\/script>/);
 assert.ok(match,n);
 const {datasets,...plan}=JSON.parse(match[1]);
 assert.equal(digest,old.viz,n);
 assert.equal(sha(plan),old.viz,n);
 assert.equal(sha(datasets),old.data,n);
 console.log(JSON.stringify({n,ms,trace,data:true,layout:true}));
}
