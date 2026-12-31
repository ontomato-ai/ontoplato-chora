import {selectionPlan} from '../../portable/batch-edit.mjs';
import {defineComponent,h,ref,watch} from 'vue';
import {selectedEdit,applySelected,selection} from '../../portable/selected-edit.mjs';
import {chartChoices as chartTypes,compatible} from '../../src/multi/chart-mode.mjs';

export function changeSelected(s,item,request){
 if(selection(s)?.id!==item.id)throw Error('选择已变化，请重新选择。');
 const edit=selectedEdit(s,request);
 if(!edit||edit.id!==item.id)throw Error('这项设置不适用于当前对象。');
 applySelected(s,edit);
}
const glyphs={
 ChoraBar:'M4 19V11M11 19V4M18 19V8',ChoraPie:'M12 3A9 9 0 1 0 21 12H12Z M16 3V8H21',
 ChoraCategory:'M3 6H21M3 12H16M3 18H11',horizontal:'M3 6H13M3 12H21M3 18H16',
 dot:'M10 6h.1M18 12h.1M6 18h.1',lollipop:'M3 6H11M3 12H18M3 18H8'
};
function thumbnail(key){
 return h('svg',{width:24,height:24,viewBox:'0 0 24 24','aria-hidden':true},[
   h('path',{d:glyphs[key],stroke:'currentColor','stroke-width':key==='lollipop'?1:3,'stroke-linecap':'round',fill:'none'}),
   ...key==='lollipop'?[11,18,8].map((cx,i)=>h('circle',{cx,cy:6+i*6,r:2,fill:'currentColor'})):[]
 ]);
}
export const TargetEdit=defineComponent({
 props:['state','item','name'],
 setup(props){
   const shapes=ref(false),text=ref(''),pending=ref(false),message=ref(''),open=ref(false);
   const s=props.state,ui=s.adapters.studio;
   watch(()=>props.item.component,()=>{message.value='已切换，原数据、筛选和联动保留。'});
   async function run(useAssistant){
     const item=props.item,request=text.value.trim();
     if(!request||pending.value)return;
     try{
       if(selection(s)?.id!==item.id)throw Error('请重新选择要修改的对象。');
       if(s.businessTiles?.execute(item,request)){text.value='';message.value='请在图层的私有业务瓦片中查看进度。';return}
       if(/保存|覆盖|删除|发布|授权|更换数据源/.test(request))throw Error('此处只修改当前对象的显示设置。');
       if(useAssistant){
         pending.value=true;
         await ui.assistant(request,item.id,false);
         if(selection(s)?.id===item.id)message.value='已发送给助手，请在问答中查看进度。';
       }else{
         changeSelected(s,item,request);
         message.value='已应用，可撤销。';
       }
       text.value='';
     }catch(error){message.value=error.message}
     finally{pending.value=false}
   }
   return ()=>{
     const item=props.item;
     const chart=compatible(item.component);
     const placeholder=chart?'例如：换成饼图、只展示前五名（任选一项）':item.component?'例如：标题改为本月概览':item.type?'例如：不透明度改为 65%':'例如：换成深色底图';
     return [
       chart?h('select',{'aria-label':'切换图表类型',value:item.config.mark??item.component,onChange:e=>{
         try{changeSelected(s,item,'换成'+chartTypes[e.target.value]);message.value='';ui.notice='已切换，筛选和联动保留'}
         catch(err){e.target.value=item.config.mark??item.component;message.value=err.message}
       }},Object.entries(chartTypes).map(([value,title])=>h('option',{value},title))):null,
       chart?h('button',{type:'button','aria-label':'图形预览',title:'图形预览','aria-expanded':shapes.value,onClick:()=>shapes.value=!shapes.value},thumbnail(item.config.mark??item.component)):null,
       shapes.value&&chart?h('div',{class:'ft-shapes'},Object.entries(chartTypes).map(([key,label])=>
         h('button',{type:'button','aria-pressed':key===(item.config.mark??item.component),onClick:()=>{
           try{if(key!==(item.config.mark??item.component))changeSelected(s,item,'换成'+label);shapes.value=false}
           catch(e){message.value=e.message}
         }},[thumbnail(key),label]))):null,
       chart&&item.config.displayLimit?h('button',{type:'button',onClick:()=>changeSelected(s,item,'显示全部')},'前 '+item.config.displayLimit+' 名 ×'):null,
       h('button',{type:'button','aria-expanded':open.value,onClick:()=>{open.value=!open.value;message.value=''}},'助手修改'),
       open.value?h('form',{class:'te-form',onSubmit:e=>{e.preventDefault();run(!!ui.assistant)}},[
         h('strong',{title:props.name},props.name),
         h('input',{'aria-label':'对选中对象说',placeholder,value:text.value,maxlength:120,
           onVnodeMounted:v=>v.el.focus(),onInput:e=>{text.value=e.target.value;message.value=''},
           onKeydown:e=>{if(e.key==='Escape'){e.stopPropagation();open.value=false}}}),
         h('button',{type:'button',disabled:pending.value||!text.value.trim(),onClick:()=>run(false)},'直接应用'),
         ui.assistant?h('button',{type:'submit',class:'mx-primary',disabled:pending.value||!text.value.trim()},pending.value?'发送中':'让助手改'):null
       ]):null,
       message.value?h('small',{role:'status'},message.value):null
     ];
   };
 }
});

