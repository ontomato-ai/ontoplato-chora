import {mapDialog} from './map-dialog.mjs';
import {h,defineComponent,ref,shallowRef,reactive,onMounted,watch} from 'vue';
import {fields as pickFields,sources} from './data-choice.mjs';
import {samplePage} from './choice-data.mjs';
import {sourceChoices} from './source-catalogue.mjs';
import {blank,describe,sourceFrom,suggest,saveNew,withLayer,detach} from '../../portable/new-map.mjs';
import {readMap} from '../../portable/data.mjs';
import {templates,readTemplate} from '../../portable/map-templates.mjs';
import {identity} from '../../portable/protocol.mjs';
import {plain,kinds} from '../../src/multi/model.mjs';
import {options} from './resources.mjs';
import {workspaceLocation} from './maps.mjs';

const btn=(name,click,disabled=false,cls='')=>h('button',{type:'button',disabled,onClick:click,class:cls},name);
const field=(name,input)=>h('label',[h('span',name),input]);
function select(name,obj,key,items,attrs,owner,rows){
 const pick=v=>obj[key]=v;
 if(['source','target','template'].includes(key))return field(name,sources(name,obj[key],Object.fromEntries(items),pick));
 if(attrs)return field(name,pickFields(name,obj[key],Object.fromEntries(items),pick,null,null,{attrs,owner,rows}));
 return field(name,h('select',{'aria-label':name,value:obj[key],onChange:e=>obj[key]=e.target.value},
   items.map(([value,text])=>h('option',{value},text))));
}
function input(name,obj,key){
 return field(name,h('input',{value:obj[key],onInput:e=>obj[key]=e.target.value}));
}
export const Maker=defineComponent({
 props:['previewPlan','api','plan','registry','close'],
 setup(props){
   const available=ref([]),sample=shallowRef([]);
   const f=reactive({template:'',provider:props.registry?.defaultId??'planet',mode:props.plan?'添加数据':'从数据创建',title:props.plan?props.plan.title+' 副本':'新地图',type:'Point',
     x:'',y:'',measure:'',height:12,scale:'fit',map:props.plan?.maps[0].id??'map',target:props.plan?.sources[0]?.id??'',source:'',search:''});
   const classes=ref([]),meta=shallowRef(),actor=ref(),error=ref(''),busy=ref(false),ready=shallowRef(),saved=ref('');
   const key=crypto.randomUUID().replaceAll('-','');
   const id='s_'+key.slice(0,10);
   let seq=0;
   async function load(){
     try{actor.value=await identity(props.api);classes.value=await sourceChoices(props.api,actor.value)}
     catch(e){error.value=e.message}
   }
   onMounted(load);
   watch(()=>f.mode,async mode=>{
     if(mode!=='从模板创建')return;
     try{available.value=await templates(props.api)}catch(e){error.value=e.message}
   });
   watch(f,()=>{ready.value=null;error.value=''}, {flush:'sync'});
   watch(()=>f.source,async type=>{
     const stamp=++seq;
     meta.value=null;sample.value=[];f.x=f.y=f.measure='';
     if(!type)return;
     try{
       const [c,page]=await Promise.all([describe(props.api,type),samplePage(props.api,type)]);
       if(seq!==stamp)return;
       sample.value=page.rows;
       c.attrs=c.attrs.filter(a=>page.keys.includes(a.name));
       if(!c.attrs.some(a=>a.primaryKey))throw Error('当前对象缺少可读取的编号。');
       if(seq!==stamp)return;
       meta.value=c;f.x=suggest(c.attrs,'x');f.y=suggest(c.attrs,'y');
     }catch(e){if(seq===stamp)error.value=e.message}
   });
   function build(){
     if(!f.title.trim())throw Error('请填写名称。');
     const p=props.plan?plain(props.plan):blank(f.title,f.provider);
     p.title=f.title.trim();
     if(f.mode==='空白地图')return p;
     if(f.mode==='移除数据')return detach(p,f.target);
     if(!meta.value||meta.value.className!==f.source)throw Error('请选择业务数据。');
     const src=sourceFrom(meta.value,id,f.x,f.y);
     if(f.mode==='替换数据')return replaceSource(p,f.target,src,f);
     return withLayer(p,src,f);
   }
   async function preview(){
     busy.value=true;error.value='';ready.value=null;
     try{
       const p=f.mode==='从模板创建'?{...await readTemplate(props.api,f.template),title:f.title.trim()}:build();
       const {data}=await readMap(props.api,p);
       if(!p.blankDraft&&['添加数据','从数据创建','替换数据'].includes(f.mode)){
         const rows=data[f.mode==='替换数据'?f.target:id];
         if(!rows?.some(row=>[f.x,f.y].every((k,i)=>row[k]!=null&&String(row[k]).trim()&&Math.abs(Number(row[k]))<=(i?90:180))))
           throw Error('没有可用经纬度，请检查坐标和数据范围。');
       }
       ready.value={p,data};
     }catch(e){error.value=e.message}
     finally{busy.value=false}
   }
   async function save(){
     busy.value=true;
     try{saved.value=await saveNew(props.api,ready.value.p,workspaceLocation().app,key,actor.value,readMap)}
     catch(e){error.value=e.message}
     finally{busy.value=false}
   }
   function sources(){
     const fields=meta.value?.attrs??[];
     const opts=a=>[a.name,a.attrDesc||a.name];
     const visible=classes.value.filter(v=>v.id===f.source||(v.name+v.id).toLowerCase().includes(f.search.toLowerCase()));
     return [
       input('搜索数据',f,'search'),
       select('业务数据',f,'source',[['','请选择可读对象'],...visible.map(c=>[c.id,c.name])]),
       fields.length?[
         h('div',{class:'mk-pair'},['x','y'].map(k=>select(k==='x'?'经度':'纬度',f,k,[['','请选择'],...fields.map(opts)],fields,meta.value.classDesc,sample.value))),
         f.mode==='替换数据'?null:select('展示方式',f,'type',['Point','Column','Heatmap','Cluster','H3','Quadbin'].map(k=>[k,kinds[k]])),
         f.type==='Column'||f.mode==='替换数据'?select('数值字段',f,'measure',[['','请选择'],...fields.filter(a=>/int|float|double|real|decimal|numeric|number|long/i.test(a.type)).map(opts)],fields,meta.value.classDesc,sample.value):null,
         f.mode==='替换数据'&&props.plan.layers.some(l=>l.source===f.target&&l.type==='Column')?
           select('替换后柱高',f,'scale',[['fit','适应新数值范围'],['keep','保留原高度倍数']]):null,
         f.mode!=='替换数据'&&f.type==='Column'?field('高度倍数',h('input',{type:'number',min:1,max:100,value:f.height,onChange:e=>f.height=e.target.valueAsNumber})):null
       ]:null
     ];
   }
   function summary(){
     const {p,data}=ready.value;
     return h('section',{class:'mk-summary'},[
       props.previewPlan?h('div',{class:'mk-preview'},props.previewPlan(p,data)):null,
       h('strong',p.title+' · '+p.layers.length+' 个图层'),
       ...p.sources.map(s=>h('details',[h('summary',s.name+' · '+data[s.id].length+' 条'),
         ...data[s.id].slice(0,2).map(row=>h('p',Object.entries(s.display.labels).slice(0,6).map(([k,name])=>name+' '+String(row[k]??'—')).join(' · ')))])),
       h('p',p.blankDraft?'先保存空白草稿，再添加数据。':'确认数据、显示字段及单位无误后保存。')
     ]);
   }
   return ()=>{
     const items=props.plan?.sources??[];
     const modes=props.plan?['添加数据',...items.length?['替换数据','移除数据']:[]]:['从数据创建','空白地图','从模板创建'];
     return h('dialog',mapDialog(props.plan?'管理业务数据':'新建地图',busy,props.close),[
       h('header',[h('strong',props.plan?'管理业务数据':'新建地图'),btn('关闭',props.close,busy.value)]),
       saved.value?h('section',[h('p','已保存独立私有草稿。'),h('a',{href:'#'+saved.value,'data-chora-edit':'true'},'打开并编辑')]):[
         h('fieldset',{disabled:busy.value},[ready.value?summary():[
           h('div',{class:'mk-tabs'},modes.map(m=>h('button',{type:'button','aria-pressed':f.mode===m,onClick:()=>f.mode=m},m))),
           input('地图名称',f,'title'),
           !props.plan&&f.mode!=='从模板创建'?select('底图服务',f,'provider',options(props.registry)):null,
           props.plan?h('small','将生成独立草稿，保留原地图。'):null,
           props.plan?.maps.length>1&&f.mode==='添加数据'?select('添加到',f,'map',props.plan.maps.map((v,i)=>[v.id,v.name||'地图 '+(i+1)])):null,
           ['替换数据','移除数据'].includes(f.mode)?[
             select('当前来源',f,'target',items.map(s=>[s.id,s.name||s.type])),
             h('p','关联对象：'+[...props.plan.layers,...props.plan.nodes].filter(l=>l.source===f.target).map(l=>l.name||l.id).join('、'))
           ]:null,
           f.mode==='从模板创建'?(available.value.length?select('选择模板',f,'template',[['','请选择'],...available.value.map(t=>[t.id,t.name])]):
             h('p','在我的地图中，打开草稿的更多操作，选择“另存为模板”。')):['空白地图','移除数据'].includes(f.mode)?null:sources(),
           ]
         ]),
         error.value?h('p',{role:'alert'},error.value):null,
         h('footer',[ready.value?btn('返回调整',()=>ready.value=null,busy.value):null,btn(busy.value?'处理中…':ready.value?'保存为新草稿':'检查并预览',ready.value?save:preview,busy.value||!actor.value,'mk-primary')])
       ]
     ]);
   };
 }
});
function replaceSource(p,id,src,f){
 if(p.analysisRecipe||p.nodes.some(n=>n.source===id)||p.relations.some(r=>[r.from,r.to].includes(id))||p.maps.some(m=>m.focus?.source===id))
   throw Error('存在分析、组件或关系引用，请先解除引用，或改用添加数据。');
 const keys=src.display.labels;
 const original=p.sources.find(s=>s.id===id);
 for(const l of p.layers.filter(l=>l.source===id)){
   if(!['Column','Point','Cluster','Heatmap','H3','Quadbin'].includes(l.type)||l.geometry||l.where||l.infoFields||l.aggregate)
     throw Error('该图层有特殊绑定，请改用添加数据。');
   if(l.x)l.x=src.x;
   if(l.y)l.y=src.y;
   if(l.key)l.key=src.key;
   if(l.measure&&l.measure!=='$count'){
     if(!f.measure)throw Error('请确认替换后的数值字段。');
     l.measure=f.measure;
     if(l.type==='Column'&&f.scale==='fit'){l.autoScale=true;delete l.height}
   }
   for(const k of ['label','category','infoTitle'])if(l[k]&&keys[l[k]]!==original.display.labels[l[k]])throw Error('字段含义不一致，请先解除标签或分类。');
   l.name=l.measure&&keys[l.measure]||src.name;
 }
 p.sources=p.sources.map(s=>s.id===id?{...src,id}:s);
 return p;
}
