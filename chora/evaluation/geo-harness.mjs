// The archive is unpacked into a fresh skills root. Only the platform transport
// is substituted. Discovery, role checks, rendering and calculations run in geo.cjs.
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {promisify} from 'node:util';
import {mkdtemp,mkdir,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const exec=promisify(execFile);

export async function exercise(folder,endpoint,verify,{profile=false,layouts=false,legacy=false,editor=false,editorVersion,runArtifacts,seedRun,retrievalRows}={}){
 const mainSkill='chora-spatial';
 const base=await mkdtemp(join(tmpdir(),'chora-domain-'));
 const root=join(base,'skills'),cwd=join(base,'work');
 const id=randomUUID(),credential=randomUUID();
 let runId=randomUUID();
 let question='',transport;
 const received=[];
 let dataset;
 const server=createServer(async(req,res)=>{
   const send=(status,data)=>{
     res.writeHead(status,{'Content-Type':'application/json'});
     res.end(typeof data==='string'?data:JSON.stringify(data));
   };
   if(req.headers.tk!==credential)return send(403,{});
   try{
     let input='';
     for await(const block of req)input+=block;
     const body=input?JSON.parse(input):{};
     if(req.url==='/api/assistant/sessions/'+id+'/runs/'+runId)
       return send(200,{run:{id:runId,sessionId:id,status:'running'},artifacts:runArtifacts?.(id,runId)??[],messages:[{runId,message:{role:'user',content:question}}]});
     received.push({path:req.url,method:req.method,body});
     if(retrievalRows&&req.url.startsWith('/ontology/retrievals/')){
       if(req.url.endsWith('/skill-runs')){
         dataset={execution:{receiptId:randomUUID()},recipe:{kind:'files'},rows:retrievalRows(body.question)};
         return send(200,{id:randomUUID(),runId:randomUUID()});
       }
       if(req.url.endsWith('/content'))return send(200,dataset);
       return send(200,req.method==='GET'?{running:false,dataset}:{});
     }
     if(req.url==='/platform/applications?purpose=navigation'&&editor===false)return send(200,{data:[]});
     if(editor===true){
       const app='app-'+id;
       if(req.url==='/api/component-packages/chora-editor'&&editorVersion)
         return send(200,{name:'chora-editor',version:editorVersion});
       if(req.url==='/platform/applications?purpose=navigation')return send(200,{data:[{id:app,names:{en:'Chora 地图编辑器'}}]});
       if(req.url==='/platform/applications/catalogue/'+app)return send(200,{data:{id:app,panelUses:[
         {id:'map',panelId:'chora-editor',path:'/applications/'+app+'/map'}]}});
     }
     const response=await endpoint(req.url,body,req.method);
     send(response.status??200,response.body);
   }catch(e){transport=e;send(500,{});}
 });
 try{
   await Promise.all([mkdir(root),mkdir(cwd)]);
   for(const skill of [mainSkill,...profile?['chora-profile']:[]]){
     await exec('unzip',['-q',resolve(folder,skill+'.zip'),'-d',root]);
   }
   const dir=join(root,mainSkill);
   assert.deepEqual((await readdir(dir)).sort(),['SKILL.md',...legacy?['bindings.json']:[],'catalog.json',...layouts?['display-layouts.json']:[],'geo.cjs','multi-map.json','official-assets.gz.b64','render.py']);
   server.listen(0,'127.0.0.1');
   await once(server,'listening');
   const url='http://127.0.0.1:'+server.address().port;
   async function run(text,...args){
     question=text;
     try{
       const r=await exec(process.execPath,[join(dir,'geo.cjs'),...args.map(a=>typeof a==='string'?a:JSON.stringify(a))],{
         cwd,timeout:40000,maxBuffer:8*1024*1024,
         env:{PATH:process.env.PATH,HOME:cwd,...retrievalRows?{ONTOMATO_RETRIEVAL_CALLER_ID:id}:{},ONTOMATO_TK:credential,...(text?{ONTOMATO_SESSION_ID:id,ONTOMATO_RUN_ID:runId}:{}),ONTOMATO_WORKBENCH_URL:url,ONTOMATO_ONTOLOGY_URL:url}
       });
       return JSON.parse(r.stdout);
     }catch(e){
       if(transport)throw transport;
       throw Error(e.stderr?.trim().split('\n').at(-1)??'技能进程失败');
     }
   }
   const read=name=>readFile(join(cwd,name),'utf8');
   const snapshot=async r=>{
     const html=await read(r.path);
     const plan=JSON.parse(html.match(/id="composition">([\s\S]*?)<\/script>/)[1]);
     const {datasets,...definition}=plan;
     assert.deepEqual(JSON.parse(await read(r.definition)),definition);
     for(const [name,count] of Object.entries(r.counts))assert.equal(datasets[name].rows.length,count);
     return plan;
   };
   const files=()=>readdir(cwd,{recursive:true}).then(f=>f.sort());
   const runInTurn=async(...args)=>{
     runId=randomUUID();
     if(seedRun)await seedRun(cwd,id,runId);
     return run(...args);
   };
   if(seedRun)await seedRun(cwd,id,runId);
   const result=await verify({run,runInTurn,snapshot,files,read,received,dir});
   if(transport)throw transport;
   return result;
 }finally{
   server.close();
   await rm(base,{recursive:true,force:true});
 }
}

export function fixture(classes,relationships=[],domainId='example'){
 return (path,body)=>{
   const data=value=>({body:{data:value}});
   if(path==='/user/getCur')return data({domainId});
   if(path==='/ontology/query/overview')return data({classes:classes.map(c=>({name:c.className,description:c.classDesc})),
     relationships:relationships.map(r=>({name:r.name,from:r.fromclass,to:r.toclass}))});
   if(path==='/metricView/queryList')return data([]);
   if(path==='/ontology/query/schema'){
     assert.deepEqual(body.classNames,classes.map(c=>c.className));
     return data({classes:classes.map(({className,classDesc,attrs})=>({className,classDesc,attrs})),relationships});
   }
   if(path==='/data/getWholeClassDataByPage'){
     const c=classes.find(t=>t.className===body.classname);
     assert(c);
     if(c.deny)return {status:403,body:{}};
     const fields=c.readable??c.attrs.map(a=>a.name);
     return data({cur_page:body.pagenum,readable_fields:fields,total_page:1,total_count:c.rows.length,data:c.rows});
   }
   throw Error('意外平台操作 '+path);
 };
}

// Private process memory only. Never forward storage operations to the data service.
export function temporaryStorage(endpoint){
 const workspaces=[],contents=new Map(),projections=new Map();
 const ok=body=>({body});
 return (url,body,method)=>{
   const {pathname,searchParams}=new URL(url,'http://localhost');
   if(pathname.startsWith('/api/product-projections/')){
     if(method==='PUT'){
       assert.equal(body.revision,0);
       assert.equal(body.visibility,'private');
       assert(!projections.has(pathname));
       assert(!Object.hasOwn(JSON.parse(body.config.definition),'datasets'));
       projections.set(pathname,{...body,revision:1});
     }
     return projections.has(pathname)?ok({projection:projections.get(pathname)}):{status:404,body:{}};
   }
   if(pathname==='/api/workspaces'){
     if(method==='GET')return ok({items:workspaces});
     const w={id:randomUUID(),headCommit:'empty',name:body.name};
     workspaces.push(w);contents.set(w.id,new Map());
     return ok(w);
   }
   const w=workspaces.find(x=>pathname.startsWith('/api/workspaces/'+x.id+'/'));
   if(!w)return endpoint(url,body,method);
   const files=contents.get(w.id);
   if(pathname.endsWith('/tree'))return ok({files:[...files.keys()]});
   if(pathname.endsWith('/import')){
     for(const f of body.files)files.set(f.path,f.content);
     w.headCommit='abcdef';return ok({commit:w.headCommit});
   }
   if(pathname.endsWith('/files/content'))return ok(files.get(searchParams.get('path')));
   throw Error('未知临时存储操作');
 };
}
