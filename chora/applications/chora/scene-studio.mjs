import {capture,openVersion,bindings,loadSources,composition,acl} from './scene-runtime.mjs';
import {accessPanel} from './scene-members.mjs';
import {revise} from './scene-revision.mjs';
import {appendVersion,revisionList} from './scene-asset.mjs';
import {cover} from './scene-cover.mjs';
import {mapping,sharingControls} from './scene-controls.mjs';
import {h,ref,shallowRef,onMounted,onBeforeUnmount} from 'vue';
import {Replay} from './scene-replay.mjs';
import {ask,recent,generate,initial,savedScenes} from './scene-store.mjs';

const button=(name,action,disabled=false,primary=false)=>h('button',{type:'button',onClick:action,disabled,class:primary?'mk-primary':''},name);
const field=(name,object,key,numeric=false)=>h('label',[name,h('input',{type:numeric?'number':'text',step:numeric?'any':undefined,value:object[key],
  onInput:e=>{object[key]=numeric?e.target.valueAsNumber:e.target.value}})]);
export const SceneStudio={
 props:['api','files','agent','close'],
 setup({api,files,agent,close}){
   const box=ref(),question=ref(''),history=shallowRef([]),saved=shallowRef([]),busy=ref(false),notice=ref('');
   const scene=shallowRef(),config=ref(),active=shallowRef(),player=shallowRef(),chapter=ref(0);
   let controller;
   const version=ref(0),reference=ref(''),instruction=ref(''),mode=ref('live');
   const access=accessPanel(active,version,run,async id=>{
     const refresh=async()=>{
       const record=await acl('read',{id});
       const loaded=await openVersion(api,files,record,false);
       return composition(loaded,record.config);
     };
     player.value={...await refresh(),refresh,guarded:true};
   });
   const mapper=mapping(api,run,result=>show(result));
   const shares=sharingControls(api,files,run,active,version,(result,c)=>player.value=composition(result,c));
   function stop(){controller?.abort();notice.value='已停止等待，已发起的分析仍可从历史对话查看。'}
   async function run(label,fn){
     if(busy.value)return;
     busy.value=true;notice.value=label;
     controller=new AbortController();
     const signal=controller.signal;
     try{await fn(signal);if(!signal.aborted&&notice.value===label)notice.value=''}
     catch(e){if(!signal.aborted)notice.value=String(e.message??'操作失败，请重试').slice(0,160)}
     finally{busy.value=false}
   }
   async function refresh(){
     const assets=await revisionList(api,files);
     saved.value=assets;
     const old=await savedScenes(api,files);
     saved.value=[...assets,...old.filter(row=>!assets.some(a=>a.legacy===row.path))];
     history.value=await recent(api,agent);
   }
   onMounted(()=>{box.value.showModal();run('读取场景目录…',refresh)});
   onBeforeUnmount(()=>controller?.abort());
   function show(result,row,play=false,i=0){
     const next=row?structuredClone(row.versions?.[i].config??row.config):initial(result);
     next.chapters.forEach((part,j)=>{
       if(part.original===undefined)part.original=j;
       part.at??=result.cues[j]?.at;
       part.note??='';
     });
     const preview=composition(result,next);
     scene.value=result;active.value=row;config.value=next;chapter.value=0;version.value=i;
     mode.value=result.historical?'snapshot':'live';
     reference.value='';notice.value='';if(play)startPlayback(preview);
   }
   function open(source,row,play=false,i=row?.versions?.length-1||0,history=false){
     run('核验本体权限和数据…',async signal=>{
       const result=row?.versions?await openVersion(api,files,row.versions[i],history):
         await generate(api,source??await ask(api,agent,question.value,signal,text=>notice.value=text),signal);
       signal.throwIfAborted();
       show(result,row,play,i);
       if(!source&&!row)await refresh();
     });
   }
   function save(copy){
     run('保存中…',async()=>{
       const preview=composition(scene.value,config.value);
       const snapshot=await capture(files,scene.value);
       let row;
       try{
         row=await appendVersion(api,files,copy?null:active.value,scene.value.binding,config.value,cover(preview),{snapshot,extra:bindings(scene.value).slice(1)});
       }catch(error){
         notice.value='未确认版本写入，请刷新后核对。';
         throw error;
       }
       active.value=row;version.value=row.versions.length-1;
       saved.value=[row,...saved.value.filter(r=>r.path!==row.path&&r.path!==row.legacy)];
       notice.value='已保存并回读 · V'+row.versions.length;
     });
   }
   function startPlayback(preview){
     const selected=bindings(scene.value),c=JSON.parse(JSON.stringify(config.value));
     player.value=mode.value==='snapshot'?preview:{...preview,refresh:async()=>{
       const live=await loadSources(api,selected);
       const updated=composition(live,c);
       scene.value=live;
       return updated;
     }};
   }
   function updateMode(history){
     run('切换数据…',async signal=>{
       const result=history?await openVersion(api,files,active.value.versions[version.value],true):
         await loadSources(api,bindings(scene.value));
       signal.throwIfAborted();
       composition(result,config.value);
       scene.value=result;mode.value=history?'snapshot':'live';
       notice.value=history?'已读取版本快照':'已重新读取本体 · '+new Date().toLocaleTimeString();
     });
   }
   function combine(){
     run('加载联合来源…',async signal=>{
       const row=saved.value.find(r=>r.path===reference.value);
       const next=row.versions.at(-1).binding;
       if(bindings(scene.value).some(b=>b.type===next.type))throw Error('该本体已经在场景中。');
       const result=await loadSources(api,[...bindings(scene.value),next]);
       signal.throwIfAborted();
       scene.value=result;mode.value='live';reference.value='';
     });
   }
   function dataPanel(){
     const row=active.value,record=row?.versions?.[version.value],sources=bindings(scene.value);
     return h('div',{class:'sc-data'},[
       h('div',{class:'sc-row'},[
         h('strong',mode.value==='live'?'实时本体':'历史快照'),
         button('刷新本体',()=>updateMode(false)),
         button('历史快照',()=>updateMode(true),!record?.snapshot),
         h('small',mode.value==='live'?'播放中每 30 秒核验一次':'固定到 '+record.updated.slice(0,10))]),
       h('div',{class:'sc-row'},sources.map((b,i)=>i?button(b.type+' ×',()=>{scene.value={...scene.value,extra:scene.value.extra.filter((_,j)=>j!==i-1)}},mode.value==='snapshot'):h('small',b.type))),
       h('div',{class:'sc-row'},[
         h('select',{'aria-label':'联合来源',value:reference.value,onChange:e=>reference.value=e.target.value},[
           h('option',{value:''},'选择另一场景的本体'),...saved.value.filter(r=>r.versions&&!sources.some(b=>b.type===r.versions.at(-1).binding.type)).map(r=>h('option',{value:r.path},r.versions.at(-1).config.title))]),
         button('加入联合回放',combine,!reference.value||mode.value==='snapshot')]),
       sources.length>1&&h('small','按演示进度联动，来源各自显示原始时间。不同年代的记录不表示同时发生。'),
       record&&h('details',[h('summary','在新对话中修改当前场景'),
         h('textarea',{placeholder:'描述要修改的时长、章节、图层或运镜…',value:instruction.value,onInput:e=>instruction.value=e.target.value}),
         button('新建对话并应用修改',()=>run('分析场景修改…',async signal=>{
           const next=await revise(api,agent,scene.value,config.value,version.value+1,instruction.value,signal,t=>notice.value=t);
           signal.throwIfAborted();
           config.value=next;notice.value='修改已应用到草稿。检查后点击保存场景，生成新版本。';
         }),!instruction.value.trim())])
     ]);
   }
   function add(){
     const parts=config.value.chapters,i=chapter.value;
     const at=(parts[i].at+(parts[i+1]?.at??scene.value.duration))/2;
     parts.splice(i+1,0,{original:null,title:'新增事件',note:'',view:[...parts[i].view],at});
     chapter.value++;
   }
   function card(row){
     const name=row.versions?.at(-1).config.title??row.config.title;
     return h('button',{class:'sc-asset',disabled:busy.value,'aria-label':name,onClick:()=>open(row.origin,row,true)},[
       row.thumbnail&&h('img',{src:row.thumbnail,alt:''}),h('strong',name),h('small',row.versions?'V'+row.versions.length+' · '+row.updated.slice(0,10):'旧场景 · 打开后保存为独立资产')]);
   }
   function editor(){
     const c=config.value,part=c.chapters[chapter.value],sample=scene.value.kind==='samples';
     const keys=sample?{sea:'对象',trails:'航迹',grid:'经纬网'}:{air:'空中编队',sea:'海上编队',zones:'区域标绘',trails:'航迹',grid:'经纬网'};
     return [
       active.value?.versions&&h('div',{class:'sc-row'},[
         h('label',['版本记录',h('select',{value:version.value,onChange:e=>open(null,active.value,false,Number(e.target.value))},
           active.value.versions.map((v,i)=>h('option',{value:i},'V'+(i+1)+' · '+new Date(v.updated).toLocaleString())))]),
         version.value!==active.value.versions.length-1&&button('恢复为新版本',()=>save(false))
       ]),
       dataPanel(),h('small',scene.value.note+' · 智能体选图 '+scene.value.selection+' · 章节由场景引擎生成'),
       h('div',{class:'sc-row'},[field('场景名称',c,'title'),field('时长（秒）',c,'duration',true)]),
       h('div',{class:'sc-row'},Object.entries({...keys,auto:'自动运镜',...(sample?{tour:'轮换近看'}:{})}).map(([k,label])=>{
         const target=k==='auto'||k==='tour'?c:c.flags;
         return h('label',[h('input',{type:'checkbox',checked:target[k],onChange:e=>{target[k]=e.target.checked;if(k==='tour'&&target[k])c.auto=true;if(k==='auto'&&!target[k])c.tour=false}}),label]);
       })),
       h('h3','事件与镜头'),
       h('div',{class:'sc-row'},c.chapters.map((v,i)=>h('button',{'aria-pressed':i===chapter.value,onClick:()=>chapter.value=i},(v.at*c.duration/scene.value.duration).toFixed(1)+' s'))),
       h('div',{class:'sc-row'},[field('章节标题',part,'title'),
        h('label',['起始秒',h('input',{type:'number',step:'any',disabled:chapter.value===0,value:Number((part.at*c.duration/scene.value.duration).toFixed(3)),
          onInput:e=>part.at=e.target.valueAsNumber*scene.value.duration/c.duration})]),
        button('添加事件',add,c.chapters.length>=100),button('移除事件',()=>{c.chapters.splice(chapter.value,1);chapter.value--},!chapter.value)]),
       field('编辑备注',part,'note'),
       h('div',{class:'sc-row'},['经度','纬度','缩放','倾角','朝向'].map((name,i)=>field(name,part.view,i,true))),
       h('small',scene.value.cues[part.original]?.detail??'自定义事件'),
       h('div',{class:'sc-row'},[button('播放场景',()=>run('',()=>{startPlayback(composition(scene.value,c))}),false,true),
         button('保存场景',()=>save(false)),active.value&&button('另存为新场景',()=>save(true))])
     ];
   }
   return ()=>h('dialog',{class:'sc-studio',ref:box,onClose:close,'aria-label':'场景推演'},[
     h('style',css),
     h('div',{class:'sc-row'},[h('h2','我的场景'),button('刷新',()=>run('刷新中…',refresh),busy.value),button('关闭',()=>box.value.close())]),
     h('div',{role:'status'},[notice.value,busy.value&&button('停止等待',stop)]),
     h('div',{class:'sc-columns'},[
       h('div',{class:'sc-side'},[h('h3','我的场景'),!saved.value.length&&h('small','尚无已保存场景'),
         ...saved.value.map(card),
         h('h3','最近分析 · 导入地图'),...history.value.map(s=>button(s.title,()=>open(s),busy.value))]),
       h('fieldset',{disabled:busy.value},[
         mapper(),access(),shares(),h('h3','用自然语言生成'),
         h('textarea',{rows:3,placeholder:'描述数据来源和需要回看的业务过程…',value:question.value,onInput:e=>question.value=e.target.value}),
         button('新建分析并生成场景',()=>open(),!question.value.trim(),true),
         scene.value?editor():h('p','可使用含轨迹采样的对象或带分镜的事件本体。也可从左侧选取已有的制图对话。保存为独立资产后，无需原始对话即可回放。')
       ])
     ]),
     player.value?h(Replay,{scene:player.value,close:()=>player.value=null}):null
   ]);
 }
};
const css=`
.sc-studio .sc-data{display:grid;gap:var(--sm);padding:var(--md);border:1px solid var(--line);border-radius:var(--radius)}
.sc-studio .sc-data select{flex:1;min-width:140px}
.sc-studio details summary{font-size:var(--small)}
.sc-studio .sc-columns fieldset{max-height:72vh;overflow:auto;display:block}
.sc-studio .sc-columns fieldset>*{margin-bottom:var(--md)}
.sc-studio fieldset>small{display:block}

.chora-home dialog.sc-studio{width:min(1140px,94vw);max-height:90vh;background:var(--paper);color:var(--ink);border:1px solid var(--line);border-radius:var(--radius);padding:var(--lg);box-sizing:border-box;overflow:auto}
.sc-studio::backdrop{background:var(--sdk-overlay-color-lighter,rgba(0,0,0,.32))}
.sc-studio .sc-columns{display:grid;grid-template-columns:28% 1fr;gap:var(--lg)}
.sc-studio .sc-side,.sc-studio fieldset{display:flex;flex-direction:column;align-items:stretch;gap:var(--md);border:0;min-width:0;padding:var(--md)}
.sc-studio .sc-side{background:var(--wash);max-height:73vh;overflow:auto;border-radius:var(--radius)}
.sc-studio .sc-side button{text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex-shrink:0}
.sc-studio .sc-row{display:flex;align-items:center;gap:var(--sm);flex-wrap:wrap}
.sc-studio .sc-row label{flex:1;min-width:82px}
.sc-studio label,.sc-studio small,.sc-studio p{color:var(--sdk-text-color-regular);font-size:var(--small)}
.sc-studio h2{margin:0 auto 0 0;font-size:var(--text-lg,18px)}
.sc-studio h3{margin:0;font-size:var(--text-base,14px)}
.sc-studio [role=status]{color:var(--action);min-height:24px}
.chora-home .sc-studio :is(input:not([type=checkbox]),textarea){width:100%;font:inherit;color:var(--ink);padding:var(--sm);border:1px solid var(--rule);border-radius:var(--radius);background:var(--paper);box-sizing:border-box}
.sc-studio input{accent-color:var(--action)}
.chora-home .sc-studio .sc-row button[aria-pressed=true]{color:var(--action);border-color:var(--action)}

.sc-studio summary{cursor:pointer;font-weight:500;color:var(--action)}
.sc-studio select{width:100%;max-width:100%;padding:var(--sm);background:var(--paper);color:var(--ink);border:1px solid var(--rule);border-radius:var(--radius)}
.sc-studio .sc-side button.sc-asset{height:auto;display:grid;padding:var(--sm);gap:4px;white-space:normal;background:var(--paper);border:1px solid var(--line);border-radius:var(--radius)}
.sc-studio .sc-asset img{width:100%;aspect-ratio:2.4;object-fit:cover;border-radius:var(--radius)}
.sc-studio .sc-asset strong{font-size:var(--small);color:var(--ink)}
.sc-studio details[open]{display:grid;gap:var(--sm);padding:var(--sm);background:var(--wash)}
.sc-studio details .sc-row label{min-width:160px;max-width:100%}
@media(max-width:720px){.sc-studio .sc-columns{grid-template-columns:1fr}.sc-studio .sc-side{max-height:20vh}}
`;
