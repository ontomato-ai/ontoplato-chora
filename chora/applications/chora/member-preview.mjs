import {design,verifyDesign} from '../../geo-agent/design.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';
import {readPreview} from './preview-runtime.mjs';
import {atlas,fit,pointOverview} from './reading-map.mjs';
import {visualPlan,linkedPlan} from './explore-thumbnail.mjs';
import {previewOrder} from '../../src/multi/layer-order.mjs';
import {previewFrame,paintFrame} from './preview-frame.mjs';
import {grouped,renderSymbol} from './reading-widgets.mjs';

// Rebuild from the platform-filtered rows. No shared image, storage or row cache.
export async function memberPreview(first,api,signal,review){
 const {version,config,facts,question,continuationOf,grouping}=first.result;
 if(continuationOf||typeof grouping==='boolean')return;
 signal.throwIfAborted();
 const item=await readPreview(api,reader=>design(reader,config,question,signal));
 verifyDesign(facts,item.facts,version);
 const plan=linkedPlan(visualPlan(previewOrder(item.plan),item.data,config),item.data);
 const scene=pointOverview({plan,data:item.data});
 if(!scene)return;
 const [image,current]=await Promise.all([draw(scene,signal),review()]);
 signal.throwIfAborted();
 verifyMember(first,current);
 return {image,title:scene.title,member:true,owner:current.owner,ref:current.ref,artifact:current.result.f.id};
}
export function verifyMember(first,current){
 if(!current?.layout||!first.owner||!first.ref||first.ref!==current.ref||
   !sameConfig(first.owner,current.owner)||!sameConfig(first.layout,current.layout))
   throw Error('预览身份、来源或版本已变化');
}

function draw(scene,signal){
 const {layers}=scene;
 const frame=previewFrame(scene);
 const canvas=document.createElement('canvas');
 canvas.width=frame.width;canvas.height=frame.height;
 const ctx=canvas.getContext('2d'),{x,y,w,h}=frame.map;
 const camera=fit(layers,w,h),z=Math.log2(camera.scale/512);
 return new Promise((resolve,reject)=>{
   const base=atlas(paint);
   function stop(){base.dispose();signal.removeEventListener('abort',abort)}
   function abort(){stop();reject(signal.reason)}
   function paint(){
     try{
       ctx.save();ctx.translate(x,y);
       const state=base.draw(ctx,camera,w,h);
       ctx.restore();
       if(state==='概览加载中')return;
       if(state!=='自然地球概览')throw Error('概览底图不可用');
       ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();ctx.strokeStyle='#fff';
       for(const {layer,points} of layers){
         for(const pt of grouped(layer,points,z))
           renderSymbol(ctx,pt,layer,w/2+(pt.x-camera.x)*camera.scale,h/2+(pt.y-camera.y)*camera.scale,z,false);
       }
       ctx.restore();
       paintFrame(ctx,frame,scene);
       resolve(canvas.toDataURL('image/png'));
     }catch(error){reject(error)}
     stop();
   }
   signal.addEventListener('abort',abort,{once:true});
   if(signal.aborted)abort();else paint();
 });
}
