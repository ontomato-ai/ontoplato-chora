import {defineComponent,h,onMounted,onBeforeUnmount,ref,nextTick} from 'vue';
import {duplicate} from './builder.mjs';
import {compatible} from '../../src/multi/chart-mode.mjs';
import {frames,gap,parts} from '../../src/multi/free-geometry.mjs';
import {plain,uid} from '../../src/multi/model.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';

export function appearanceOf(node){
 if(compatible(node.component))return {kind:'chart',palette:node.config.palette};
 if(node.component==='ChoraFormula')return {kind:'number',color:node.cardStyle?.color,fontSize:node.cardStyle?.fontSize};
}
export function paintCards(p,ids,brush){
 const nodes=plain(p.nodes),targets=nodes.filter(n=>ids.includes(n.id));
 if(!brush||targets.length!==ids.length||targets.some(n=>appearanceOf(n)?.kind!==brush.kind))
   throw Error('请只选同类图表或数字指标。');
 for(const node of targets){
   const chart=brush.kind==='chart',style=chart?node.config:(node.cardStyle??={});
   for(const key of chart?['palette']:['color','fontSize']){
     if(brush[key]===undefined)delete style[key];else style[key]=brush[key];
   }
 }
 return nodes;
}
export function reusable(p,origin){
 return origin.nodes.filter(n=>!n.config.related&&!n.config.targetLayer&&p.sources.some(source=>
   source.id===n.source&&sameConfig(source,origin.sources.find(o=>o.id===n.source))));
}
export function paste(s,original){
 const ui=s.adapters.studio,node=duplicate(original,uid('chart'));
 delete node.panel;delete node.freeBox;
 const all=frames(s.p);
 const y=Math.max(...parts(s.p).map(i=>all.get(i.id).y+all.get(i.id).h))+gap;
 const {w,h}=original.freeBox??{w:480,h:280};
 ui.place(s,node,{x:0,y,w,h});
 nextTick(()=>ui.locate?.(node.id));
 return node.id;
}
export const ReuseDialog=defineComponent({
 props:['state','close'],
 setup({state:s,close}){
   const ui=s.adapters.studio,dialog=ref(),choices=ref([]),nodes=ref([]),loading=ref(true),error=ref('');
   let alive=true;
   async function load(id){
     loading.value=true;error.value='';nodes.value=[];
     try{
       if(id)nodes.value=reusable(s.p,await ui.readTemplate(id));
       else choices.value=await ui.listTemplates();
     }catch(e){error.value=e.message}
     finally{loading.value=false}
   }
   onMounted(()=>{dialog.value.showModal();load()});
   onBeforeUnmount(()=>{alive=false;dialog.value?.close()});
   function add(node){
     if(!alive||!s.edit.value)return;
     try{paste(s,node);close()}catch(e){error.value=e.message}
   }
   return ()=>h('dialog',{ref:dialog,class:'te-template','aria-label':'复用模板组件',onCancel:close},[
     h('header',[h('strong','复用模板组件'),h('button',{type:'button',onClick:close},'关闭')]),
     h('p','仅列出当前地图已有相同数据来源的组件。复制外观和统计设置，联动请在本图设置。'),
     ui.dataPicker?ui.dataPicker({name:'选择私有模板',label:'选择私有模板',disabled:loading.value,headers:['名称','类型'],
       list:()=>choices.value.map(t=>({id:t.id,cells:[t.name,'私有模板']})),change:load}):h('select',{'aria-label':'选择私有模板',disabled:loading.value,onChange:e=>load(e.target.value)},[
       h('option',{value:''},'选择私有模板'),...choices.value.map(t=>h('option',{value:t.id},t.name))]),
     error.value?h('p',{role:'alert'},error.value):loading.value?h('p',{role:'status'},'正在读取…'):
       !choices.value.length?h('p','暂无私有模板。'):!nodes.value.length?h('p','请选择具备相同数据来源的模板。'):
       nodes.value.map(n=>h('button',{type:'button',onClick:()=>add(n)},'添加 '+(n.name||'组件')))
   ]);
 }
});
