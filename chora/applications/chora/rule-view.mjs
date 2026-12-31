import {h} from 'vue';
import {members} from '../../src/multi/model.mjs';
import {titleOf,origins,affected,scopes,ruleFor,describeRule,candidatePlan,previewRows} from './rules.mjs';

const button=(text,onClick,props={})=>h('button',{type:'button',onClick,...props},text);
function select(label,value,items,change){
 return h('label',[label,h('select',{'aria-label':label,value,onChange:e=>change(e.target.value)},items.map(([key,text])=>h('option',{value:key},text)))]);
}
function sourceLabel(p,t){
 return (p.maps.includes(t)?'圈选 / 视野 · ':t.type?'点击 · ':'选择 · ')+titleOf(p,t);
}
export function toggleTarget(ui,id){
 const r=ui.rule;
 if(!r||r.scope!=='targets')return false;
 if(id===r.from&&!ui.layerTrigger){ui.notice='来源自身无需再次选择。';return true}
 r.targets=r.targets.includes(id)?r.targets.filter(v=>v!==id):[...r.targets,id];
 ui.notice='';ui.samples=null;return true;
}
function load(s,rule){
 const ui=s.adapters.studio;
 ui.mode='联动';ui.layerTrigger=s.p.layers.some(l=>l.id===rule.from);ui.rule=rule;ui.samples=null;ui.notice='';
 ui.base=JSON.stringify(s.p.filterBindings);
}
export function startRule(s,item){
 const rule=ruleFor(s.p,item.id);
 if(rule.scope!=='targets'){rule.scope='targets';rule.targets=[]}
 load(s,rule);
}
export function ruleBadge(s,item){
 const ui=s.adapters.studio,r=ui.rule;
 if(ui.mode!=='联动'||r?.scope!=='targets')return null;
 const list=item.component?[item]:s.p.layers.filter(l=>l.map===item.id);
 return h('div',{class:'te-targets'},[
   item.id===r.from||list.some(v=>v.id===r.from)?h('strong',{'data-wire-source':r.from,title:'拖到目标连线，点击连线断开，也可以点选目标'},'联动来源 · 拖出连线'):null,
   ...list.filter(v=>v.id!==r.from||v.type).map(v=>button((r.targets.includes(v.id)?'✓ ':'＋ ')+titleOf(s.p,v),
     e=>{e.stopPropagation();toggleTarget(ui,v.id)},{'aria-pressed':r.targets.includes(v.id),'data-rule-target':v.id}))
 ]);
}
function menu(s){
 const ui=s.adapters.studio,p=s.p,froms=origins(p);
 const rules=froms.map(t=>[t,ruleFor(p,t.id)]).filter(([,r])=>r.scope!=='global');
 const fresh=froms.find(t=>!rules.some(([v])=>v===t))??froms[0];
 const sample=p.nodes[0]??p.layers[0];
 const example=sample&&p.maps.length===1?'框选时只更新'+titleOf(p,sample):'使用完整的地图或组件名称';
 return [
   h('header',[h('strong','筛选联动'),button('＋ 设置规则',()=>load(s,ruleFor(p,fresh.id)),{disabled:!fresh})]),
   h('small','默认联动所有关联内容。圈选与按视野筛选共用地图规则。'),
   ...rules.map(([t,r])=>{
     const names=affected(p,r).map(n=>titleOf(p,n));
     const summary=names.slice(0,2).join('、')+(names.length>2?' 等 '+names.length+' 项':'');
     return button([h('strong',sourceLabel(p,t)),h('small','→ '+scopes[r.scope]+(summary?' · '+summary:''))],
       ()=>load(s,r),{class:'cr-row',title:names.join('、')});
   }),
   h('details',[h('summary','默认联动 · '+(froms.length-rules.length)+' 个来源'),
     ...froms.filter(t=>!rules.some(([v])=>v===t)).map(t=>button(sourceLabel(p,t),()=>load(s,ruleFor(p,t.id)),{class:'cr-row'}))]),
   h('strong','用一句话设置'),
   h('textarea',{placeholder:example,'aria-label':'描述联动',value:ui.description,onInput:e=>ui.description=e.target.value}),
   button('预览建议',()=>{try{load(s,describeRule(p,ui.description))}catch(e){ui.notice=e.message}}),
   h('small','支持按名称设置指定目标、不联动、只高亮或恢复默认。确认后才生效。')
 ];
}
function editor(s,r){
 const ui=s.adapters.studio,p=s.p,froms=origins(p);
 const from=froms.find(t=>t.id===r.from);
 const picked=affected(p,r);
 const names=picked.map(n=>titleOf(p,n));
 function process(apply){
   try{
     if(ui.base!==JSON.stringify(p.filterBindings))throw Error('规则已变化，请返回重新选择。');
     const plan=candidatePlan(p,r);
     if(!apply){ui.samples=previewRows(s,plan);ui.notice='按当前筛选试算，未修改地图。';return}
     p.filterBindings=plan.filterBindings;
     ui.rule=null;ui.samples=null;ui.notice='已应用，可撤销。保存草稿后保留修改。';
   }catch(e){ui.notice=e.message}
 }
 return [
   h('div',{class:'te-rule-actions'},[
     button('取消选择',()=>{ui.rule=null;ui.notice='';ui.samples=null}),
     button('试算效果',()=>process(false)),button('应用规则',()=>process(true),{class:'mx-primary'})
   ]),
   ui.dataPicker?h('label',['操作来源',ui.dataPicker({name:'操作来源',value:r.from,label:from&&sourceLabel(p,from),headers:['操作对象','所属来源'],
     list:()=>froms.map(t=>({id:t.id,cells:[sourceLabel(p,t),p.sources.find(a=>a.id===t.source)?.name||'地图']})),change:v=>load(s,ruleFor(p,v))})]):select('操作来源',r.from,froms.map(t=>[t.id,sourceLabel(p,t)]),v=>load(s,ruleFor(p,v))),
   select('响应方式',r.scope,Object.entries(scopes).filter(([k])=>k!=='self'||from?.type),scope=>{
     r.scope=scope;ui.samples=null;ui.notice='';
   }),
   r.scope==='targets'?[h('small','勾选目标，或点击画布上的组件、点或线。蓝框标记组件，橙色标记可高亮的图层。'),
     ...members(p).filter(n=>n.id!==r.from||n.type).map(n=>h('label',{class:'cr-option'},[
       h('input',{type:'checkbox',checked:r.targets.includes(n.id),onChange:()=>toggleTarget(ui,n.id)}),
       (n.type?'图层 · ':'组件 · ')+titleOf(p,n)]))]:null,
   h('section',[h('strong','预计影响'),h('p',r.scope==='view'?'这个来源不再触发联动。':names.join('、')||'还没有目标'),
     r.scope==='highlight'?h('small','只突出命中对象，不改变统计数量。'):from?.type&&from.action!=='filter'&&r.scope!=='self'?h('small','点选图层时，其他图层高亮，统计按命中结果更新。'):null]),

   ui.samples?h('section',[h('strong','筛选记录数 · 当前 → 调整后'),...ui.samples.map(v=>h('p',v.name+'　'+v.before+' → '+v.after+(v.marked==null?'':'，高亮 '+v.marked))) ]):null,
   button('恢复默认联动',()=>{r.scope='global';r.targets=[];ui.samples=null;ui.notice='点击应用规则后恢复全局联动。'})
 ];
}
export function linkSettings(s){
 const ui=s.adapters.studio;
 return h('div',{class:'cr-panel'},[...ui.rule?editor(s,ui.rule):menu(s),ui.notice?h('p',{role:'status'},ui.notice):null]);
}
export function incoming(s,node){
 const p=s.p,ui=s.adapters.studio;
 const triggers=origins(p).filter(t=>affected(p,ruleFor(p,t.id)).some(n=>n.id===node.id));
 return h('details',{class:'cr-panel'},[h('summary','影响此组件的操作 · '+triggers.length),
  ...triggers.map(t=>button(sourceLabel(p,t),()=>load(s,ruleFor(p,t.id)),{class:'cr-row'})),
  button('设置联动',()=>{ui.mode='联动';ui.rule=null;ui.notice=''})]);
}
