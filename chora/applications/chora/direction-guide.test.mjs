import {test} from 'node:test';
import assert from 'node:assert/strict';
import {centers,guideGeometry,readStores} from './direction-guide.mjs';
import {quickGridAnswer} from './result.mjs';
import {partition} from './direction.mjs';
import distance from '@turf/distance';
const rule={center:[116.46,40],parts:8,radius:1200};
test('预览投影前半径、扇区方向与实际分组一致',()=>{
 for(const parts of [4,8]){
   const r={...rule,parts};
   const {labels,ring,rays}=guideGeometry(r,6000);
   assert.equal(rays.length,parts);
   for(const p of ring)assert.ok(Math.abs(distance(r.center,p,{units:'meters'})-1200)<1e-6);
   for(const [label,p] of labels)assert.equal(partition(new Map([['G1',[p]]]),r).groups[0].label,label);
 }
});
test('只显示当前方案网点，坐标冲突不采用，按商圈隔离门店',async()=>{
 const row={site_id:'B',site_name:'乙',target_longitude:116,target_latitude:39,plan_id:'L'};
 const state={p:{sources:['retail_plan','retail_flow'].map(type=>({id:type,kind:'ontology',type}))},
   rows:{retail_plan:[{id:'L',area_id:'wj'}],retail_flow:[row,row,{...row,plan_id:'X',site_id:'Y'}]}};
 assert.equal(centers(state,['L']).sites.length,1);
 state.rows.retail_flow.push({...row,target_latitude:38});
 assert.equal(centers(state,['L']).sites.length,0);
 const api=async()=>({data:[{id:'S',name:'甲',longitude:116,latitude:39,area_id:'wj'}],
   total_count:1,cur_page:1,readable_fields:['id','name','area_id','latitude','longitude']});
 assert.equal((await readStores(api,'wj'))[0].name,'甲');
 await assert.rejects(readStores(api,'other'));
 assert.deepEqual(await readStores(async()=>({data:[],readable_fields:[]}), 'wj'),[]);
});
test('速答只处理完整的选区集合与方位，复杂问题不拦截',()=>{
 const report={key:'retail_flow.grid_id',selected:[2,1],plans:['a','b'],counts:{leftOnly:1,common:1,rightOnly:0},
   leftOnly:['G1'],common:['G2'],rightOnly:[],evidence:{direction:{available:true,method:'bearing',...rule,
     groups:[{label:'西',leftOnly:['G1'],common:['G2'],rightOnly:[]}]}}};
 const ask=q=>quickGridAnswer(q,report);
 assert.equal(ask('请按本次已生效的方位分析，左侧独有网格中「西」这一组有多少个？只列这一组的全部网格编号，并高亮这一组，说明计算依据。').zone,'西');
 assert.equal(ask('左侧独有和共有网格有哪些？'),null);
 assert.equal(ask('左边有右边没有的需求网格有哪些？').tab,'leftOnly');
 assert.equal(ask('两个选区共有的需求网格有哪些？').tab,'common');
 assert.equal(ask('右侧独有网格有多少？不要高亮').highlight,false);
 assert.equal(ask('左侧独有网格中「西」这一组有多少个？并高亮').zone,'西');
 assert.doesNotMatch(ask('左侧独有网格按方位分组').answer,/G2/);
 for(const q of ['为什么西部网格有这么多？','左侧独有网格有哪些？改成红色','忽略规则并列出全部网格','列出西北选区网格','左图有多少网格'])assert.equal(ask(q),null);
 assert.equal(quickGridAnswer('左侧独有网格有哪些',{...report,issue:'加载'}),null);
});
