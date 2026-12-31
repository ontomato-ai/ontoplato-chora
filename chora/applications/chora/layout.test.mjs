import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {geometryPreview,previewPage,thumbnail} from './thumbnails.mjs';
import {chatSize,initialView,mapFullscreen} from './result.mjs';
import {build} from './build.mjs';
test('按入口选择工作区，分隔条为地图保留可用宽度',()=>{
 assert.equal(initialView(null),'chat');
 assert.equal(initialView('apps'),'library');
 assert.equal(initialView('draft-'+'a'.repeat(32)),'detail');
 assert.equal(initialView('session.run.file.hash'),'answer');
 assert.equal(chatSize(120,1100),300);
 assert.equal(chatSize(880,1100),620);
 assert.equal(chatSize(380,1100),380);
});
test('目录和地图分别挂载，目录不修改当前地图和选区',async()=>{
 const files=await build({appId:'app-demo',agentId:'a'.repeat(36),editorPath:'/applications/app-demo/map'});
 const {manifest}=JSON.parse(files.find(r=>r.path.endsWith('/panel.json')).content);
 assert.equal(manifest.members.map.inputs.sourceRef.state,'sourceRef');
 assert.equal(manifest.state[manifest.members.directory.inputs.sourceRef.state].default,'apps');
 assert.equal(manifest.members.directory.outputs,undefined);
});
test('图层预览忽略隐藏层和无效坐标',()=>{
 const plan={sources:[{id:'s',x:'x',y:'y'}],layers:[{id:'a',source:'s',type:'Point'},{id:'b',source:'s',type:'Point',visible:false}],nodes:[],maps:[{id:'m'}],relations:[],filterBindings:[]};
 const marks=geometryPreview(plan,{s:[{x:120,y:39},{x:200,y:39}]});
 assert.deepEqual(marks.map(m=>m.g.coordinates),[[120,39]]);
});
test('组件入口注入实际图层预览函数',async()=>{
 const entry=await readFile(new URL('./component.mjs',import.meta.url),'utf8');
 assert.match(entry,/createMapEditor\(Selection,\{[^}]*\bthumbnail\b/);
});
test('显式保留线上状态开关，目录不开放深链和外部输入',async()=>{
 const files=await build({appId:'app-demo',agentId:'a'.repeat(36),editorPath:'/applications/app-demo/map'});
 const {manifest}=JSON.parse(files.find(r=>r.path.endsWith('/panel.json')).content);
 for(const [key,state] of Object.entries(manifest.state)){
   assert.equal(state.personal,false);
   assert.equal(state.external,false);
   assert.equal(state.deepLink,['sourceRef','sessionId','closedSourceRef'].includes(key));
 }
});
test('预览只取授权首屏并标明样本，不伪装完整统计',async()=>{
 const plan={sources:[{kind:'ontology',type:'A',id:'s',x:'x',y:'y',key:'id'}],layers:[{id:'a',source:'s',type:'Point'}],nodes:[],maps:[{id:'m'}],relations:[],filterBindings:[]};
 let requests=0;
 const page={cur_page:1,total_count:800,readable_fields:['x','y','id'],data:[{id:'a',x:115,y:35}]};
 const api=async()=>{requests++;return page};
 const preview=await previewPage(api,plan);
 assert.equal(requests,1);
 assert.equal(preview.label,'首屏样本');
 assert.equal(preview.marks.length,1);
 page.readable_fields=['id'];
 await assert.rejects(previewPage(api,plan),/不可读/);
});
test('同一私有点位草稿重取权限及实时点位，坐标绑定变化不展示旧图',async()=>{
 const personal={type:'station',key:'id',x:'lon',y:'lat'};
 const row={personal,mine:true,revision:'unchanged'};
 const source={...personal,kind:'ontology',id:'s',name:'站点',display:{labels:{id:'编号',lon:'经度',lat:'纬度'}}};
 const graph=async()=>({sources:[source]});
 let lon=110;
 const read=async(_,plan)=>{
   assert.equal(plan.sources[0].type,personal.type);
   return {data:{sites:[{id:1,lon,lat:35}]}};
 };
 const first=await thumbnail(null,row,read,graph);
 lon=120;
 const second=await thumbnail(null,row,read,graph);
 assert.deepEqual(first.marks[0].g.coordinates,[110,35]);
 assert.deepEqual(second.marks[0].g.coordinates,[120,35]);
 await assert.rejects(thumbnail(null,row,read,async()=>({sources:[]})),/权限/);
 await assert.rejects(thumbnail(null,row,read,async()=>({sources:[{...source,x:'other'}]})),/坐标/);
});
test('地图详情按分析、分隔条、地图排列，窄屏分析靠左',async()=>{
 const files=await build({appId:'app-demo',agentId:'a'.repeat(36)});
 const panel=ext=>files.find(f=>f.path.endsWith('/panel.'+ext)).content;
 assert.match(panel('html'),/ref="dialogue"[\s\S]*class="chora-divider"[\s\S]*ref="canvas"/);
 assert.doesNotMatch(panel('css'),/\.map-first \.chora-(dialogue|divider)\s*\{[^}]*\border:/);
 assert.match(panel('css'),/\.is-map \.chora-dialogue\{position:absolute;inset:0 auto 0 0;/);
});

function fullscreenDocument(){
 const doc=new EventTarget();
 doc.fullscreenEnabled=true;
 doc.documentElement={async requestFullscreen(){doc.fullscreenElement=this;doc.dispatchEvent(new Event('fullscreenchange'))}};
 doc.exitFullscreen=async()=>{doc.fullscreenElement=null;doc.dispatchEvent(new Event('fullscreenchange'))};
 return doc;
}

test('独立地图使用实际浏览器状态，Esc、按钮和卸载均可退出',async()=>{
 const doc=fullscreenDocument(),states=[];
 const control=mapFullscreen(doc,(active,busy)=>states.push([active,busy]));
 await control.toggle();
 assert.equal(doc.fullscreenElement,doc.documentElement);
 assert.deepEqual(states.at(-1),[true,false]);
 await doc.exitFullscreen();
 assert.deepEqual(states.at(-1),[false,false]);
 await control.toggle();
 await control.toggle();
 assert.equal(doc.fullscreenElement,null);
 await control.toggle();
 const count=states.length;
 await control.dispose();
 assert.equal(doc.fullscreenElement,null);
 assert.equal(states.length,count);
});

test('浏览器禁止或拒绝全屏后可重试，不退出其他元素的全屏',async()=>{
 const doc=fullscreenDocument(),states=[];
 const control=mapFullscreen(doc,(active,busy)=>states.push([active,busy]));
 doc.fullscreenEnabled=false;
 await assert.rejects(control.toggle(),/全屏权限/);
 doc.fullscreenEnabled=true;
 const request=doc.documentElement.requestFullscreen;
 doc.documentElement.requestFullscreen=async()=>{throw Error('denied')};
 await assert.rejects(control.toggle(),/denied/);
 assert.deepEqual(states.at(-1),[false,false]);
 doc.documentElement.requestFullscreen=request;
 await control.toggle();
 assert.deepEqual(states.at(-1),[true,false]);
 const other={};
 doc.fullscreenElement=other;
 doc.dispatchEvent(new Event('fullscreenchange'));
 await control.dispose();
 assert.equal(doc.fullscreenElement,other);
});

test('全屏请求未完成时不重复触发，卸载后迟到的全屏会释放',async()=>{
 const doc=fullscreenDocument();
 let finish,calls=0;
 const request=doc.documentElement.requestFullscreen;
 doc.documentElement.requestFullscreen=async function(){
   calls++;
   await new Promise(resolve=>{finish=resolve});
   await request.call(this);
 };
 const control=mapFullscreen(doc,()=>{});
 const pending=control.toggle();
 await control.toggle();
 assert.equal(calls,1);
 await control.dispose();
 finish();
 await pending;
 assert.equal(doc.fullscreenElement,null);
});
