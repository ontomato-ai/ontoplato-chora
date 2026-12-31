// Read-only deterministic replay with current ontology metadata and readable rows.
// Fixture questions replace the session boundary. No model, draft, or publication.
import {exercise,temporaryStorage} from './geo-harness.mjs';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {scoped} from '../src/multi/model.mjs';
import {authenticate,origin} from '../platform/platform-api.mjs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const read=async name=>JSON.parse(await readFile(new URL(name+'.json',import.meta.url),'utf8'));
const [profile,original,variants,negative]=await Promise.all(
 ['../domain-profiles/campus/profile','spatial-p0-v1','minimal-p0-v53','spatial-missing-v1'].map(read));
const [site,visit,order,defect]=profile.sources.map(s=>s.type);
const expected=[[site],[site,order],[site,defect],[site,visit],[site,order],[site,visit,order]];
const cases=[...original.map((q,i)=>[q,expected[i]]),...variants.map((q,i)=>[q,expected[[0,1,2,5][i%4]]])];
async function replay({run,snapshot,received,files}){
 const counts={};
 let selections=0;
 for(const [{question},types] of cases){
   const index=received.length;
   const menu=await run(question,'discover');
   assert.deepEqual(menu.choices.sources,types);
   const result=await run(question,'create',menu.create,'--draft');
   assert(result.draft?.projectionId);
   assert.deepEqual(received.slice(index).filter(r=>r.path==='/data/getWholeClassDataByPage'&&r.body.pagenum===1)
     .map(r=>r.body.classname),types);
   const plan=await snapshot(result);
   assert.deepEqual(plan.sources.map(s=>s.type),types);
   assert.deepEqual(Object.keys(plan.datasets),types);
   if(types.length===1)assert(plan.layers.some(l=>l.where==='alarm_state'&&l.equals==='ALARM'));
   if(types.includes(defect))assert(plan.nodes.some(n=>n.component==='ChoraCategoryControl'&&n.config.dimension==='part_id'));
   const data=Object.fromEntries(Object.entries(plan.datasets).map(([t,d])=>[t,d.rows]));
   for(const name of types){
     counts[name]??=data[name].length;
     assert.equal(counts[name],data[name].length);
   }
   for(const location of data[site]){
     const v=scoped(plan,data,[{owner:plan.layers[0].id,source:site,kind:'pick',values:[location.id]}]);
     for(const t of types.slice(1)){
       const table=plan.nodes.find(n=>n.source===t&&n.component==='ChoraTable');
       const ids=items=>items.map(r=>r.id).sort();
       assert.deepEqual(ids(v[table.id].rows),ids(data[t].filter(r=>r.pump_id===location.id)));
       selections++;
     }
   }
 }
 const before=await files();
 for(const {question} of negative){
   const result=await run(question,'discover');
   assert(result.required?.length&&!result.create.pick);
   await assert.rejects(run(question,'create',{title:'缺失',sources:[site],app:{},nodes:[]},'--draft'),/缺少可核验/);
 }
 assert.deepEqual(await files(),before);
 const q='左右比较东区和西区的设备，报警的突出，两边分别圈选';
 const areas=await run(q,'discover');
 const zone=await run(q,'create',areas.create);
 assert.equal(zone.scope.views.length,2);
 const map=await snapshot(zone);
 assert.deepEqual(map.maps.map(m=>m.focus.id),areas.choices.scopes.map(s=>s.id));
 const one='只看设备 PUMP-02 的位置和属性';
 const only=await run(one,'create',(await run(one,'discover')).create);
 assert.equal(only.counts[site],1);
 assert.equal((await snapshot(only)).datasets[site].rows[0].id,'PUMP-02');
 const related='按巡检日期筛选，每日巡检趋势和设备排行，联动巡检明细及关联工单';
 const application=await run(related,'create',(await run(related,'discover')).create);
 const plan=await snapshot(application);
 const ids=new Set(plan.datasets[visit].rows.map(r=>r.order_id).filter(Boolean));
 const table=plan.nodes.find(n=>n.component==='ChoraTable'&&n.source===order);
 assert.equal(table.config.related.source,visit);
 assert.equal(application.widgets.find(w=>w.id===table.id).count,plan.datasets[order].rows.filter(r=>ids.has(r.id)).length);
 return {original:original.length,variants:variants.length,counts,selections,missing:negative.length,
   areas:zone.scope.views.map(v=>v.positions),single:only.counts[site],linked:ids.size};
}
export async function checkCampus(dir,api){
 const cache=new Map();
 const allowed=new Set(['/ontology/query/overview','/ontology/query/schema','/metricView/queryList','/data/getWholeClassDataByPage','/user/getCur']);
 return exercise(dir,temporaryStorage(async(path,body,method)=>{
   assert(allowed.has(path),'拒绝非只读路径');
   if(body.classname)assert(profile.sources.some(s=>s.type===body.classname));
   const key=JSON.stringify([path,body,method]);
   if(!cache.has(key)){
     const raw=await api('/api/data-query'+path,method==='GET'?{}:{method,body});
     cache.set(key,path==='/user/getCur'?{data:{domainId:raw.data.domainId}}:raw);
   }
   return {body:cache.get(key)};
 }),replay,{profile:true});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 assert.equal(origin,'http://127.0.0.1:3000');
 assert(process.env.PUMP_ACCOUNT_FILE,'请指定 PUMP_ACCOUNT_FILE');
 const api=await authenticate(profile.domainId,'admin1',(await readFile(process.env.PUMP_ACCOUNT_FILE,'utf8')).trim());
 console.log(await checkCampus(process.argv[2],api));
}
