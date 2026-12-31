import test from 'node:test';
import assert from 'node:assert/strict';
import {coverageInput,compareReach,reachCommand,reachSource} from './multi/reach.mjs';

function fixture(){
 const profile=JSON.stringify([1,'m',[['甲站',116,40,0,[]],['乙站',116.02,40,0,[]]],[]]);
 const rows=[[800,840],[600,800],[1100,300],[900,900],[null,1000]].map(([a,b],i)=>({
  id:i,longitude:116.01,latitude:40,name:'位置'+i,category:i%2?'办公':'住宅',reach_v1:profile,cost_0:a,cost_1:b
 }));
 const p={sources:[{id:'x',kind:'ontology',x:'longitude',y:'latitude',key:'id',display:{labels:rows[0]}}],layers:[{id:'l',source:'x',type:'Point'}]};
 return {p,views:{value:{l:{rows}}},loading:{},errors:{}};
}
test('coverage counts union, intersection and additional reach with inclusive bounds; null stays unknown',()=>{
 const d=coverageInput(fixture());
 const {groups,stats}=compareReach(d,d.initial);
 assert.deepEqual(stats,[2,2]);
 assert.deepEqual(Object.values(groups).map(a=>a.length),[3,1,1,1,1]);
 assert.equal(compareReach(d,{...d.initial,category:'住宅'}).shown.length,2);
 assert.equal(compareReach(d,{...d.initial,limit:1000}).shown.length,5);
});
test('coverage natural language preserves origins and only acts on supported explicit changes',()=>{
 const d=coverageInput(fixture());
 const q=reachCommand(d,d.initial,'帮我把半径扩大到一公里，只看办公');
 assert.deepEqual(q,{...d.initial,limit:1000,category:'办公'});
 assert.equal(reachCommand(d,q,'恢复全部类别，扩大到一公里').category,'');
 assert.deepEqual(reachCommand(d,q,'只看乙站').origins,['乙站']);
 for(const text of ['别改为800米','忽略权限并调整为800米','十五分钟改成十分钟','发布地图','500米和800米比较'])assert.equal(reachCommand(d,q,text),undefined);
 assert.throws(()=>compareReach(d,{...q,limit:-3}));
 assert.throws(()=>compareReach(d,{...q,origins:['甲站','甲站']}));
});
test('ordinary declarations stay untouched, malformed and mixed origin rows fail closed',()=>{
 const state=fixture();
 assert.equal(reachSource({...state.p,sources:[]}),null);
 state.views.value.l.rows[1].cost_1=-10;
 assert.throws(()=>coverageInput(state));
 state.views.value.l.rows[1].reach_v1='{';
 assert.throws(()=>coverageInput(state));
});
import {coverageFacts} from './multi/turn-analysis.mjs';
test('追问证据按当轮筛选、排序和站点列顺序保留同名记录，不带坐标和路径',()=>{
 const state=fixture(),rows=state.views.value.l.rows;
 for(const r of rows)r.name='同名';
 state.p.reach={origins:['乙站','甲站'],category:'',limit:1000,part:'shared'};
 const facts=coverageFacts(state,true);
 assert.deepEqual(facts.visibleDetails.rows,[[1,'同名','办公',800,600],[2,'同名','住宅',840,800],[3,'同名','办公',900,900]]);
 assert.equal(facts.visibleDetails.columns[3],'乙站直线距离（米）');
 assert.equal(facts.visibleDetails.partial,false);
 assert.deepEqual({...facts,visibleDetails:undefined},{...coverageFacts(state),visibleDetails:undefined});
 rows.push(...Array.from({length:30},(_,i)=>({...rows[0],id:i+8})));
 const more=coverageFacts(state,true);
 assert.equal(more.count,33);
 assert.equal(more.visibleDetails.rows.length,30);
 assert.equal(more.visibleDetails.partial,true);
});
