import {maplibreBundle} from '../maplibre-build.mjs';
// Exercise the actual deck overlay with the row count of 望京单车往来.
import assert from 'node:assert/strict';
import {edgeLaunch} from './edge-test.mjs';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const {outputFiles}=await build({
 stdin:{resolveDir:process.cwd(),contents:`
   import {createApp,h,provide} from 'vue';
   import {MapCanvas} from './src/multi/map.mjs';
   import {contextKey,createState} from './src/multi/state.mjs';
   import {emptyPlan} from './src/multi/model.mjs';
   const p=emptyPlan();
   p.sources=[{id:'s',kind:'ontology',type:'test',x:'x',y:'y',key:'id'}];
   p.layers=[{id:'arc',type:'Arc',source:'s',map:'map',targetX:'u',targetY:'v',speed:1}];
   const state=createState(p,null,{workspace:true,readOnly:true});
   state.rows.s=Array.from({length:19949},(_,id)=>({id,x:116.3+(id%100)/1000,y:39.9+(id%101)/1000,
     u:116.45+(id%67)/1000,v:39.95+(id%71)/1000}));
   const app=createApp({setup(){
     provide(contextKey,state);
     return ()=>h(MapCanvas,{spec:state.p.maps[0]});
   }});
   app.mount('#app');
   window.dispose=()=>app.unmount();
 `},bundle:true,plugins:[maplibreBundle()],write:false,define:{'process.env.NODE_ENV':'"production"',global:'globalThis'},
 alias:{'@ontomato/sdk/panel':'./workbench/src/ports.mjs'},loader:{'.css':'text'},logLevel:'error'
});
const browser=await chromium.launch({...edgeLaunch,headless:false});
try{
 const page=await browser.newPage({deviceScaleFactor:2});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.name));
 await page.route('**/*',route=>route.abort());
 await page.setContent('<style>.ci-map{position:relative;display:flex;height:406px}.ci-map>.maplibregl-map{flex:1}</style><main class="chora-home"><div class="chora-content"><section class="chora-canvas"><div id="app" style="width:834px"></div></section></div><dialog class="chora-map-dialog"></dialog></main>');
 await page.addStyleTag({path:'node_modules/maplibre-gl/dist/maplibre-gl.css'});
 await page.evaluate(()=>{
   const stats=window.stats={draws:0,lost:0,pending:0,peak:0};
   document.addEventListener('webglcontextlost',()=>stats.lost++,true);
   const gl=WebGL2RenderingContext.prototype;
   const draw=gl.drawArraysInstanced;
   gl.drawArraysInstanced=function(...args){
     if(args[3]===19949)stats.draws++;
     return draw.apply(this,args);
   };
   const sync=gl.fenceSync,remove=gl.deleteSync;
   gl.fenceSync=function(...args){
     stats.peak=Math.max(stats.peak,++stats.pending);
     return sync.apply(this,args);
   };
   gl.deleteSync=function(...args){stats.pending--;return remove.apply(this,args)};
 });
 await page.addScriptTag({content:outputFiles[0].text});
 await page.locator('.maplibregl-canvas').waitFor({timeout:15000});
 const before=await page.evaluate(()=>window.stats.draws);
 await page.waitForTimeout(6000);
 const result=await page.evaluate(()=>window.stats);
 console.log({before,...result,errors});
 assert.equal(result.lost,0);
 assert.equal(result.peak,1);
 assert.ok(result.draws>before+1);
 for(const mode of ['stashed','modal']){
   await page.evaluate(mode=>{
     if(mode==='stashed')document.querySelector('section').classList.add('map-stashed');
     else document.querySelector('dialog').showModal();
   },mode);
   await page.waitForFunction(()=>window.stats.pending===0,null,{timeout:5000});
   await page.waitForTimeout(400);
   const idle=await page.evaluate(()=>window.stats.draws);
   await page.waitForTimeout(700);
   assert.equal(await page.evaluate(()=>window.stats.draws),idle,mode);
   await page.evaluate(()=>{
     document.querySelector('section').classList.remove('map-stashed');
     document.querySelector('dialog').close();
   });
   await page.waitForFunction(n=>window.stats.draws>n+1,idle,{timeout:5000});
   console.log(mode,'paused and resumed');
 }
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.waitForTimeout(500);
 await page.waitForFunction(()=>matchMedia('(prefers-reduced-motion: reduce)').matches&&window.stats.pending===0,null,{timeout:5000});
 const paused=await page.evaluate(()=>window.stats.draws);
 await page.waitForTimeout(500);
 assert.equal(await page.evaluate(()=>window.stats.draws),paused);
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.waitForFunction(n=>window.stats.draws>n+1,paused,{timeout:5000});
 await page.evaluate(()=>window.dispose());
 assert.equal(await page.evaluate(()=>window.stats.pending),0);
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
