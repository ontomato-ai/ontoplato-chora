import test from 'node:test';
import assert from 'node:assert/strict';
import {discover} from '../geo-agent/sources.mjs';
import {guardQueries} from '../geo-agent/source-availability.mjs';
import {displayLayout,ownerDigest,displayKey} from '../geo-agent/display-layout.mjs';
import {displayMatcher} from '../geo-agent/display-route.mjs';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';

const domainId='-1';
const types=['atlas_signal','retail_candidate','geo_demo_zone','retail_candidate_new','beijing_air_station'];
const catalogue=id=>async path=>{
 if(path.endsWith('/overview'))return {classes:types.map(name=>({name}))};
 assert.ok(path.endsWith('/getCur'));
 return {data:{domainId:id}};
};
test('发现按当前域和全名排除归档对象',async()=>{
 const result=await discover(catalogue(Number(domainId)),false);
 assert.deepEqual(result.classes,types.slice(3));
 assert.match(result.archiveNotice,/望京.*归档/);
 assert.deepEqual(await discover(catalogue('other'),false),{classes:types,metrics:[]});
 await assert.rejects(discover(catalogue(null),false),/业务域/);
});
test('历史类型直接请求不会发出归档分页或混合 schema 请求',async()=>{
 const calls=[];
 const api=guardQueries(async path=>path.endsWith('/getCur')?{data:{domainId}}:calls.push(path));
 const page='/api/data-query/data/getWholeClassDataByPage';
 await assert.rejects(api(page,{body:{classname:types[1]}}),/归档/);
 await assert.rejects(api('/api/data-query/ontology/query/schema',{body:{classNames:types}}),/归档/);
 await api(page,{body:{classname:types[3]}});
 assert.deepEqual(calls,[page]);
});
test('含归档源的旧模板不匹配新制图，直达时说明原因',async t=>{
 const user={domainId,id:'1',loginCode:'test'};
 const plan={title:'选址',sources:[{type:'retail_candidate',kind:'ontology'}]};
 const digest=createHash('sha256').update(JSON.stringify(plan)).digest('hex');
 const manifest={version:1,owner:ownerDigest(user),entries:[{plan,digest,aliases:[displayKey('选址')]}]};
 const dir=mkdtempSync(tmpdir()+'/geo-layout-');
 t.after(()=>rmSync(dir,{recursive:true}));
 writeFileSync(dir+'/manifest',JSON.stringify(manifest));
 await assert.rejects(displayLayout(dir+'/manifest','选址',async()=>({data:user})),/归档/);
 const match=displayMatcher({domainId,agentId:'test',manifest});
 assert.ok(!match({user,agentId:'test',kind:'user',firstTurn:true,hasContext:false,attachments:[],runId:'r',sessionId:'s',text:'选址'}));
});
