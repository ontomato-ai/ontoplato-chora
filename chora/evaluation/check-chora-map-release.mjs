import {maplibreBundle} from '../maplibre-build.mjs';
// From chora. Exercise the real read-only MapCanvas without a tile service.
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
    p.layers=[{id:'points',type:'H3',source:'s',map:'map',color:'#dc2615',radius:9}];
    const state=createState(p,null,{workspace:true,readOnly:window.readOnly});
    state.rows.s=[{id:1,x:116,y:40},{id:2,x:116.01,y:40.01}];
    const app=createApp({setup(){
      provide(contextKey,state);
      return ()=>h(MapCanvas,{spec:state.p.maps[0]});
    }});
    app.mount('#app');
    window.edit=value=>state.edit.value=value;
    window.pan=()=>state.runtime.get('map').sync({center:[116.005,40],zoom:13},true);
    window.dispose=()=>app.unmount();
    window.camera=()=>state.runtime.get('map')?.camera();
  `},bundle:true,plugins:[maplibreBundle()],write:false,define:{'process.env.NODE_ENV':'"production"',global:'globalThis'},
  alias:{'@ontomato/sdk/panel':'./workbench/src/ports.mjs'},loader:{'.css':'text'},logLevel:'error'
});
const browser=await chromium.launch({...edgeLaunch,args:['--enable-unsafe-swiftshader']});
try{
  for(const [readOnly,interrupt] of [[true,false],[false,false],[true,true]]){
    const page=await browser.newPage({deviceScaleFactor:2});
    const faults=[];
    page.on('pageerror',e=>faults.push(e.message));
    page.on('console',m=>{
      if(/uniform block reflection failed|too many active WebGL|shader error/i.test(m.text()))faults.push(m.text());
    });
    await page.route('**/*',route=>route.abort());
    await page.setContent('<style>.ci-map{position:relative;display:flex;height:406px}.ci-map>.maplibregl-map{flex:1}</style><main class="chora-content"><section class="chora-canvas"><div id="app" style="width:802px"></div></section></main>');
    await page.addStyleTag({path:'node_modules/maplibre-gl/dist/maplibre-gl.css'});
    await page.evaluate(()=>{
      window.contexts=new Set();
      const original=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        const gl=original.call(this,type,...args);
        if(type==='webgl2'&&gl){
          window.contexts.add(gl);
          if(window.interrupt&&this.id==='deckgl-overlay'){
            window.interrupt=false;
            queueMicrotask(()=>window.dispose());
          }
        }
        return gl;
      };
    });
    await page.evaluate(flags=>{Object.assign(window,flags)},{readOnly,interrupt});
    await page.addScriptTag({content:outputFiles[0].text});
    const show=async()=>{
      await page.locator('.maplibregl-canvas').waitFor({timeout:10000});
      await page.waitForFunction(()=>window.camera()&&window.contexts.size>=2,null,{timeout:5000});
    };
    const released=()=>page.waitForFunction(()=>[...window.contexts].every(gl=>gl.isContextLost()),null,{timeout:3000});
    if(interrupt){
      await page.waitForFunction(()=>!window.interrupt&&window.contexts.size>=2,null,{timeout:5000});
      await released();
      assert.deepEqual(faults,[]);
      console.log('Interrupted overlay initialization released');
      await page.close();
      continue;
    }
    await show();
    await page.evaluate(()=>window.pan());
    const view=await page.evaluate(()=>window.camera());
    for(let i=0;i<3;i++){
      assert.equal(await page.evaluate(()=>[...window.contexts].filter(gl=>!gl.isContextLost()).length),2);
      await page.evaluate(()=>{
        document.querySelector('section').classList.add('map-stashed');
        document.querySelector('main').insertAdjacentHTML('afterbegin','<div class="chora-directory"></div>');
      });
      await released();
      assert.equal(await page.locator('.mx-canvas canvas').count(),0);
      await page.evaluate(()=>{
        document.querySelector('.chora-directory').remove();
        document.querySelector('section').classList.remove('map-stashed');
      });
      await show();
      assert.deepEqual(await page.evaluate(()=>window.camera()),view);
      assert.equal(await page.locator('[role=alert]').count(),0);
    }
    if(!readOnly){
      await page.evaluate(()=>{
        window.edit(true);
        document.querySelector('section').classList.add('map-stashed');
        document.querySelector('main').insertAdjacentHTML('afterbegin','<div class="chora-directory"></div>');
      });
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(true))));
      assert.equal(await page.locator('.mx-canvas canvas').count(),2);
      assert.deepEqual(await page.evaluate(()=>window.camera()),view);
    }
    await page.evaluate(()=>window.dispose());
    await released();
    assert.deepEqual(faults,[]);
    console.log('H3, camera restoration and WebGL disposal OK',await page.evaluate(()=>window.contexts.size));
    await page.close();
  }
}finally{await browser.close()}
