import {defineComponent,h,ref,shallowRef,watch,computed,onMounted,onBeforeUnmount} from 'vue';
import {shape} from '../multi/model.mjs';
import {encodeSteps,exportRecipe,importRecipe,operations,readFileText,remoteOps,suggest} from './definition.mjs';
import {executeAnalysis} from './execute.mjs';
import {readGeoTiff} from './geotiff.mjs';
import {inspectMap,rasterGrid} from './resources.mjs';
import {queryView,queryBoundView} from './tiles.mjs';
import {AnalysisCanvas} from './canvas.mjs';
import {button,field,inputs} from './controls.mjs';
import {analysisStyle} from './panel-style.mjs';

const headings={id:'编号',ids:'涉及编号',meters:'距离（米）',areaM2:'面积（平方米）',coveredM2:'已覆盖（平方米）',blindM2:'未覆盖（平方米）',
  coverage:'覆盖率',count:'数量',distinct:'去重数',missing:'缺失数',value:'值',weight:'权重',sum:'权重和',giStar:'Gi* 分数',role:'角色',cluster:'簇',
  gain:'新增权重',covered:'新增覆盖',fraction:'可达比例',edges:'路段',stops:'途经顺序',seconds:'耗时（秒）',method:'算法',from:'起点',to:'终点',
  crs:'结果坐标系',coordinates:'投影坐标（米）',origin:'来源格',maxEdge:'最大边长（米）',before:'原顶点数',after:'新顶点数',tolerance:'投影容差（米）',
  unit:'单位',band:'波段',text:'标签',radius:'半径（像素）',group:'分类'};
function display(key,v){
  if(v==null)return key==='giStar'?'无可用分数':'无数据';
  if(key==='coverage'||key==='fraction')return (v*100).toFixed(2)+'%';
  if(key==='coordinates')return JSON.stringify(v);
  if(Array.isArray(v))return v.length?v.join('、'):'无';
  return typeof v==='number'&&!Number.isInteger(v)?String(Number(v.toFixed(5))):String(v);
}
function available(s){
  const sources=s.p.sources.filter(a=>a.key&&!s.loading[a.id]&&!s.errors[a.id]&&!s.snapshot?.[a.id]?.truncation&&Array.isArray(s.data.value[a.id]));
  const data=Object.fromEntries(sources.map(a=>{
    const first=s.p.layers.find(l=>l.source===a.id&&l.visible!==false);
    return [a.id,first?s.views.value[first.id].rows:s.data.value[a.id]];
  }));
  return {sources,data,full:s.data.value};
}
const choices=(op,from)=>({op,from:op==='raster'?'file':from,
  ...op==='tour'?{returnToStart:false}:op==='style'?{scale:'category',icon:'circle'}:{}});
