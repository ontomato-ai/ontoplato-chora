import test from 'node:test';
import assert from 'node:assert/strict';
import {interactionCandidate} from '../geo-agent/interactions.mjs';
const source={type:'wjreach_business',key:'id',x:'longitude',y:'latitude',name:'望京地铁站商业选址'};
const fields=['类别','名称','覆盖分析参数'].map((label,i)=>({label,type:'text',name:['category','name','reach_v1'][i]}));
const b={sources:[source,{...source,name:'望京地铁站',type:'metro'}],fields:{wjreach_business:fields,metro:fields.slice(0,2)}};
test('复杂制图中的明细字段不参与分组，较短的重叠来源名不抢占完整名称',()=>{
 for(const q of ['我想在望京地铁附近开咖啡店。用望京地铁站商业选址做张「望京咖啡店选址」地图，把办公楼和住宅都标出来，按类别画柱状图，点一下看数量和名称明细。',
 '帮我用「望京地铁站商业选址」画张叫「望京咖啡店选址」的点位地图，类别用不同颜色区分，加上数量统计、分类柱状图和名称明细。',
 '望京地铁站商业选址地图，明细里列名称，点柱状图按类别统计数量']){
   const c=interactionCandidate(q,b);
   assert.equal(c?.source?.type,source.type);
   assert.equal(c.field.name,'category');
   assert(c.create.nodes.some(n=>n.component==='ChoraTable'));
 }
});
test('双来源和双维度不可擅自决定',()=>{
 for(const q of ['望京地铁站商业选址和望京地铁站地图，按类别画柱状图，点选看名称明细','望京地铁站商业选址地图，按类别和名称画柱状图，点选看明细']){
   assert(!interactionCandidate(q,b)?.create);
 }
});
import {reachCommand} from './multi/reach.mjs';
import {appendCommand,readCommands} from '../applications/chora/command-rounds.mjs';
test('普通话半径、类别、交集和否定句',()=>{
 const data={names:['望京','阜通','望京南'],categories:['办公楼','住宅'],unit:'m'};
 const q={origins:['望京','阜通'],limit:800,category:'',part:'all'};
 assert.deepEqual(reachCommand(data,q,'对比阜通和望京南，半径放大到一千米，只留写字楼'),{origins:['阜通','望京南'],category:'办公楼',limit:1000,part:'all'});
 assert.equal(reachCommand(data,q,'只保留两站重合的小区').part,'shared');
 for(const t of ['先别改成五百米','改成五百米，只看咖啡馆','只看办公楼和住宅','比较800米和500米'])assert.equal(reachCommand(data,q,t),undefined);
});
test('修改记录按会话与智能体隔离，版本冲突重读，重复提交不重复写入',async()=>{
 let record,writes=0;
 const files={async readFile(){if(!record)throw {status:404};return {metadata:{mime:'application/json',revision:'v'},data:new Blob([record])}},
   async writeFile(path,text){if(!writes++)throw {status:412};record=text}};
 const a={source:'one.map',id:'1',text:'只看住宅',before:{},after:{},digest:'v'};
 await appendCommand(files,'one','geo',a);
 assert.equal((await appendCommand(files,'one','geo',a)).length,1);
 assert.equal((await appendCommand(files,'one','geo',{...a,id:'2'})).length,2);
 await assert.rejects(readCommands(files,'one','other'));
 await assert.rejects(appendCommand(files,'two','geo',a));
});
test('无修改记录不请求不存在的文件，目录分页或读取失败不能误判为空',async()=>{
 const files={async listFiles({prefix}){
   assert.equal(prefix,'chora-command-rounds-v1/');
   return {entries:[]};
 },async readFile(){throw Error('已尝试核实文件')}};
 assert.deepEqual(await readCommands(files,'one','geo'),{items:[]});
 files.listFiles=async()=>({entries:[],nextCursor:'next'});
 await assert.rejects(readCommands(files,'one','geo'),/已尝试核实文件/);
 files.listFiles=async()=>{throw Error('拒绝读取目录')};
 await assert.rejects(readCommands(files,'one','geo'),/拒绝读取目录/);
});
