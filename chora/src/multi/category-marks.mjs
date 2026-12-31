import {h} from 'vue';
import {styleColors} from '../display-style.mjs';

export function categoryMarks(rows,cfg,selection,change){
 const min=Math.min(0,...rows.map(r=>r.value)),max=Math.max(0,...rows.map(r=>r.value));
 const scale=100/(max-min||1),zero=-min*scale;
 const selected=new Set(JSON.parse(selection||'[]'));
 const color=cfg.palette?styleColors(cfg.palette,rows.length)[0]:'var(--action,#1866cf)';
 return h('div',{class:'cm-series','data-series':cfg.mark},rows.map(({name,value})=>{
   const label=String(Number(value.toPrecision(12)));
   const active=selected.has(name),end=zero+value*scale;
   const click=()=>change(JSON.stringify(active?[...selected].filter(x=>x!==name):[...selected,name]));
   return h('button',{type:'button','aria-pressed':active,onClick:click,key:name,title:name+' · '+label},[
     h('span',name),h('i',{'aria-hidden':'true',style:{'--cm-color':color,'--cm-start':Math.min(zero,end)+'%',
       '--cm-length':Math.abs(value)*scale+'%','--cm-end':end+'%','--cm-zero':zero+'%'}},[h('b'),h('em')]),
     h('span',label)
   ]);
 }));
}
