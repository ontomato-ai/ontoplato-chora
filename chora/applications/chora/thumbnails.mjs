import {pointPlan,pointSources} from './start-map.mjs';
import {completeImage,isScreenshot,layoutVersion} from './directory-image-store.mjs';
import {h,ref,defineComponent,onBeforeUnmount,watch} from 'vue';
import {shape,scoped,tiles} from '../../src/multi/model.mjs';
import {projectColumns} from '../../src/multi/source-columns.mjs';
import {portablePlan,viewerId,identity,bindings} from '../../portable/protocol.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';

// Draw a compact extent overview, using the viewer's rows and the map's initial filters.
export function geometryPreview(plan,data){
 const layers=plan.layers.filter(layer=>layer.visible!==false&&!tiles(layer.type));
 const views=scoped(plan,projectColumns(plan,data),[]);
 const marks=[];
 for(const layer of layers){
   const source=plan.sources.find(s=>s.id===layer.source);
   const color=/^#[\da-f]{6}$/i.test(layer.color)?layer.color:'#0869ed';
   for(const row of views[layer.id]?.rows??[]){
     const g=shape(row,source);
     if(g)marks.push({g,color});
   }
 }
 return marks;
}
export async function thumbnail(api,row,read,readGraph){
 if(row.personal){
   const source=pointSources(await readGraph(api)).find(s=>['type','key','x','y'].every(k=>s[k]===row.personal[k]));
   if(!source)throw Error('草稿的数据权限或坐标字段已变化，请检查数据来源。');
   const plan=pointPlan(source,null);
   const {data}=await read(api,plan);
   return {snapshot:{plan,data},marks:geometryPreview(plan,data),label:''};
 }
 const id=row.board?'chora-board-'+row.key:row.kind==='草稿'?'chora-edit-'+row.key:'chora-map-'+row.key+'-live';
 const [{projection:p},owner]=await Promise.all([api('/api/product-projections/'+id),identity(api)]);
 if(p?.id!==id||p.revision!==row.revision||p.componentId!==viewerId||
   String(p.domainId)!==owner.domainId||
   (String(p.ownerId)!==owner.id&&(row.mine||row.kind!=='共享给我'||row.ref!=='live-'+row.key||row.board)))throw Error('请刷新目录核对地图版本');
 const plan=portablePlan(JSON.parse(p.config.definition));
 if(!sameConfig(p.data,bindings(plan)))throw Error('地图数据绑定已变化');
 if(read&&(plan.nodes.length||plan.analysisRecipe||plan.freeBoard)){
   const {data}=await read(api,plan);
   return {snapshot:{plan,data},marks:[],label:''};
 }
 return previewPage(api,plan);
}
// One page per source, independent of full map analysis and editor data.
export async function previewPage(api,view){
 const plan=view.analysisRecipe?.base??view;
 const data={};
 let partial=false;
 for(const s of plan.sources){
   if(s.kind!=='ontology')throw Error('仅预览可读的本体图层');
   const pagecount=s.geometry?50:500;
   const raw=await api('/api/data-query/data/getWholeClassDataByPage',{method:'POST',
     body:{classname:s.type,pagenum:1,pagecount}});
   const page=Array.isArray(raw.data)?raw:raw.data;
   if(!Array.isArray(page?.data)||page.cur_page!==1||!Number.isSafeInteger(page.total_count)||
     !Array.isArray(page.readable_fields)||page.data.length>pagecount)throw Error('无法确认预览范围');
   const fields=page.readable_fields;
   if([s.key,s.geometry,s.x,s.y].some(k=>k&&!fields.includes(k)))throw Error('预览字段不可读');
   data[s.id]=page.data.map(r=>Object.fromEntries(fields.filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]])));
   partial||=page.data.length<page.total_count;
 }
 if(partial&&plan.maps.some(m=>m.focus))throw Error('需在完整地图中核对范围');
 return {snapshot:{plan,data},marks:geometryPreview(plan,data),label:[view.analysisRecipe?'底图':'',partial?'首屏样本':''].filter(Boolean).join(' · ')};
}
export function draw(canvas,marks,width=canvas.width){
 const ctx=canvas.getContext('2d');
 const {height}=canvas;
 const paths=[];
 let west=Infinity,east=-Infinity,north=-Infinity,south=Infinity;
 function path(points,color,dots,fill){
   const line=points.map(([lon,lat])=>{
     const x=lon*Math.PI/180,y=Math.asinh(Math.tan(Math.max(-85.051129,Math.min(85.051129,lat))*Math.PI/180));
     west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y);
     return [x,y];
   });
   paths.push({line,color,dots,fill});
 }
 for(const {g,color} of marks){
   const c=g.coordinates;
   if(g.type==='Point'||g.type==='MultiPoint')path(g.type==='Point'?[c]:c,color,true,false);
   else if(g.type==='LineString')path(c,color,false,false);
   else for(const line of g.type==='MultiPolygon'?c.flat():c)path(line,color,false,g.type!=='MultiLineString');
 }
 const scale=Math.min((width-40)/(east-west||Number.EPSILON),(height-40)/(north-south||Number.EPSILON));
 ctx.lineWidth=2;
 for(const {line,color,dots,fill} of paths){
   ctx.fillStyle=ctx.strokeStyle=color;ctx.beginPath();
   for(const [lon,lat] of line){
     const x=width/2+(lon-(west+east)/2)*scale,y=height/2-(lat-(north+south)/2)*scale;
     if(dots){const r=marks.length>300?2.6:5;ctx.moveTo(x+r,y);ctx.arc(x,y,r,0,2*Math.PI)}
     else ctx.lineTo(x,y);
   }
   if(dots||fill){ctx.globalAlpha=dots?0.77:0.16;ctx.fill();ctx.globalAlpha=1}
   if(!dots)ctx.stroke();
 }
}
export function directoryImage({marks,label},revision){
 if(!marks.length)return null;
 const canvas=document.createElement('canvas');
 canvas.width=640;canvas.height=232;
 try{
   draw(canvas,marks);
   return {revision,image:canvas.toDataURL('image/png'),label};
 }finally{canvas.width=0;canvas.height=0}
}
export function savedDirectoryImage(plan,data,revision){
 const base=plan.analysisRecipe?.base??plan;
 return directoryImage({marks:geometryPreview(base,data),label:plan.analysisRecipe?'底图':''},revision);
}
// Only the current page of cards starts work. Revisions never reuse older images.
export function previews(load,recent,files,screenshot,capacity){
 let queue=Promise.resolve();
 function remember(ref,result){
   recent.delete(ref);
   recent.set(ref,result);
   if(recent.size>capacity)recent.delete(recent.keys().next().value);
 }
 return defineComponent({props:['row','show','open'],setup(props){
   const empty=ref(false),image=ref(''),status=ref(''),busy=ref(false);
   let controller;
   const cancel=()=>controller?.abort();
   function show(result){
     image.value=result?.image??'';
     status.value=result?.label??'';
   }
   watch([()=>props.row.ref,()=>props.row.revision,()=>props.show],([ref,revision,visible],_,onCleanup)=>{
     onCleanup(cancel);
     show(null);empty.value=false;
     if(!visible)return;
     const item=recent.get(ref);
     if(!props.row.personal&&props.row.mine&&item?.revision===revision&&completeImage(item))show(item);
     else if(props.row.mine)void run();
   },{immediate:true});
   onBeforeUnmount(cancel);
   async function read(row){
     if(row.personal||!row.mine||!files)return null;
     try{return await files.get(row.ref,row.revision)}
     catch(error){console.warn('地图目录缩略图读取失败。',error.status??error.name);return null}
   }
   async function generate(row,signal,prior){
     const job=queue.then(async()=>{
       if(signal.aborted)return null;
       const preview=await load(row,signal);
       if(signal.aborted)return null;
       if(!preview.snapshot.plan.freeBoard&&!preview.marks.length&&!preview.snapshot.plan.nodes.length&&!preview.snapshot.plan.analysisRecipe)return prior;
       let result;
       try{
         const image=await screenshot(preview.snapshot,signal,row);
         result={image,layoutVersion,label:preview.label,revision:row.revision};
       }catch(error){
         if(signal.aborted)return null;
         console.warn('地图截图不可用，显示图层分布。',error.name);
         return prior??directoryImage(preview,row.revision);
       }
       if(signal.aborted)return null;
       if(row.personal||!result||!row.mine||!files)return result;
       try{return await files.put(row.ref,result)}
       catch(error){console.warn('地图目录缩略图保存失败。',error.status??error.name);return result}
     });
     queue=job.catch(()=>null);
     return job;
   }
   async function run(){
     if(busy.value&&!controller?.signal.aborted)return;
     const row=props.row;
     const task=new AbortController();
     controller=task;busy.value=true;status.value='';
     try{
       const prior=await read(row);
       if(task.signal.aborted)return;
       let result=prior;
       if(!completeImage(prior)){
         if(prior)show(prior);
         try{result=await generate(row,task.signal,prior)}
         catch(error){
           if(!prior||error.status===403||error.status===401)throw error;
           console.warn('无法更新目录截图，保留同版图层分布。',error.status??error.name);
           result=prior;
         }
       }
       if(task.signal.aborted)return;
       if(!result){empty.value=true;status.value='暂无空间图形';return}
       if(!isScreenshot(result))result={...result,label:['仅图层分布',result.label].filter(Boolean).join(' · ')};
       if(row.mine&&!row.personal)remember(row.ref,result);
       show(result);
     }catch(e){
       if(!task.signal.aborted){show(null);status.value=[401,403].includes(e.status)?'无预览权限':'预览不可用，请打开地图核对'}
     }finally{
       if(controller===task){controller=null;busy.value=false}
     }
   }
   return ()=>h('div',{class:['chora-thumb',{ready:!!image.value}],'aria-busy':busy.value},[
     image.value?h(props.open?'button':'a',props.open?{type:'button',class:'chora-point-open',onClick:props.open}:{href:'#'+props.row.href},h('img',{src:image.value,decoding:'async',title:props.row.title,alt:props.row.title+' 地图预览'})):null,
     status.value||busy.value?h('span',{role:'status',class:{sample:!!image.value}},busy.value?'正在加载地图预览…':status.value):null,
     image.value||empty.value?null:h('button',{type:'button',onClick:busy.value?cancel:run},
       busy.value?'取消':status.value?'重试':'加载缩略图')
   ]);
 }});
}
