import test from 'node:test';
import assert from 'node:assert/strict';
import {availableTitle,newMapTitle} from './map-title.mjs';
import {viewerId} from './protocol.mjs';

test('同名编号考虑全半角、空白、大小写和原有业务数字，保留合法代理对',()=>{
 assert.equal(availableTitle('地图 2026',['地图 2026','地图 2026(2)']),'地图 2026（3）');
 assert.equal(availableTitle('A 分区',['ａ  分区','A 分区（3）']),'A 分区（2）');
 const input='图'.repeat(116)+'🌏区';
 const output=availableTitle(input,[input]);
 assert(output.length<=120&&output.isWellFormed()&&output.endsWith('（2）'));
 assert.equal(availableTitle('原名',[]),'原名');
 assert.throws(()=>availableTitle('  ',[]));
});
test('按域、目录分页及可见看板核名，目录异常不猜空列表',async()=>{
 const rows=[1,2].map(n=>({name:n===1?'网点':'网点（2）',componentId:viewerId,id:'chora-edit-'+String(n).repeat(32),ownerId:'x'}));
 const api=async path=>path==='/api/dashboards'?{data:[{name:'网点（3）'}]}:path.endsWith('cursor=more')?{items:[rows[1]]}:{items:[rows[0]],nextCursor:'more'};
 const name=api=>newMapTitle(api,{id:'x',domainId:'d'},{path:'/map'},'网点',true);
 assert.equal(await name(api),'网点（4）');
 await assert.rejects(name(async p=>p==='/api/dashboards'?{data:[]}:{items:[],nextCursor:'more'}),/分页/);
 await assert.rejects(name(async p=>p==='/api/dashboards'?{data:null}:{items:[]}),/仪表盘/);
});

test('旧仪表盘重定向仅在私有地图且已核实无入口时按地图目录核名',async()=>{
 const redirect=Object.assign(Error('重定向'),{code:'DASHBOARD_LIST_REDIRECT'});
 const name=(apps,required=false,error=redirect)=>newMapTitle(async path=>{
   if(path==='/api/dashboards')throw error;
   if(path==='/api/data-query/platform/applications?purpose=navigation')return {data:apps};
   assert.ok(path.startsWith('/api/product-projections?'));
   return {items:[{name:'测试',componentId:viewerId,id:'chora-edit-'+'1'.repeat(32),ownerId:'x'}]};
 },{id:'x',domainId:'d'},{path:'/map'},'测试',required);
 const home=[{id:'home'}];
 assert.equal(await name(home),'测试（2）');
 for(const apps of [null,[],[{}],[...home,{id:'dashboards'}]])await assert.rejects(name(apps),redirect);
 await assert.rejects(name(home,true),redirect);
 await assert.rejects(name(home,false,new TypeError('Failed to fetch')),/Failed to fetch/);
});
