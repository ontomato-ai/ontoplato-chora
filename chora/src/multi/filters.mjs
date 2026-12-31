import {categoryValue,itemLabel} from '../business-labels.mjs';
import {defineComponent,h,inject,ref} from 'vue';
import {contextKey} from './state.mjs';
import {byId,keySelector} from './model.mjs';

const dateStart=v=>Date.parse(v+'T00:00:00+08:00');
function control(kind){
  return defineComponent({name:kind,props:['node'],setup(props){
    const s=inject(contextKey,null),n=props.node,error=ref('');
    if(!s||!n)return ()=>h('p','请在地图的数据节点中绑定字段');
    const field=n.config.dimension;
    const source=byId(s.p.sources,n.source);
    const name=itemLabel(source,n);
    const show=v=>String(categoryValue(source.display?.labels?.[field],v));
    const apply=(value,label)=>s.set(n.id,value?{owner:n.id,source:n.source,field,label:name+' · '+label,...value}:null);
    function range(filter,date,single){
      const raw=filter?.bounds??['',''];
      function change(i,v){
        const bounds=single?[v,v]:raw.with(i,v);
        const [a,b]=bounds.map(x=>x===''?null:date?dateStart(x):Number(x));
        error.value='';
        if(a!=null&&b!=null&&a>b){error.value='起点不能大于终点';return false}
        apply(a===null&&b===null?null:{bounds,time:date,range:[a??-Infinity,b===null?Infinity:b+(date?86400000-1:0)]},
          single?v:bounds.map(x=>x||'不限').join(' – '));
        return true;
      }
      return raw.slice(0,single?1:2).map((value,i)=>h('input',{type:date?'date':'number',step:date?1:'any',value,
        placeholder:i?'上限':'下限','aria-label':name+(single?'':i?'截止':'起始'),
        onChange:e=>{if(!change(i,e.target.value))e.target.value=value}}));
    }
    function selector(filter,rows){
      const {initialValue,labelField,flagField}=n.config;
      const selected=filter?.values?.[0]??initialValue;
      const current=rows.find(r=>r[field]===selected);
      const flagLabel=byId(s.p.sources,n.source).display?.labels?.[flagField];
      const named=flagLabel?.match(/^1\s+([^，,]+)[，,]\s*0\s+([^，,]+)$/u);
      function flag(r){
        if(!flagField)return '';
        const value=r[flagField];
        if(![true,false,0,1].includes(value))return '状态不可用';
        return named?named[value?1:2]:flagLabel+' · '+(value?'是':'否');
      }
      const options=rows.map(r=>{
        const label=labelField?r[field]+'　'+r[labelField]:String(r[field]);
        return h('option',{value:String(r[field]),key:r[field]},label);
      });
      return h('div',{class:'mx-key-choice'},[
        s.edit.value&&s.adapters.studio?.dataPicker?s.adapters.studio.dataPicker({
          name,value:String(selected),label:current?.[labelField]??String(selected),disabled:!rows.length,
          headers:[field,labelField,flagField].filter(Boolean).map(k=>source.display?.labels?.[k]||k),
          list:()=>rows.map(r=>({id:String(r[field]),cells:[r[field],...labelField?[r[labelField]]:[],...flagField?[flag(r)]:[]]})),
          change:v=>{const row=rows.find(r=>String(r[field])===v);if(row)apply(row[field]===initialValue?null:{values:[row[field]]},v)}
        }):h('select',{'aria-label':name,value:String(selected),disabled:!rows.length,onChange:e=>{
          const row=rows[e.target.selectedIndex];
          if(row)apply(row[field]===initialValue?null:{values:[row[field]]},String(row[field]));
        }},options),
        current?h('small',flagField?flag(current):String(selected)):h('small',{role:'alert'},'所选对象不可用，请重新选择'),
        h('button',{type:'button','aria-label':'重置'+name,disabled:!filter,onClick:()=>apply(null)},'重置')
      ]);
    }
    function categories(filter,rows){
      const selected=filter?.values??[];
      const choices=[...new Set([...selected,...rows.map(r=>r[field])])].filter(v=>['string','boolean','number'].includes(typeof v)&&v!=='');
      function choose(v){
        const values=selected.includes(v)?selected.filter(k=>k!==v):n.config.multiple===false?[v]:[...selected,v];
        apply(values.length?{values}:null,values.map(show).join('、'));
      }
      return choices.length?choices.map(v=>h('button',{type:'button','aria-pressed':selected.includes(v),onClick:()=>choose(v)},show(v))):'暂无可选值';
    }
    return ()=>{
      const f=s.filters.get(n.id),rows=s.views.value[n.id].rows;
      if(!field||rows.length&&!rows.some(r=>Object.hasOwn(r,field)))return h('p',{role:'alert'},'请选择可读字段');
      if(keySelector(n))return selector(f,rows);
      const body=kind==='ChoraTextControl'?h('input',{type:'search',value:f?.text??'','aria-label':name,
        placeholder:n.config.placeholder||'输入关键词',onInput:e=>{const text=e.target.value;apply(text?{text}:null,text)}}):
        kind==='ChoraCategoryControl'?categories(f,rows):range(f,kind!=='ChoraNumericControl',kind==='ChoraDateControl');
      return h('div',{class:'mx-row mx-input'},[body,f?h('button',{onClick:()=>s.clear(n.id)},'清除'):null,
        error.value?h('span',{role:'alert'},error.value):null]);
    };
  }});
}
export const ChoraTextControl=control('ChoraTextControl'),ChoraCategoryControl=control('ChoraCategoryControl'),
  ChoraDateControl=control('ChoraDateControl'),ChoraDateRangeControl=control('ChoraDateRangeControl'),
  ChoraNumericControl=control('ChoraNumericControl');
