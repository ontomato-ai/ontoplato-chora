import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,mkdir,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mountedProfile,selectView,templateProfile,wantsEnhanced} from '../geo-agent/enhanced/profile.mjs';
import {checkedSchema,readRows} from '../geo-agent/enhanced/read.mjs';
import {preferences} from '../geo-agent/enhanced/parameters.mjs';
import {sourcesFor,compute} from '../geo-agent/enhanced/compute.mjs';
import {enhanced,htmlFor} from '../geo-agent/enhanced/output.mjs';
import {readViewAssets} from '../geo-agent/enhanced/assets.mjs';

const file=new URL('../domain-profiles/qingchuan/showcase.json',import.meta.url);
const profile=templateProfile(JSON.parse(await readFile(file,'utf8')));
const root=fileURLToPath(new URL('../geo-agent',import.meta.url));
const rejectRead=()=>assert.fail('unexpected data access');
test('增强交互按实际标题或编号选题，60 个主题均有登记的来源',()=>{
 for(const [i,v] of profile.views.entries()){
  assert.equal(selectView(profile,'增强版 '+v.title),i+1,v.title);
  assert.equal(selectView(profile,'增强版第'+String(i+1).padStart(2,'0')+'号'),i+1);
  for(const role of sourcesFor(i+1))assert.ok(profile.sources[role]);
 }
 assert.throws(()=>selectView(profile,'增强版第61号'),/无此专题/);
 assert.equal(selectView(profile,'增强版有哪些'),null);
});
test('增强交互可识别组合需求，数字和单位不当作专题编号',()=>{
 for(const [q,n] of [
   ['做门店服务覆盖图，500米、800米、1000米可切换，叠加需求热力与重复覆盖',20],
   ['对比早高峰最快路线和距离最短路线，能切换四个时段',32],
   ['展示车队轨迹回放，含尾迹、时间轴和异常停留',37],
   ['增强版 3D需求柱',9],['三维六边形需求柱',9],['增强版 10 分钟可达路段',34],
   ['增强版，晴川社区设施分级设色',38],['增强版 800 米门店服务圈',20]]){
    assert.ok(wantsEnhanced(q),q);
    assert.equal(selectView(profile,q),n,q);
 }
});
test('增强预览不接管常规任务，不接管保存及发布，不挂载配置时原发现流程可继续',async()=>{
 const ask=(question,command='discover')=>enhanced({root,question,command,api:rejectRead});
 for(const q of ['查询可见本体','做一张热力图','增强版服务圈并保存','发布增强版地图','不使用增强版，只看普通门店分布','只要原生车队轨迹和尾迹']){
   assert.equal(wantsEnhanced(q),false,q);
   assert.equal(await ask(q),null);
   await assert.rejects(ask(q,'enhanced'),/只读/);
 }
 assert.equal(await ask('增强版服务圈'),null);
 await assert.rejects(ask('增强版服务圈','enhanced'),/尚未配置/);
 assert.ok(wantsEnhanced('增强版服务圈，不保存、不发布'));
});
test('增强解析保留明确的米、千米、时段和路口，拒绝越界及不支持的参数',()=>{
 const set=(s,n=20)=>preferences(profile,n,s);
 assert.deepEqual(set('500，800，1000米').radii,[500,800,1000]);
 assert.deepEqual(set('0.6公里、1,200米').radii,[600,1200]);
 assert.equal(set('半径 750 米').radii[set('半径 750 米').selected],750);
 assert.throws(()=>set('0米'),/半径/);
 assert.throws(()=>set('6公里'),/半径/);
 assert.throws(()=>set('-100米'),/半径/);
 assert.throws(()=>set('300米',16),/800 米/);
 assert.throws(()=>set('层级10',9),/H3/);
 assert.throws(()=>set('8分钟',34),/时间档/);
 const trip=set('晚高峰从 N0572 到 N1878',32);
 assert.deepEqual([trip.network.start,trip.network.end,trip.period],['N0572','N1878',2]);
 assert.throws(()=>set('晚高峰从 N0572',32),/起点/);
 assert.equal(set('7级 H3',6).resolution,7);
});
test('配置拒绝脚本、来源重名、保留字段、跨域，缺失配置不会按用户输入补建',async t=>{
 const p=structuredClone(profile);
 assert.throws(()=>templateProfile({...p,label:'<script>'}),/格式/);
 assert.throws(()=>templateProfile({...p,script:'script'}),/格式/);
 assert.throws(()=>templateProfile({...p,sources:{...p.sources,alias:p.sources.road}}),/主键/);
 p.sources.road.fields.constructor='text';
 assert.throws(()=>templateProfile(p),/主键/);
 assert.equal(await mountedProfile(root,rejectRead),null);
 const dir=await mkdtemp(join(tmpdir(),'chora-subject-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 await mkdir(join(dir,'chora-profile'));
 await copyFile(file,join(dir,'chora-profile','showcase.json'));
 const folder=join(dir,'chora-spatial');
 await assert.rejects(mountedProfile(folder,async path=>{
   assert.equal(path,'/api/data-query/user/getCur');return {data:{domainId:'other'}};
 }),/当前域/);
 const onlyDomain=async path=>{assert.equal(path,'/api/data-query/user/getCur');return {data:{domainId:profile.domainId}}};
 const ask=question=>enhanced({root:folder,command:'discover',question,api:onlyDomain});
 assert.equal((await ask('增强版服务圈')).enhanced,20);
 assert.equal(await ask('望京叠加服务半径和热力'),null);
 assert.equal((await ask('晴川叠加服务半径和热力')).enhanced,20);
 assert.match((await ask('增强版有哪些')).options,/60 占比对比/);
});
const source={type:'Example',rows:2,fields:{id:'varchar',longitude:'double',latitude:'double',name:'varchar'}};
const sample={id:'A1',longitude:12,latitude:35,name:'门店',private:'excluded'};
const result={cur_page:1,total_count:2,total_page:1,readable_fields:Object.keys(source.fields),data:[sample,{...sample,id:'A2'}]};
test('本体分页须全且唯一，字段按列表读取，缺列、缺页、重复键、异常数字和有害文本均阻止制图',async()=>{
 const get=(patch={},deadline=Infinity)=>readRows(async()=>({data:{...result,...patch}}),source,deadline);
 assert.deepEqual((await get())[0],{id:'A1',longitude:12,latitude:35,name:'门店'});
 await assert.rejects(get({},0),/超时/);
 for(const patch of [{total_count:3},{total_page:2},{cur_page:2},{readable_fields:['id']},{data:[]}]){
  await assert.rejects(get(patch),/分页/);
 }
 for(const patch of [{id:'A1'},{longitude:187},{latitude:null},{name:'<img onerror=x>'},{name:'a\nb'}]){
  await assert.rejects(get({data:[sample,{...sample,id:'A2',...patch}]}));
 }
 await assert.rejects(readRows(async()=>{throw Error('HTTP 429')},source,Infinity),/429/);
 await assert.rejects(checkedSchema(async()=>({data:{classes:[]}}),profile,['road']),/主键/);
});
test('多页读取保持主键页次，任一请求失败不交付局部结果',async()=>{
 const s={...source,rows:4200};
 let calls=0;
 const data=await readRows(async(path,{body:{pagenum:i,pagecount}})=>{
  assert.equal(pagecount,2000);
  assert.equal(path,'/api/data-query/data/getWholeClassDataByPage');calls++;
  const start=(i-1)*pagecount;
  const rows=Array.from({length:Math.min(pagecount,s.rows-start)},(_,j)=>({...sample,id:'I'+(start+j)}));
  return {...result,cur_page:i,total_count:s.rows,total_page:3,data:rows};
 },s,Infinity);
 assert.equal(calls,3);
 assert.deepEqual(data.map(d=>d.id),Array.from({length:s.rows},(_,i)=>'I'+i));
});
test('车队按时间和车辆分轨，脚本数据只能作为压缩载荷，拒绝缺帧和标题注入',async()=>{
 const road=[{geometry:{type:'LineString',coordinates:[[121,31],[121.1,31.1]]},kind:'主干路'}];
 const outline=[{geometry:{type:'Polygon',coordinates:[[[121,31],[121,31.1],[121.1,31.1],[121,31]]]}}];
 assert.throws(()=>compute(37,{},profile,{}),/来源为空/);
 const rows={road,outline,vehicle:[{id:'T1'}],track:[{vehicle_id:'T1',frame:0,state:'行驶',observed_at:'2026-01-01T01:00:00Z',longitude:121,latitude:31}]};
 const m=compute(37,rows,profile,preferences(profile,37,'车队轨迹'));
 assert.deepEqual(m.track,[[121,31,0]]);
 const assets=await readViewAssets();
 assert.throws(()=>htmlFor(assets,'<img>',m),/模板/);
 const html=htmlFor(assets,'车队轨迹',{...m,note:'</script><script>alert(1)'});
 assert.equal(html.match(/<script>/g).length,1);
 assert.doesNotMatch(html,/alert\(1\)|__DATA__|__ENGINE__|__TITLE__|https?:\/\//);
 assert.throws(()=>compute(37,{...rows,track:[{...rows.track[0],frame:1}]},profile,{}),/轨迹时间/);
});
