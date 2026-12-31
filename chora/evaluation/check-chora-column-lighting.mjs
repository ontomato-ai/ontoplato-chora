import {maplibreBundle} from '../maplibre-build.mjs';
// Run from chora. Compare native and adapted shaders on separate devices.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
 import {Deck} from '@deck.gl/core';
 import {ColumnLayer} from '@deck.gl/layers';
 import {LitColumnLayer} from './src/multi/column-lighting.mjs';
 const Layer=window.nativeLayer?ColumnLayer:LitColumnLayer;
 const deck=new Deck({
   parent:document.body,width:512,height:420,useDevicePixels:false,
   initialViewState:{longitude:116,latitude:40,zoom:14,pitch:50,bearing:23},
   layers:[new Layer({id:'columns',data:[[116,40],[116.002,40],[115.998,40]],
     radius:55,getPosition:p=>p,getElevation:(_,info)=>100+info.index*80,
     getFillColor:[148,122,65],diskResolution:20,material:window.material})],
   onError:e=>{throw e},
   onAfterRender:({gl})=>{
     const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
     gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
     const colors=new Set();
     for(let i=0;i<pixels.length;i+=4)if(pixels[i+3])colors.add(pixels[i]);
     if(colors.size)window.frame={colors:colors.size,image:gl.canvas.toDataURL()};
   }
 });
 window.closeDeck=()=>deck.finalize();
`},bundle:true,plugins:[maplibreBundle()],write:false,define:{'process.env.NODE_ENV':'"production"',global:'globalThis'}});
const browser=await chromium.launch({channel:'msedge'});
async function render(nativeLayer,material){
 const page=await browser.newPage();
 const issues=[];
 page.on('pageerror',e=>issues.push(e.message));
 page.on('console',m=>{
   if(m.type()==='error'||/uniform block reflection failed/i.test(m.text()))issues.push(m.text());
 });
 try{
   await page.evaluate(flags=>{Object.assign(window,flags)},{nativeLayer,material});
   await page.addScriptTag({content:outputFiles[0].text});
   await page.waitForFunction(()=>window.frame,null,{timeout:10000});
   const frame=await page.evaluate(()=>window.frame);
   await page.evaluate(()=>window.closeDeck());
   if(!nativeLayer)assert.deepEqual(issues,[]);
   console.log(nativeLayer?'native':'adapted',frame.colors,'red levels',issues.length,'diagnostics');
   return frame;
 }finally{if(issues.length)console.log(issues.map(e=>e.slice(0,640)));await page.close()}
}
try{
 for(const material of [true,{ambient:0.25,diffuse:0.8,shininess:18,specularColor:[90,75,42]},false]){
   const a=await render(true,material),b=await render(false,material);
   if(material)assert(a.colors>1);
   assert(a.image===b.image,'Column pixels changed');
 }
}finally{await browser.close()}
