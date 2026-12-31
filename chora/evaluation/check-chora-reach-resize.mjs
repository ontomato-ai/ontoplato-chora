import {maplibreBundle} from '../maplibre-build.mjs';
// Run from chora. Real MapLibre and deck.gl rendering, no remote tiles.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    import {createApp,h} from 'vue';
    import {ReachAnalysis} from './src/multi/reach-view.mjs';
    import * as lib from 'maplibre-gl';
    const fit=lib.Map.prototype.fitBounds;
    window.fits=0;
    lib.Map.prototype.fitBounds=function(...args){window.moving=()=>this.isMoving();window.fits++;return fit.apply(this,args)};
    const line=[[116,40],[116.01,40]];
    const sites=line.map(([x,y],i)=>['站'+i,x,y,0,line]);
    const source={id:'x',kind:'ontology',x:'x',y:'y',key:'id'};
    window.mount=unit=>{
      const rows=[{id:1,x:116.01,y:40,name:'设施',category:'测试',cost_0:5,cost_1:5,
        reach_v1:JSON.stringify([1,unit,sites,[]])}];
      source.display={labels:rows[0]};
      const state={p:{sources:[source],layers:[{id:'l',map:'m',type:'Point',source:'x'}]},
        runtime:new Map(),views:{value:{l:{rows}}},loading:{},errors:{},adapters:{}};
      const app=createApp({render:()=>h(ReachAnalysis,{state})});
      app.mount('#app');
      window.camera=()=>state.runtime.get('m')?.camera();
      window.dispose=()=>app.unmount();
    };
  `},bundle:true,plugins:[maplibreBundle()],write:false,define:{'process.env.NODE_ENV':'"production"'},logLevel:'error'
});
const browser=await chromium.launch({channel:process.env.CHORA_BROWSER??'chrome',args:['--enable-unsafe-swiftshader']});
try{
  for(const unit of ['min','m'])for(const deviceScaleFactor of [1,1.25,2]){
    const page=await browser.newPage({deviceScaleFactor,viewport:{width:1163,height:944}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.name));
    await page.route('**/*',route=>route.abort());
    await page.setContent('<div hidden id="app"></div>');
    await page.addStyleTag({path:'node_modules/maplibre-gl/dist/maplibre-gl.css'});
    await page.addScriptTag({content:outputFiles[0].text});
    await page.evaluate(unit=>window.mount(unit),unit);
    assert.equal(await page.evaluate(()=>window.fits),0);
    await page.evaluate(()=>{
      window.firstVisible=new Promise(resolve=>{
        function sample(){
          const host=document.querySelector('.rx-map>div');
          if(!host||getComputedStyle(host).visibility!=='visible'||!host.clientWidth)return requestAnimationFrame(sample);
          resolve({fits:window.fits,camera:window.camera(),sizes:[...host.querySelectorAll('canvas')].map(c=>[c.width,c.height])});
        }
        requestAnimationFrame(sample);
      });
      document.querySelector('#app').hidden=false;
    });
    await page.waitForFunction(()=>window.camera()&&document.querySelectorAll('.rx-map canvas').length===2);
    await page.locator('.rx-map .maplibregl-canvas').waitFor({state:'visible',timeout:8000});
    const first=await page.evaluate(()=>window.firstVisible);
    assert.equal(first.fits,1);
    assert.equal(first.sizes.length,2);
    assert.ok(first.sizes[0].every((n,i)=>n>0&&Math.abs(n-first.sizes[1][i])<=1));
    assert.deepEqual(first.camera,await page.evaluate(()=>window.camera()));
    const zoom=await page.evaluate(()=>window.camera().zoom);
    await page.getByRole('button',{name:'Zoom in'}).click();
    await page.waitForFunction(z=>!window.moving()&&window.camera().zoom>=z+0.999,zoom);
    const camera=await page.evaluate(()=>window.camera());
    for(const width of [1164,1163,760,1163]){
      await page.setViewportSize({width,height:944});
      await page.waitForFunction(()=>{const c=document.querySelector('.maplibregl-canvas');
        return c.clientWidth===c.closest('.rx-map').clientWidth});
      assert.deepEqual(await page.evaluate(()=>window.camera()),camera);
    }
    await page.locator('.rx-table button').first().click();
    assert.equal(await page.evaluate(()=>window.fits),1);
    await page.getByRole('button',{name:unit==='min'?'10分钟':'500米',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.fits),2);
    await page.getByRole('button',{name:'重置',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.fits),3);
    await page.evaluate(()=>window.dispose());
    assert.equal(await page.locator('.rx-map canvas').count(),0);
    assert.deepEqual(errors,[]);
    console.log(unit,deviceScaleFactor,first.sizes,'hidden mount, resize, zoom, focus, threshold, reset, unmount OK');
    await page.close();
  }
}finally{await browser.close()}
