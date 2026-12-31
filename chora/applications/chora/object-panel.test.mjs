import test from 'node:test';
import assert from 'node:assert/strict';
import {createSSRApp,h,provide} from 'vue';
import {renderToString} from 'vue/server-renderer';
import './test-locale.mjs';
import {createState,contextKey} from '../../src/multi/state.mjs';
import {kinds,widgetKinds,tiles} from '../../src/multi/model.mjs';
import {fieldsFor,controls,panels,editorOnly} from '../../src/multi/contract.mjs';
import {Inspector} from '../../portable/inspector.mjs';
import {selectedEdit,applySelected} from '../../portable/selected-edit.mjs';
import {studio} from './studio.mjs';
import {editingReply} from './result.mjs';

function scene(type='Point',component='ChoraFormula'){
 const source={id:'sites',name:'站点',kind:'ontology',type:'sites',key:'id',x:'x',y:'y',display:{labels:{id:'编号',x:'经度',y:'纬度',v:'需求'}}};
 const config=Object.fromEntries(fieldsFor(component).map(key=>[key,key==='device'?'id':'v']));
 const tile=tiles(type);
 const plan={title:'示例',version:'chora-map-v1',sources:[source,...tile?[{id:'tiles',kind:'tile',type:'sample'}]:[]],
  maps:[{id:'map',name:'左图'}],layers:[{id:'pin',map:'map',source:tile?'tiles':'sites',type,name:'站点图层'}],
  nodes:[{component,id:'chart',name:'统计',source:'sites',config}],links:[],relations:[],filterBindings:[]};
 const s=createState(plan,true,{studio:studio(),workspace:true,lockSources:true,externalRefresh:true});
 s.rows.sites=[{id:1,x:1,y:1,v:50}];s.edit.value=true;
 return s;
}
async function render(s,section){
 s.adapters.studio.section=section;
 const app=createSSRApp({setup(){provide(contextKey,s);return ()=>h(Inspector,{state:s})}});
 const html=await renderToString(app);
 assert.match(html,/ce-settings-body/);
 assert.doesNotMatch(html,/高级设置/);
 return html;
}
for(const type of Object.keys(kinds))test('图层设置 '+type,async()=>{
 const s=scene(type);
 for(const part of ['常用','数据','样式','交互','管理',...tiles(type)?[]:['标签']]){
   const html=await render(s,part);
   if(part==='标签')assert.match(html,/标签字段/);
   if(part==='数据')assert.match(html,/所属地图/);
 }
});
for(const kind of Object.keys(widgetKinds))test('仅展示选中组件 '+kind,async()=>{
 const s=scene('Point',kind);
 s.p.nodes.push({id:'other',source:'sites',name:'另一项',component:'ChoraFormula',config:{operation:'COUNT'}});
 s.adapters.studio.select('chart');
 assert.match(await render(s,'常用'),/显示标题/);
 assert.equal((await render(s,'数据')).match(/aria-label="替换组件"/g)?.length,1);
 assert.match(await render(s,'布局'),/摆放位置/);
 applySelected(s,selectedEdit(s,'放到左侧'));
 assert.equal(s.p.nodes[0].side,'left');assert.equal(s.p.nodes[1].side,undefined);
});
test('控件和面板清单来自合同，入口可用',async()=>{
 const s=scene();s.adapters.studio.mode='地图';
 const html=await render(s,'控件与布局');
 for(const [kind,name] of Object.entries({...controls,...panels}))if(!editorOnly(kind))assert.ok(html.includes(name));
 assert.match(await render(s,'数据来源'),/站点/);
});
test('只在同轮正确状态和原问题一致时读取助手回复',()=>{
 const event={sessionId:'s',runId:'r',ok:true};
 const history={session:{id:'s',agentId:'a'},runs:[{id:'r',status:'stopped',stopReason:'stop',answerMessageId:'m'}],
 messages:[{runId:'r',message:{role:'user',content:'改一下'}},{id:'m',runId:'r',message:{role:'assistant',content:'改为蓝色。'}}]};
 assert.equal(editingReply(history,event,'a','改一下'),'改为蓝色');
 for(const e of [{ok:false},{sessionId:'other'},{runId:'other'}])assert.equal(editingReply(history,{...event,...e},'a','改一下'),null);
 assert.equal(editingReply(history,event,'a','其他'),null);
 history.messages[1].message.content='改为蓝色；保存';
 assert.equal(editingReply(history,event,'a','改一下'),null);
});
test('选中对象单项修改与非法值保护',()=>{
 const s=scene('Column');
 for(const q of ['修改另一张地图','先关闭再保存','不要改成绿色','更换数据库','改为紫色并发布'])assert.equal(selectedEdit(s,q),null);
 assert.throws(()=>selectedEdit(s,'透明度120%'));
 assert.throws(()=>selectedEdit(s,'线宽改为5'));
 for(const q of ['高度改为20倍','标签显示需求','改成蓝色','不透明度70%'])applySelected(s,selectedEdit(s,q));
 assert.equal(s.p.layers[0].label,'v');assert.equal(s.p.layers[0].height,20);assert.equal(s.p.layers[0].opacity,.7);
});
import {issues,move} from '../../portable/layer-tools.mjs';
test('遮挡提示按同图同源判断，拖动不动右图，锁定防止穿越',async()=>{
 const s=scene('Column'),ui=s.adapters.studio;
 const a=s.p.layers[0];
 s.p.maps.push({id:'right',name:'右图'});
 s.p.layers.push({...a,map:'right',id:'other'},{...a,type:'Point',id:'point'});
 assert.equal(issues(s).find(v=>v.under)?.layer.id,'point');
 ui.locked.add('pin');
 move(s,'point','pin');
 assert.equal(s.p.layers[0].id,'pin');
 assert.throws(()=>selectedEdit(s,'高度改为20倍'),/解锁/);
 ui.locked.clear();
 move(s,'point','pin');
 assert.deepEqual(s.p.layers.map(l=>l.id),['point','other','pin']);
 assert.equal(issues(s).some(v=>v.under),false);
 assert.match(await render(s,'管理'),/置顶/);
});
import {assistantEdit} from '../../portable/selected-edit.mjs';
test('实际助手回复允许保留其余设置，拦截数值和额外动作',()=>{
 const s=scene('Column');
 const q='请把当前选中的三维柱子的高度倍数改为18';
 assert.equal(assistantEdit(s,q,'将当前选中图层中三维柱子的高度倍数改为 18，其余设置保持不变。').next.layers[0].height,18);
 assert.throws(()=>assistantEdit(s,q,'高度改为13倍'));
 assert.equal(assistantEdit(s,q,'高度改为18倍，并发布'),null);
 assert.equal(assistantEdit(s,'不要改成绿色','改成绿色'),null);
});
import {portablePlan,projection} from '../../portable/protocol.mjs';
function roundTrip(s){
 const stored=projection(s.p,1);
 return portablePlan(JSON.parse(stored.config.definition));
}
for(const type of Object.keys(kinds).filter(type=>!tiles(type)))test('可保存图层编辑回读 '+type,()=>{
 const s=scene(type);
 for(const [q,key,expected] of [
   ['不透明度改为40%','opacity',.4],['标题改为东区 A','name','东区 A'],
   ...type==='Column'?[['高度改为22倍','height',22],['半径改为40米','radius',40]]:[],
   ...type==='Point'?[['尺寸改为6','size',6]]:[],
   ...type==='Heatmap'?[['半径改为26像素','radius',26]]:[],
   ...type==='Arc'?[['速度改为2倍','speed',2],['线宽改为4','width',4]]:[]
 ]){
   applySelected(s,selectedEdit(s,q));
   assert.equal(roundTrip(s).layers[0][key],expected);
 }
});
for(const kind of Object.keys(widgetKinds))test('可保存组件编辑回读 '+kind,()=>{
 const s=scene('Point',kind);
 s.adapters.studio.select('chart');
 applySelected(s,selectedEdit(s,'放到右侧'));
 applySelected(s,selectedEdit(s,'标题改为东区 A'));
 const [n]=roundTrip(s).nodes;
 assert.equal(n.side,'right');assert.equal(n.name,'东区 A');
 assert.equal(n.component,kind);
});
test('内容目录和对象属性共用同一选择，地图标注、底图命令可核对',async()=>{
 const s=scene('Column'),ui=s.adapters.studio;
 ui.mode='地图';ui.bases=[['planet','OpenFreeMap'],['none','无底图']];
 const html=await render(s,'常用');
 assert.match(html,/查找地图内容/);assert.match(html,/地图视图/);
 applySelected(s,selectedEdit(s,'隐藏道路名称'));
 assert.equal(s.p.maps[0].roadNames,false);
 applySelected(s,selectedEdit(s,'换成无底图'));
 assert.equal(s.p.maps[0].provider,'none');
 assert.throws(()=>selectedEdit(s,'关闭建筑'));
 assert.throws(()=>selectedEdit(s,'换成深色底图'));
 applySelected(s,selectedEdit(s,'换成 OpenFreeMap'));
 applySelected(s,assistantEdit(s,'关闭建筑','隐藏建筑物'));
 assert.equal(s.p.maps[0].buildings,false);
 assert.equal(s.p.layers.length,1);
 assert.equal(selectedEdit(s,'换成未登记的地图'),null);
});

test('明细表常用与数据设置分开，列配置只出现一次',async()=>{
 const s=scene('Point','ChoraTable');
 s.adapters.studio.select('chart');
 const home=await render(s,'常用');
 assert.match(home,/配置列与时间格式/);
 assert.doesNotMatch(home,/前移列/);
 const data=await render(s,'数据');
 assert.match(data,/格式和时区/);
 assert.match(data,/数据来源 · 站点/);
});
test('图层面板拍平为可折叠分节并自动展开当前分组',async()=>{
 const html=await render(scene(),'管理');
 for(const name of ['基础设置','业务判断标准','外观细节','文字标签','交互与信息卡','数据字段','图层管理']){
   assert.ok(html.includes('<summary>'+name+'</summary>'),'missing section '+name);
 }
 assert.match(html,/<details[^>]*data-section="管理"[^>]*open/);
 assert.match(html,/mx-attr-head/);
 assert.match(html,/mx-attr-inputs/);
 assert.match(html,/收起属性面板/);
});