export const MultiEdit=defineComponent({
 props:['state','group'],
 setup(props){
   const text=ref(''),message=ref(''),pending=ref(false);
   const s=props.state,ui=s.adapters.studio;
   async function run(agent){
     if(pending.value||!text.value.trim())return;
     const group=props.group,request=text.value.trim();
     try{
       const plan=selectionPlan(s,group.ids,request);
       if(!agent){ui.batchPreview=plan;return}
       pending.value=true;
       await ui.assistant(request,group.id,true);
       message.value='已发送，可在问答中查看进度。';
     }catch(e){message.value=e.message}
     finally{pending.value=false}
   }
   function style(label,values,action){
     return h('select',{'aria-label':label,value:'',onChange:e=>{
       text.value=action+e.target.value;e.target.value='';run(false);
     }},[h('option',{disabled:true,value:''},label),...values.map(v=>h('option',{value:v},v))]);
   }
   return ()=>h('form',{class:'te-form te-multi',onSubmit:e=>{e.preventDefault();run(!!ui.assistant)}},[
     h('strong',{title:props.group.name},'批量修改 · '+props.group.ids.length),
     props.group.ids.some(id=>s.p.nodes.some(n=>n.id===id&&compatible(n.component)))?style('图表配色',['柔和','鲜明','落日','多彩','青红'],'图表改成'):null,
     ...props.group.ids.some(id=>s.p.nodes.some(n=>n.id===id&&n.component==='ChoraFormula'))?[
       style('数字颜色',['蓝色','红色','绿色','紫色','橙色','灰色'],'指标改成'),
       style('数字字号',[18,24,32,40,48,56,64],'指标字号改为')
     ]:[],
     style('统一宽度',['20%','25%','33%','40%','50%'],'宽度改为'),
     style('统一高度',[140,200,260,320,400,480],'高度改为'),
     h('input',{'aria-label':'对框选组件说',placeholder:'例如：图表都换成饼图，指标改成蓝色',maxlength:120,value:text.value,onInput:e=>{text.value=e.target.value;message.value=''}}),
     h('button',{type:'button',disabled:pending.value||!text.value.trim(),onClick:()=>run(false)},'整组预览'),
     ui.assistant?h('button',{type:'submit',class:'mx-primary',disabled:pending.value||!text.value.trim()},'让助手一起改'):null,
     message.value?h('small',{role:'status'},message.value):null
   ]);
 }
});
