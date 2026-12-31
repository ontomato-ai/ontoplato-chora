import {maplibreBundle} from '../maplibre-build.mjs';
// From chora. Exercise the real read-only MapCanvas without a tile service.
import assert from 'node:assert/strict';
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
    p.layers=[{id:'points',type:'Point',source:'s',map:'map',color:'#dc2615',radius:9}];
    const state=createState(p,null,{workspace:true,readOnly:true});
    state.rows.s=[{id:1,x:116,y:40},{id:2,x:116.01,y:40.01}];
    const app=createApp({setup(){
      provide(contextKey,state);
      return ()=>h(MapCanvas,{spec:state.p.maps[0]});
    }});
    app.mount('#app');
    window.dispose=()=>app.unmount();
    window.camera=()=>state.runtime.get('map')?.camera();
  `},bundle:true,plugins:[maplibreBundle()],write:false,define:{'process.env.NODE_ENV':'"production"',global:'globalThis'},
  alias:{'@ontomato/sdk/panel':'./workbench/src/ports.mjs'},loader:{'.css':'text'},logLevel:'error'
});
const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
try{
  for(const deviceScaleFactor of [1,2]){
    const page=await browser.newPage({deviceScaleFactor});
    const faults=[];
    page.on('pageerror',err=>faults.push(err.message));
    await page.route('**/*',route=>route.abort());
    await page.setContent('<style>.ci-map{position:relative;display:flex;height:406px}.ci-map>.maplibregl-map{flex:1}</style><div id="app" style="width:802px"></div>');
    await page.addStyleTag({path:'node_modules/maplibre-gl/dist/maplibre-gl.css'});
    await page.addScriptTag({content:outputFiles[0].text});
    assert.deepEqual(faults,[]);
    await page.waitForFunction(()=>document.querySelectorAll('.mx-canvas canvas').length===2,null,{timeout:5000});
    const root=page.locator('.maplibregl-map');
    assert.equal(await root.isVisible(),false);
    await page.evaluate(()=>document.querySelector('.mx-canvas').style.height='530px');
    await page.waitForFunction(()=>document.querySelector('.maplibregl-canvas').clientHeight===530);
    await root.locator('canvas').last().evaluate(canvas=>{canvas.parentElement.style.height='532px'});
    await root.waitFor({state:'visible',timeout:7000});
    const sizes=await root.locator('canvas').evaluateAll(nodes=>nodes.map(c=>[c.width,c.height]));
    assert.deepEqual(sizes,Array(2).fill([802*deviceScaleFactor,530*deviceScaleFactor]));
    const camera=await page.evaluate(()=>window.camera());
    assert.ok(camera.zoom>0);
    await page.waitForTimeout(600);
    assert.deepEqual(await page.evaluate(()=>window.camera()),camera);
    assert.equal(await page.locator('[role=alert]').count(),0);
    await page.evaluate(()=>window.dispose());
    assert.deepEqual(faults,[]);
    console.log('offline first frame OK',deviceScaleFactor,sizes);
    await page.close();
  }
}finally{await browser.close()}
