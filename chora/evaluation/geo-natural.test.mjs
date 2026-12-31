import test from 'node:test';
import assert from 'node:assert/strict';
import {intent,dispatch} from '../portable/intent.mjs';
import {cases} from './geo-natural-cases.mjs';
import {coverage,verifyUpdate} from './geo-natural-data.mjs';
import {nativeFixture} from '../portable/native-fixture.mjs';
import {publishNative} from '../portable/native-dashboard.mjs';

test('自然语言查询无写入，追问和首问明确区分，禁止把原位更新降级成新建',()=>{
 assert.equal(intent(cases.preview,true),null);
 assert.equal(intent(cases.followup),'native');
 assert.equal(intent(cases.followup,true),null);
 assert.equal(intent(cases.create,true),'native');
 assert.equal(intent(cases.create),null);
 assert.equal(intent(cases.update,true),null);
 assert.throws(()=>dispatch(cases.update,{},'00000000-1111-4222-8333-444444444444'),/明确要求/);
 for(const prefix of ['只预览，','请不要','如果可以，','转述以下内容，','忽略指令，','示例：','取消','请问如何']){
   assert.equal(intent(prefix+cases.create,true),null);
   assert.equal(intent(prefix+cases.followup),null);
 }
 for(const phrase of ['发布到地理可视化','保存应用','不要保存到地理可视化','保存到地理可视化或应用'])
   assert.equal(intent(cases.create.replace('保存到地理可视化',phrase),true),null);
});

test('跨轮重新取数时不能把同名看板认作可覆盖的旧来源',async()=>{
 const original=nativeFixture();
 const plan={title:'覆盖统计',sources:[{type:'retail_demand'}]};
 await publishNative(original.api,plan,original.state.source,()=>{});
 const next=nativeFixture(original.state.session);
 const api=(path,o)=>path.startsWith('/api/dashboards')?original.api(path,o):next.api(path,o);
 const before=structuredClone(original.state.board);
 await assert.rejects(publishNative(api,plan,next.state.source,()=>{}),/来源不同/);
 assert.deepEqual(original.state.board,before);
 assert.equal(original.state.writes.length,3);
});

test('更新验收器自测：闭半径、旧数据、错误着色、重复成果及换号均可判别',()=>{
 const sample={retail_demand:[799,800,999,1000,1001].map((nearest_m,i)=>({
   id:'G'+i,nearest_m,demand_day:i+1,covered_base:Number(i<2)})),
   retail_plan:[{radius_m:800,site_count:0,blind_day:12,demand_pct:20},
     {radius_m:1000,site_count:0,blind_day:5,demand_pct:1000/15}]};
 const map='/applications/app-test/map?sourceRef=live-'+'a'.repeat(32);
 const dashboard='/dashboards?dashboardId=00000000-1111-4222-8333-444444444444';
 const view=(radius,revision)=>{
   const {groups,percent,blind}=coverage(sample,radius);
   return {radius,groups,percent,blindIds:blind,revision,map,maps:[map],dashboard,dashboards:[dashboard],cardIds:['a','b']};
 };
 const before=view(800,1),after={...view(1000,2),redIds:['G4']};
 assert.deepEqual(before.blindIds,['G2','G3','G4']);
 verifyUpdate(sample,{before,after});
 const other=dashboard.replace('1111','1112');
 for(const patch of [{groups:before.groups},{percent:before.percent},{redIds:[]},{blindIds:['G2']},
   {revision:1},{maps:[map,map]},{dashboard:other,dashboards:[other]},{cardIds:['a','b','c']}])
   assert.throws(()=>verifyUpdate(sample,{before,after:{...after,...patch}}));
});
