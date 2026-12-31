// Use the actual packaged CLI with the existing loopback platform fixture.
// Input is an explicit local directory of simulation tables. No live identity is read.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {exercise} from './geo-harness.mjs';
import {templateProfile} from '../geo-agent/enhanced/profile.mjs';

const [, ,folder,tables,previewDir]=process.argv;
if(!folder||!tables)throw Error('请传入已构建的两个技能包目录和模拟表目录');
if(previewDir)await mkdir(previewDir);
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const profile=templateProfile(await read(join(folder,'chora-profile/showcase.json')));
const library=new Map(Object.values(profile.sources).map(s=>[s.type,s]));
const cache=new Map();
async function dataset(name){
 assert.ok(library.has(name));
 if(!cache.has(name)){
  const rows=name==='atlas_outline'?[{id:'QC',name:'晴川模拟研究区',geometry:await read(join(tables,'outline.json'))}]:
    await read(join(tables,name+'.json'));
  assert.equal(rows.length,library.get(name).rows);
  cache.set(name,rows);
 }
 return cache.get(name);
}
const ok=data=>({body:{data}});
async function endpoint(path,body){
 if(path==='/user/getCur')return ok({domainId:profile.domainId});
 if(path==='/ontology/query/schema'){
  const classes=body.classNames.map(className=>({className,attrs:Object.entries(library.get(className).fields)
   .map(([name,type])=>({name,type,primaryKey:name==='id'}))}));
  return ok({classes});
 }
 assert.equal(path,'/data/getWholeClassDataByPage');
 const {classname,pagenum,pagecount}=body,rows=await dataset(classname);
 return ok({cur_page:pagenum,total_count:rows.length,total_page:Math.ceil(rows.length/pagecount),
   readable_fields:Object.keys(library.get(classname).fields),data:rows.slice((pagenum-1)*pagecount,pagenum*pagecount)});
}
const questions=new Map([
 [9,'晴川需求做成 3D 需求柱，斜视和俯视可切换'],
 [14,'增强版，给我晴川货运走廊的飞线图，按运输方式筛选，旁边看各方式的货量合计'],
 [20,'用晴川的模拟数据做一张门店服务覆盖图，能在 500 米、800 米和 1000 米间切换。叠加订单热力和服务圈，标出重复覆盖和高需求盲区，右边联动显示覆盖单量和占比。只看交互预览。'],
 [32,'在晴川比较最快路线和距离最短路线，默认晚高峰，可切换四个时段'],
 [37,'回放晴川车队轨迹，带尾迹、时间轴和异常停留']
]);
function unpack(html){
 const raw=html.match(/atob\('([^']+)'\)/)?.[1];
 assert.ok(raw);
 return JSON.parse(gunzipSync(Buffer.from(raw,'base64')));
}
const report=[];
await exercise(folder,endpoint,async({runInTurn,read,received,files})=>{
 const generated=new Set();
 for(const [idx,view] of profile.views.entries()){
  const n=idx+1,question=questions.get(n)??'请给我一张增强版'+view.title;
  const before=received.length;
  const match=await runInTurn(question,'discover','--analysis');
  assert.equal(match.enhanced,n,question);
  assert.deepEqual(received.slice(before).map(r=>r.path),['/user/getCur']);
  const out=await runInTurn(question,'enhanced');
  assert.ok(out.simulated&&out.previewOnly&&out.delivery.endsWith('('+out.path+')'));
  assert.equal(out.preview.card,out.delivery);
  assert.ok(out.delivery.includes('[打开地图 ↗]'));
  assert.match(out.path,/^outputs\/interactive-[a-f0-9-]+\.html$/);
  assert.ok(!generated.has(out.path));
  generated.add(out.path);
  const html=await read(out.path),m=unpack(html);
  assert.equal(m.n,n);
  assert.ok(html.includes(out.title)&&!html.includes('https://'));
  if(n===9)assert.equal(m.bins.length,453);
  if(n===14){
   const top=[...m.flow].sort((a,b)=>b.tons-a.tons).slice(0,240);
   const totals=['铁路','公路','多式联运'].map(mode=>top.filter(v=>v.mode===mode).reduce((s,v)=>s+v.tons,0));
   assert.deepEqual(totals,[39554,34993,30150]);
  }
  if(n===20){
   assert.deepEqual(m.cover.map(c=>c.points),[3541,8598,12006]);
   assert.deepEqual([m.cover[1].overlap,m.cover[1].orders,m.totals.orders],[733,197027,470141]);
  }
  if(n===32)assert.deepEqual([m.settings.period,...m.routes.map(v=>v.best.seconds)],[2,2769,1817,3082,1397]);
  if(n===36)assert.equal(m.values.length,360000);
  if(n===37)assert.equal(m.track.length,100000);
  if(previewDir)await writeFile(join(previewDir,String(n).padStart(2,'0')+'.html'),html,{flag:'wx',mode:0o600});
  report.push({n,question,records:out.counts,bytes:Buffer.byteLength(html),sha256:createHash('sha256').update(html).digest('hex'),requests:received.length-before});
 }
 const again=await runInTurn('增强版服务圈，比较 600 和 1200 米','enhanced');
 assert.deepEqual(unpack(await read(again.path)).cover.map(v=>v.radius),[600,1200]);
 assert.ok(!generated.has(again.path));
 const before=await files();
 await assert.rejects(runInTurn('增强版服务圈并保存发布','enhanced'),/只读/);
 await assert.rejects(runInTurn('增强版服务圈','enhanced','{}'),/勿附加/);
 assert.deepEqual(await files(),before);
},{profile:true});
const sha256=async name=>createHash('sha256').update(await readFile(join(folder,name+'.zip'))).digest('hex');
console.log(JSON.stringify({core:await sha256('chora-spatial'),profile:await sha256('chora-profile'),
 count:report.length,customRadii:[600,1200],report},null,2));