const pageSize=50;
export const AnalysisPanel=defineComponent({props:['state'],emits:['close'],setup({state:s},{emit}){
  const dialog=ref(null),loaded=computed(()=>available(s));
  const first=()=>loaded.value.sources[0]?.id;
  const q=ref(choices('radius',first())),prefix=shallowRef([]),live=shallowRef({}),view=shallowRef(null),output=shallowRef(null);
  const busy=ref(false),error=ref(''),notice=ref(''),selected=ref(),page=ref(0),text=ref('');
  const reading=ref(false),exported=ref('');
  const serviceId=s.adapters.analysisSource??(s.adapters.analysisSample?'sample':undefined);
  const remote=computed(()=>remoteOps.includes(q.value.op));
  const steps=()=>[...prefix.value,q.value];
  const temporary=computed(()=>q.value.op==='distance'||!!live.value.ring);
  const previous=computed(()=>{
    if(!prefix.value.length)return;
    try{return executeAnalysis(loaded.value,encodeSteps(prefix.value))}catch(e){return {error:e.message}}
  });
  const origin=computed(()=>q.value.from==='@previous'?previous.value?.source??{key:'id',geometry:'geometry'}:loaded.value.sources.find(a=>a.id===q.value.from));
  const rows=computed(()=>q.value.from==='@previous'?previous.value?.next??previous.value?.rows??[]:loaded.value.data[q.value.from]??[]);
  const scope=computed(()=>origin.value?rows.value.map(r=>({id:r[origin.value.key],geometry:shape(r,origin.value)})).filter(r=>r.geometry):[]);
  const base=computed(()=>['radius','nearest','distance'].includes(q.value.op)?scope.value:[]);
  const columns=computed(()=>[...new Set(rows.value.flatMap(r=>Object.keys(r).filter(k=>r[k]!=null&&typeof r[k]!=='object'&&!/password|cookie|token|credential|api.?key|authorization|secret/i.test(k))))]);
  let controller,uploadId=0;
  function stopReading(){uploadId++;reading.value=false}
  function cancel(){controller?.abort();busy.value=false}
  async function refresh(){
    cancel();if(reading.value)return;
    error.value='';exported.value='';output.value=null;page.value=0;selected.value=undefined;
    controller=new AbortController();
    const {signal}=controller;
    try{
      if(previous.value?.error)throw Error(previous.value.error);
      if(!remote.value){output.value=executeAnalysis(loaded.value,encodeSteps(steps()),live.value);return}
      if(!serviceId||location.hostname!=='127.0.0.1')throw Error('本图未绑定查询服务，请使用本地示例或切换分析操作');
      if(!s.adapters.analysisSample)throw Error('当前来源没有可见记录，请核对来源并刷新页面');
      if(!view.value)return;
      busy.value=true;
      const args=[view.value.bounds,view.value.zoom,signal];
      const answer=serviceId==='sample'?await queryView(q.value,...args):await queryBoundView(q.value,serviceId,...args);
      if(!signal.aborted)output.value=answer;
    }catch(e){
      if(!signal.aborted)error.value=e.name==='TimeoutError'?'请求超时，请缩小范围后重试':e.message;
    }finally{if(!signal.aborted)busy.value=false}
  }
  watch([()=>({...q.value}),prefix,loaded,live,view],refresh,{immediate:true});
  onBeforeUnmount(()=>{stopReading();cancel()});onMounted(()=>dialog.value.showModal());
  function choose(op,id){
    stopReading();notice.value='';live.value={};
    if(remoteOps.includes(op)||['raster','distance'].includes(op))prefix.value=[];
    if(!remoteOps.includes(op))view.value=null;
    const keep=origin.value&&!remote.value&&q.value.op!=='raster'?q.value.from:first();
    q.value=choices(op,remoteOps.includes(op)?serviceId:id??(keep==='@previous'&&!prefix.value.length?first():keep));
  }
  function append(){prefix.value=steps();choose('filter','@previous')}
  function open(steps){
    stopReading();live.value={};prefix.value=steps.slice(0,-1);q.value={...steps.at(-1)};
  }
  function position({xy,id,source}){
    if(q.value.op==='distance')live.value={points:live.value.points?.length===1?[live.value.points[0],xy]:[xy]};
    else if(q.value.op==='raster')live.value={...live.value,position:xy};
    else if(id!=null){
      if(q.value.op==='radius'||q.value.op==='nearest'&&(!q.value.to||q.value.to===q.value.from||source?.startsWith('locations')))q.value.centerId=id;
      else{
        selected.value=id;
        const index=output.value?.rows.findIndex(r=>r.id===id);
        if(index>=0)page.value=Math.floor(index/pageSize);
      }
    }
  }
  function suggestOp(){
    try{
      const params=suggest(text.value);
      if(params.guide){notice.value=params.guide;return}
      choose(params.op);Object.assign(q.value,params);notice.value='已建议操作，请核对来源、范围与参数。';
    }
    catch(e){notice.value=e.message}
  }
  function download(){
    try{
      const file=exportRecipe(loaded.value,steps());
      const json=JSON.stringify(file,null,2);
      if(window.parent!==window){
        exported.value=json;notice.value='当前页嵌入工作台。请复制下方配置，独立保存为 JSON 文件。';return;
      }
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));
      a.download='Chora-空间分析.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
      notice.value='已请求下载。重开时请导入此文件，外部资源需再次选择。';
    }catch(e){notice.value=e.message}
  }
  function upload(label,key){
    const accept=key==='raster'?'.json,application/json,.tif,.tiff,image/tiff':'.json,application/json';
    return h('label',{class:'sa-upload'},[label,h('input',{type:'file',disabled:reading.value,accept,'aria-label':label,onChange:async e=>{
      const file=e.target.files[0];e.target.value='';if(!file)return;
      const id=++uploadId;
      cancel();reading.value=true;notice.value='';error.value='';output.value=null;exported.value='';live.value={};
      try{
        if(file.size>2_000_000)throw Error('文件超过 2 MB，请缩小范围');
        const tiff=key==='raster'&&/\.tiff?$/i.test(file.name);
        const raw=tiff?await readGeoTiff(await file.arrayBuffer()):readFileText(await file.text());
        if(id!==uploadId)return;
        if(key==='recipe'){
          // 先核对声明绑定，允许上次读取被拒的来源在权限恢复后重试。计算前再核对实际可读集合。
          if(!s.snapshot){
            importRecipe({sources:s.p.sources},raw);
            for(const binding of raw.bindings){
              const source=s.p.sources.find(a=>a.id===binding.id);
              if(source.kind!=='member')await s.load(source);
              if(id!==uploadId)return;
            }
          }
          open(importRecipe(loaded.value,raw));notice.value='已导入，请核对当前来源与步骤结果。';
        }else{
          live.value={[key]:key==='map'?inspectMap(raw):tiff?raw:rasterGrid(raw)};
          notice.value='已读取本地文件，请选择'+(key==='map'?'图层和输入来源':'波段');
        }
      }catch(e){
        if(id!==uploadId)return;
        cancel();output.value=null;error.value='导入失败 · '+e.message;notice.value='请核对来源与配置，重新导入或重置。';
      }finally{if(id===uploadId)reading.value=false}
    }})]);
  }
  function table(res){
    const keys=Object.keys(headings).filter(k=>res.rows.some(r=>Object.hasOwn(r,k)));
    const body=res.rows.slice(page.value*pageSize,(page.value+1)*pageSize);
    return [h('header',[h('strong',{role:'status'},res.summary),h('b',res.rows.length+' 条结果')]),
      res.legend?h('div',{class:'sa-legend'},res.legend.map(([label,color])=>h('span',[h('i',{style:{background:color}}),label]))):null,
      !body.length?h('p','当前范围没有结果，请调整条件。'):h('div',{class:'sa-scroll'},h('table',{class:'sa-table'},[
        h('thead',h('tr',keys.map(k=>h('th',{scope:'col'},headings[k])))),
        h('tbody',body.map(r=>h('tr',{'data-id':r.id,'aria-selected':selected.value===r.id},keys.map(k=>h('td',k==='id'?
          button(String(r.id),()=>{if(['radius','nearest'].includes(q.value.op))position({id:r.id,source:'result'});else selected.value=r.id}):display(k,r[k]))))))])),
      res.rows.length>pageSize?h('div',{class:'sa-pages'},[button('上一页',()=>page.value--,{disabled:!page.value}),
        (page.value+1)+' / '+Math.ceil(res.rows.length/pageSize),button('下一页',()=>page.value++,{disabled:(page.value+1)*pageSize>=res.rows.length})]):null];
  }
  return ()=>h('dialog',{class:'sa-window',ref:dialog,'aria-label':'高级分析',onClose:()=>emit('close')},[
    h('style',analysisStyle),h('header',[h('strong','高级分析'),upload('导入分析配置','recipe'),
      button('导出分析配置',download,{class:'sa-open',disabled:!output.value||temporary.value}),
      button('重置',()=>{prefix.value=[];text.value='';choose('radius',first())}),button('关闭',()=>dialog.value.close())]),
    h('div',{class:'sa-layout'},[
      h('aside',{class:'sa-side'},[
        field('描述需求',h('input',{placeholder:'如：查询周围 300 米',value:text.value,onInput:e=>text.value=e.target.value,onKeydown:e=>{if(e.key==='Enter'&&!e.isComposing)suggestOp()}})),
        button('识别操作',suggestOp),notice.value?h('p',{role:'status'},notice.value):null,
        exported.value?field('独立配置',h('textarea',{readonly:true,rows:6,value:exported.value,onFocus:e=>e.target.select()})):null,
        prefix.value.length?h('div',{class:'sa-steps'},prefix.value.map((step,i)=>button((i+1)+' · '+operations[step.op]+' ↶',()=>open(prefix.value.slice(0,i+1)),{title:'返回此步并移除后续步骤'}))):null,
        ...inputs(q.value,{sample:s.adapters.analysisGroups,serviceId,sources:loaded.value.sources,rows:rows.value,columns:columns.value,identifiers:origin.value?rows.value.map(r=>r[origin.value.key]):[],
          previous:prefix.value.length,choose,...live.value,upload,clear:()=>live.value={},redraw:refresh}),
        h('div',{class:'sa-actions'},[
          !temporary.value&&!remote.value&&!['raster','importMap'].includes(q.value.op)?button('追加步骤',append,{disabled:!output.value||prefix.value.length>=11}):null,
          h('small',temporary.value?'临时绘制和测距点不写入配置。':remote.value?'视野随地图更新。':(s.snapshot?'仅对当前快照重算。':'按本次可读数据重算。')+'沿用来源首个可见图层的筛选，临时筛选不保存。'),
          loaded.value.sources.length<s.p.sources.length?h('small','部分来源无权限、未完整读取或缺少主键，请关闭后刷新或重新绑定。'):null])]),
      h('div',{class:'sa-content'},[
        h(AnalysisCanvas,{base:base.value,scope:scope.value,op:q.value.op,output:output.value,points:live.value.points,selected:selected.value,
          remote:remote.value?s.adapters.analysisSample:null,onPosition:position,onView:v=>view.value=v,onRing:ring=>{if(ring||live.value.ring)live.value={ring}}}),
        h('section',{class:'sa-data','data-count':output.value?.rows.length,'data-op':q.value.op},
          reading.value?h('p',{role:'status'},'正在读取文件并核对当前来源…'):busy.value?[h('div',{role:'status'},['正在加载当前视野… ',button('取消查询',()=>{cancel();error.value='已取消本次查询'})])]:
          output.value?table(output.value):h('p',{role:'alert'},error.value||'等待地图加载…'))])])]);
}});
