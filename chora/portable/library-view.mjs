import {defineComponent,h,onMounted,ref} from 'vue';
import {appsLabel,workspaceTabs} from './library.mjs';
function card(row,selected,saved){
 const action=row.kind==='草稿'?(row.editable?'继续编辑':'查看草稿'):'查看地图';
 const label=row.kind+(row.board&&!row.mine?' · '+appsLabel:'');
 return h('article',{key:row.ref,class:{'ce-board-card':row.board},'aria-current':selected?'true':null},[
   h('small',[label+'  ·  v'+row.revision,selected&&saved?h('span',{role:'status'},'已保存'):null]),
   h('strong',row.title),
   h('footer',[
     row.board?h('a',{href:'#'+row.href,target:'_blank',rel:'noopener',
       'aria-label':row.title+' 打开应用（新标签页）'},'打开应用 ↗'):
       h('a',{href:'#'+row.href,'aria-label':row.title+' '+action},action+' →'),
     row.draftHref?h('a',{href:'#'+row.draftHref,'aria-label':row.title+' 继续编辑'},'继续编辑'):null
   ])
 ]);
}
export const Library=defineComponent({props:['workspace','rows','refresh','apps','focusKey','savedRevision'],setup(props){
 const choices=props.workspace?workspaceTabs(props.rows):['全部',appsLabel,'草稿','已发布','共享给我'];
 const scope=ref(props.apps?appsLabel:choices[0]),term=ref(''),heading=ref(null);
 const focus=props.rows.find(row=>row.board&&row.key===props.focusKey);
 const justSaved=focus?.mine&&focus.revision===props.savedRevision;
 onMounted(()=>{if(props.apps)heading.value.focus()});
 return ()=>{
   const apps=scope.value===appsLabel;
   const matches=props.rows.filter(row=>row.title.toLowerCase().includes(term.value.toLowerCase().trim()));
   const visible=new Set(matches.map(row=>row.href));
   function list(kind){
     if(props.workspace)return matches.filter(row=>row.kind===kind);
     if(kind==='全部')return matches.filter(row=>!row.views?.some(href=>visible.has(href)));
     return matches.filter(row=>kind===appsLabel?row.board:kind===row.kind);
   }
   const rows=list(scope.value);
   if(apps&&focus)rows.sort((a,b)=>Number(b===focus)-Number(a===focus));
   return h('section',{class:'ce-library'},[
     h('header',[h('div',[h('h1',{ref:heading,tabindex:-1},props.workspace?'我的地图':apps?appsLabel:'地理可视化'),
       h('p',props.workspace?'草稿、已发布地图和应用分别列出，同一地图可保留多个版本。':apps?'打开应用查看地图和联动分析，或从草稿继续编辑。':'查看已发布的地图、打开数字孪生应用或继续编辑草稿。')]),
       h('button',{onClick:props.refresh},'刷新目录')]),
     h('nav',{'aria-label':'成果分类'},[
       ...choices.map(k=>h('button',{'aria-pressed':scope.value===k,onClick:()=>scope.value=k},(props.workspace&&k==='已发布'?'已发布地图':k)+'  '+list(k).length)),
       h('input',{type:'search','aria-label':apps?'搜索应用':'搜索地图',placeholder:apps?'搜索应用名称':'搜索地图名称',value:term.value,onInput:e=>term.value=e.target.value})
     ]),
     apps&&props.focusKey&&!focus?h('p',{role:'alert'},'列表中未找到此应用，请刷新目录或核对访问权限。'):null,
     rows.length?h('div',{class:'ce-grid'},rows.map(row=>card(row,apps&&row===focus,justSaved))):
       h('p',{class:'ce-note'},term.value?(apps?'未找到匹配的应用。':'未找到匹配的地图。'):
       apps?'还没有数字孪生应用。在地图编辑器中选择「保存应用」后，可在这里打开。':'这里还没有可显示的成果。')
   ]);
 };
}});
