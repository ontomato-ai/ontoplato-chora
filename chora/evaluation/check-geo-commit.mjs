// Run from chora with the same tsx loader as portable/check.mjs.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pageContextLine} from '../../OntoPlato/ontomato/packages/contracts/src/page-context.ts';
import {exercise} from './geo-harness.mjs';

const [current,previous]=process.argv.slice(2);
const version='00000000-1111-4222-8333-444444444444',sourceRef='draft-'+'a'.repeat(32);
const prompts={page:({label,url})=>'当前页面：'+label+'（'+url+'）',state:s=>'页面状态：'+s};
const state={sourceRef,proposal:null,editorState:JSON.stringify({version,title:'望京商圈',active:'points',dirty:true,layers:[],charts:[]})};
const page={label:'地理可视化',url:'/applications/app-example/map?sourceRef='+sourceRef,selection:[],state};
const suffixes={plain:'',pageAndState:'\n\n'+pageContextLine(page,prompts,true),stateOnly:'\n\n'+pageContextLine(page,prompts,false)};
const cases=[['请保存当前地图','save'],['保存并发布到地理可视化','geo'],['发布到仪表盘','dashboard']];

async function replay(folder,baseline){
 return exercise(folder,()=>{throw Error('不应读取或写入其他接口')},async({runInTurn,received,dir})=>{
   const skill=(await readFile(dir+'/SKILL.md','utf8')).match(/一句话应用 v([\d.]+)/)[1];
   const rows=[];
   const added=[['保存应用','dashboard'],['把当前地图保存为应用','dashboard'],['不要保存应用','refused'],['保存应用怎么样？','refused']];
   for(const [text,expected] of [...cases,...added]){
     const row={skill,text};
     for(const [mode,suffix] of Object.entries(suffixes)){
       try{
         const reply=await runInTurn(text+suffix,'commit',version);
         row[mode]=JSON.parse(reply.state.proposal).action;
       }catch(e){
         assert.match(e.message,/发布|保存/);
         row[mode]='refused';
       }
       if(!baseline)assert.equal(row[mode],text==='发布到仪表盘'?'native':expected);
       else if(mode==='plain'&&cases.some(([q])=>text===q))assert.equal(row[mode],text==='发布到仪表盘'&&skill.startsWith('7.1.')?'native':expected);
     }
     rows.push(row);
   }
   assert.deepEqual(received,[]);
   return rows;
 });
}
console.log(JSON.stringify([...previous?await replay(previous,true):[],...await replay(current,false)],null,2));
