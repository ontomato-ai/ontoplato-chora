import {createApp,h} from 'vue';
import {exploreCard} from './applications/chora/explore-card.mjs';
import {healthView} from './applications/chora/health-view.mjs';
import {design} from './geo-agent/design.mjs';
import {digest} from './portable/protocol.mjs';
window.ready=(async()=>{
 const appId='app-demo',message={sessionId:'test',runId:'round'},owner={id:'1',domainId:'2'};
 const rows=[{id:1,longitude:113,latitude:35},{id:2,longitude:114,latitude:36}];
 const stamp=new Date().toISOString();
 for(const row of rows)Object.assign(row,{batch:stamp,when:stamp});
 const config=[{type:'station',view:{component:'ChoraPointLayer',live:'batch',observed:'when'},widgets:[]}],question='展示实时站点地图';
 const attrs=Object.keys(rows[0]).map((name,i)=>({name,primaryKey:i===0,attrDesc:name,type:i>2?'varchar':i?'double':'int'}));
 const stats=window.stats={rows:0,run:0,list:0,image:0};
 let wait;
 window.hold=()=>{wait=new Promise(resolve=>window.release=resolve)};
 window.hold();
 let text,file;
 async function api(path){
   if(path.endsWith('/getCur'))return {data:owner};
   if(path.endsWith('/overview'))return {classes:[{name:'station',description:'站点'}]};
   if(path.endsWith('/schema'))return {data:{classes:[{className:'station',classDesc:'站点',attrs}]}};
   if(path.endsWith('getWholeClassDataByPage')){
     if(text){stats.rows++;await wait}
     return {data:rows,total_page:1,total_count:2,cur_page:1,readable_fields:Object.keys(rows[0])};
   }
   if(path.endsWith('/getEffectivePermissions'))return {data:{effectiveDataPermission:{fullData:!window.deny,requiredRowPermissions:{}}}};
   if(path.endsWith('/runs/round')){
     stats.run++;
     return {run:{sessionId:'test',id:'round',status:'stopped',stopReason:'stop'},artifacts:[file],
       messages:[{runId:'round',message:{role:'user',content:question}}]};
   }
   if(path.endsWith('/content'))return text;
   if(path.includes('product-projections?'))return {items:[]};
   if(path.endsWith('purpose=navigation'))return {data:[]};
   if(path.endsWith('/catalogue/app-demo'))return {data:{id:appId,panelUses:[{id:'workbench',panelId:'chora-spatial-workbench',path:'/applications/app-demo/workbench'}]}};
   if(path.endsWith('/triggers'))return {tasks:[{id:'sync',title:'站点定时采集',enabled:true,status:'PUBLISHED',triggerSource:{kind:'schedule'},targetKind:'action',creatorId:'1',executorId:'1',frequency:{kind:'interval',unit:'minute',every:1}}]};
   if(path.endsWith('/runs?limit=30'))return {runs:[{taskId:'sync',trigger:'schedule',scheduledAt:new Date().toISOString(),status:'failed',error:'feed/v1 FeedReadTimeout attempts=3 elapsedMs=31000'}]};
   throw Error('Unexpected fixture route '+path);
 }
 const {facts}=await design(api,config,question,new AbortController().signal);
 text=JSON.stringify({version:3,config,facts});
 file={...message,id:'artifact',path:'outputs/chora-explore-'+'aaaaaaaa-aaa'+'a'.repeat(24)+'.json',sha256:await digest(text)};
 const files={listFiles:async()=>{stats.list++;return {entries:[]}}};
 const canvas=document.createElement('canvas');
 canvas.width=720;canvas.height=500;
 const ctx=canvas.getContext('2d');
 ctx.fillStyle='#ebf1eb';ctx.fillRect(0,0,720,500);
 ctx.strokeStyle='#b1d7e5';ctx.lineWidth=42;
 ctx.beginPath();ctx.moveTo(100,510);ctx.bezierCurveTo(70,230,570,420,630,-10);ctx.stroke();
 ctx.fillStyle='#215396';ctx.font='22px sans-serif';ctx.fillText('站点分布 · 本地测试数据',28,45);
 for(const [x,y,label] of [[200,270,'A'],[464,182,'B']]){
   ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2);ctx.fill();ctx.fillText(label,x+18,y+8);
 }
 const images={getRound:async()=>{stats.image++;return {image:canvas.toDataURL()}}};
 const Card=exploreCard(()=>api,new AbortController().signal,'',files,appId,images);
 const Health=healthView(()=>api,files,()=>{throw Error('unexpected notice')});
 createApp({render:()=>h('main',{class:'chora-content',style:'display:flex;height:630px;font:15px system-ui;--paper:white;--ink:#14324a;--rule:#ddd'},[
   h('div',{class:'chora-dialogue',style:'width:320px'},[h(Health),h(Card,{message})])
 ])}).mount('#app');
})();
