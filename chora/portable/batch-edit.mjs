import {placementIntent} from './display-intent.mjs';
import {chatTarget,spatialMap} from './chat-targets.mjs';
import {compatible} from '../src/multi/chart-mode.mjs';
import {distribute,positionNames} from '../src/multi/free-arrange.mjs';
import {plain,kinds,nameOf,widgetKinds} from '../src/multi/model.mjs';
import {canonical} from '../src/multi/contract.mjs';
import {moveWidgets,avoidOverlap,frames,materialize,parts,aligned,updateFrames} from '../src/multi/free-geometry.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {selectedEdit} from './selected-edit.mjs';
import {portablePlan} from './protocol.mjs';

export const splitCommands=text=>text.replace(/[。！]$/,'').split(/[，,；;。\n]+|然后|并且|同时/).map(t=>t.trim()).filter(Boolean);
const normalize=v=>v.replace(/[“”「」\s]/g,'').replace(/（[^）]*）$/,'');
const positions={顶部:'top',上面:'top',顶端:'top',底端:'bottom',上方:'top',左边:'left',左侧:'left',右边:'right',右侧:'right',底部:'bottom',下面:'bottom',下方:'bottom',中间:'middle',中央:'middle',居中:'middle'};
const slots={maps:'地图',nodes:'组件',layers:'图层'};
export function objects(p){
 const aliases=positionNames(p);
 return Object.entries(slots).flatMap(([key,kind])=>p[key].map((item,i)=>{
   const label=item.name||kind+(i+1);
   const type=key==='maps'?'地图':key==='nodes'?widgetKinds[canonical(nameOf(item.component))]:kinds[item.type];
   const map=p.maps.find(m=>m.id===item.map)?.name;
   const nick=[label,...aliases.get(item.id)??[],kind+(i+1),type,kind,...map?[map+label]:[],
     ...type==='指标'?['指标卡']:[],...item.type==='Column'?['柱子','三维柱子']:[]];
   return {key,kind,id:item.id,label,index:i+1,type,nick:nick.filter(Boolean).flatMap(v=>[normalize(v),v.replace(/[“”「」\s]/g,'')]).filter(Boolean)};
 }));
}
function resolve(list,phrase){
 const matches=list.flatMap(o=>o.nick.filter(t=>phrase.startsWith(t)).map(t=>({o,t}))).sort((a,b)=>b.t.length-a.t.length);
 if(!matches.length)throw Error('没有找到“'+phrase+'”对应的对象，请使用目录里的名称。');
 const {o,t}=matches[0];
 if(matches.some(m=>m.t===t&&m.o.id!==o.id))throw Error(t+' 有多个，请使用完整名称或编号。');
 return {o,action:phrase.slice(t.length).replace(/^的/,'')};
}
function dock(plan,moves,protectedIds){
 if(plan.freeBoard||!(plan.maps.length>1||plan.panels?.length||plan.nodes.some(n=>n.side||n.panel)))return false;
 const targets=plan.nodes.filter(n=>moves.has(n.id));
 if(targets.length!==moves.size||targets.some(n=>moves.get(n.id)==='middle'))return false;
 const incoming=new Set();
 for(const n of targets){
   const side=moves.get(n.id);
   const panel=plan.panels?.find(a=>a.id===n.panel);
   if(panel?.component!=='ChoraFloatingPanel'&&((panel?panel.side:n.side)??'bottom')===side)continue;
   incoming.add(n);
   delete n.panel;
   n.side=side;
   if(['top','bottom'].includes(side)&&['split','primary'].includes(n.layout))delete n.layout;
 }
 // Preserve the leading positions of protected cards, then prioritize incoming cards.
 for(const side of new Set([...incoming].map(n=>n.side))){
   const column=plan.nodes.filter(n=>!n.panel&&n.side===side);
   const existing=column.filter(n=>!incoming.has(n));
   const start=existing.findLastIndex(n=>protectedIds.has(n.id))+1;
   const ordered=[...existing.slice(0,start),...column.filter(n=>incoming.has(n)),...existing.slice(start)];
   let index=0;
   plan.nodes=plan.nodes.map(n=>!n.panel&&n.side===side?ordered[index++]:n);
 }
 return true;
}
function place(plan,moves){
 const zones={top:[],bottom:[],left:[],right:[],middle:[]};
 for(const v of parts(plan)){
   const side=moves.get(v.id)??(v.component?(/Formula$/.test(v.component)?'top':Object.hasOwn(zones,v.side)?v.side:'bottom'):'middle');
   zones[side].push(v);
 }
 function rows(list,y,x,w,cols,height){
   for(let i=0;i<list.length;i+=cols){
     const cells=list.slice(i,i+cols);
     const width=Math.floor((w-12*(cells.length-1))/cells.length);
     cells.forEach((v,j)=>v.freeBox={x:x+j*(width+12),y,w:width,h:height});
     y+=height+12;
   }
   return y;
 }
 const top=rows(zones.top,0,0,1000,3,zones.top.some(i=>!i.component)?360:160);
 const sideWidth=items=>items.length?items.some(v=>!v.component)?320:260:0;
 const a=sideWidth(zones.left),b=sideWidth(zones.right);
 const side=(list,x)=>rows(list,top,x,sideWidth(list)-12,1,list.length>1?250:510);
 const end=Math.max(side(zones.left,0),side(zones.right,1000-b),
   rows(zones.middle,top,a,1000-a-b,a&&b?1:2,510));
 rows(zones.bottom,end,0,1000,2,340);
 plan.freeBoard=true;
}
function alter(s,p,o,action){
 const ui=s.adapters.studio;
 if(ui.locked.has(o.id))throw Error(o.label+' 已锁定。');
 const state={p,active:{value:o.id},runtime:s.runtime,adapters:{studio:{mode:o.kind,selected:o.id,mapId:o.id,bases:ui.bases,locked:ui.locked}}};
 const edit=selectedEdit(state,action,true);
 if(!edit)throw Error(o.label+' 无法应用“'+action+'”，请核对属性。');
 return edit.next;
}
function command(list,part,chat,index){
 const clean=part.replace(/[“”「」\s]/g,'').replace(/^(?:请)?(?:帮我)?(?:再)?(?:把|将)?/,'');
 const op=/^(.*?)(?:和|与|、)(.+?)(左对齐|右对齐|顶对齐|底对齐|水平居中|垂直居中|等宽|等高)$/.exec(clean);
 if(op){
   const pair=op.slice(1,3).map(name=>resolve(list,name));
   if(pair.some(m=>m.action||m.o.key==='layers')||pair[0].o.id===pair[1].o.id)throw Error('请选择两个不同的地图或组件。');
   return {align:op[3],ids:pair.map(v=>v.o.id)};
 }
 if(chat){
   const move=placementIntent(clean);
   if(move)return chatTarget(chat.p,list,move.phrase.replace(/的$/,''),move.action,positions[move.position],index,chat.picks[index]);
   const style=/^(.+?)((?:不透明度|透明度|半径|线宽|字号|颜色|配色|大小|标题|宽度|高度|底图|描边颜色|文字颜色|标签)?(?:改成|改为|调到|设为|设置为|调成|换成|切换到|改名为|重命名为).+|隐藏|显示|置顶|置底|上移|下移)$/.exec(clean);
   const visibility=/^(隐藏|显示)(.+)$/.exec(clean);
   if(!style&&visibility)return chatTarget(chat.p,list,visibility[2],visibility[1],null,index,chat.picks[index]);
   const target=style;
   if(target){
     const phrase=target[1].replace(/的$/,'');
     const action=clean.slice(target[1].length);
     return chatTarget(chat.p,list,phrase,action,null,index,chat.picks[index]);
   }
 }
 const {o,action}=resolve(list,clean);
 const pos=/^(?:放在|移到|放到|放|移动到|挪到|置于|摆在)(?:地图)?(顶部|上方|左边|左侧|右边|右侧|底部|下方|下面|中间|中央|居中)$/.exec(action);
 if(pos&&o.key!=='layers')return {o,side:positions[pos[1]]};
 if(!action)throw Error('请说明如何修改'+o.label);
 return {o,action};
}
export function batchPlan(s,text){
 return displayPlan(s,text,2);
}
function namedLayerEdit(text){
 if(/[?？]|不要|如果|能否|是否|别把|取消|禁止|保存|发布|删除|新建|覆盖|不想|不改|别改/.test(text))return null;
 const parts=text.split(/[，,；;]/);
 if(parts.length>12)return null;
 const changes=[];
 for(const part of parts){
   const m=/^(?:再|只|接着|然后|同时)?(?:把|将)?([\p{L}\d_-]+?)(?:这一层|那一层|图层)?的?(圆点半径|点半径|半径|大小|尺寸|线宽|不透明度|透明度|颜色|圆点|点位|热区半径)(?:给我)?(?:调整为|调整到|调成|改成|改为|调到|设为|设置为|换成|换为|设成|用)(\d+(?:\.\d+)?(?:%|像素|px|米)?|[\p{Script=Han}]{1,4}色)$/u.exec(part.trim());
   if(!m)return null;
   const [,name,key,value]=m;
   changes.push({name,key,value:value.replace(/px$/,'像素')});
 }
 return {type:'layers',changes};
}
function layerAction(plan,{name,key,value}){
 const matches=plan.layers.filter(l=>l.name===name||l.name===name+'图层');
 if(matches.length!==1)throw Error('请核对图层名称，未找到唯一的“'+name+'”。');
 const layer=matches[0];
 if(/^(?:圆点|点位|圆点半径|点半径)$/.test(key)&&(layer.type!=='Point'||layer.icon))
   throw Error('请指定圆点图层。');
 const attr=/^(?:圆点|点位)$/.test(key)?'颜色':layer.type==='Point'&&key.endsWith('半径')&&key!=='热区半径'?'大小':key;
 if((attr==='颜色')!==value.endsWith('色'))throw Error('请核对属性和值。');
 return layer.name+attr+'改为'+value;
}
export function mapStyleCommand(plan,command){
 if(command.type==='layers')return command.changes.map(c=>layerAction(plan,c)).join('，');
 if(command.type==='base'&&plan.maps.length===1)return '地图换成'+command.value+'底图';
 if(command.type==='point'){
   const points=plan.layers.filter(l=>l.type==='Point'&&!l.icon&&l.visible!==false&&
     (!command.layer||[l.name,l.name?.replace(/图层$/,'')].includes(command.layer)));
   if(points.length===1)return points[0].name+command.value;
 }
 throw Error('请明确要修改的地图或圆点图层名称。');
}
export function chatPreviewPlan(s,text,picks={}){
 return displayPlan(s,text,1,{p:s.p,picks});
}
// Keep the original utterance for semantic resolution. Only explicit edits can produce operations.
function chatClauses(text){
 const chunks=[],holds=[];
 const action=/放|移到|移动|挪|搁|搬|留给|移至|摆|置于|改为|改成|调到|设为|换成|切换|隐藏|显示|上移|下移|置顶|置底|对齐/;
 // A connective is a boundary only after a completed action, never inside a subject.
 const clauses=[];
 for(const sentence of text.split(/[，,；;。！\n]+/)){
   let current='';
   for(const word of sentence.split(/(然后|并且|同时)/)){
     if(/^(然后|并且|同时)$/.test(word)&&(!current||action.test(current)&&/(?:侧|边|面|方|部|端|央|间|对齐|等宽|等高|底图|像素|%|色|\d)$/.test(current.trim()))){
       if(current.trim())clauses.push(current.trim());
       current='';
     }else current+=word;
   }
   if(current.trim())clauses.push(current.trim());
 }
 for(const part of clauses){
   const keep=/^(.+?)(?:别动|别改|不要动|不要改|保持不变|维持原样)$/.exec(part);
   if(keep){
     const phrase=keep[1].trim();
     if(/^(?:某个|那个|这个)?(?:地方|位置|区域|部分)$/.test(phrase))throw Error('请明确需要保持不变的对象。');
     holds.push(phrase);
   }else if(/^(?:我想看|我想知道|方便|以便|为了|因为|这样能)/.test(part)&&!action.test(part)){
     continue;
   }else{
     if(/别动|别改|不要|不改|不用改|禁止|别把|别将|不需要|不允许/.test(part))throw Error('请明确要修改和要保留的对象。');
     chunks.push(part);
   }
 }
 return {chunks,holds};
}
function displayPlan(s,text,minimum,chat){
 if(text.length>600)throw Error('修改要求过长，请分次预览。');
 const list=objects(s.p);
 const {chunks,holds=[]}=chat?chatClauses(text):{chunks:splitCommands(text)};
 if(chunks.length<minimum||chunks.length+holds.length>12||/保存|发布|删除|授权|数据源|脚本|取消/.test(text)||(!chat&&/覆盖|不要|别改|不改/.test(text)))
   throw Error('请用逗号分开 '+minimum+' 至 12 项显示或布局修改，不包含保存、发布或权限操作。');
 const ops=chunks.map((part,i)=>command(list,part,chat,i));
 const guards=holds.map((phrase,i)=>{
   const index=chunks.length+i;
   const map=spatialMap(s.p,list,phrase);
   return map?{o:map}:chatTarget(s.p,list,phrase,'保持不变',null,index,chat.picks[index]);
 });
 const choices=[...ops,...guards].filter(op=>op.options);
 if(choices.length)return {choices:choices.map(row=>({...row,context:text}))};
 const protectedIds=new Set(guards.map(g=>g.o.id));
 if(ops.some(op=>protectedIds.has(op.o?.id)||op.ids?.some(id=>protectedIds.has(id))))throw Error('修改与保留要求冲突，请重新确认。');
 const lines=ops.map((op,i)=>op.line??chunks[i]);
 const moves=new Map();
 for(const {o,side} of ops)if(side){
   if(moves.has(o.id))throw Error('请为每个对象指定一个位置。');
   moves.set(o.id,side);
 }
 let next=plain(s.p);
 const local=!!next.freeBoard&&moves.size>0&&[...moves].every(([id,side])=>side!=='middle'&&next.nodes.some(n=>n.id===id));
 if(local)moveWidgets(next,moves);
 else if(moves.size&&!dock(next,moves,protectedIds)){
   const flags=parts(next).map(i=>i.freeBox);
   if(flags.some(f=>f?.locked))throw Error('请先解锁位置再重新排版。');
   place(next,moves);
   parts(next).forEach((i,n)=>{if(flags[n]?.group)i.freeBox.group=flags[n].group});
 }
 for(const {o,action,ids,align} of ops){
   if(action){
     const previous=next.freeBoard&&o.key!=='layers'?frames(next):null;
     next=alter(s,next,o,action);
     if(previous&&s.adapters.studio.avoid!==false){
       const frame=frames(next).get(o.id);
       if(!sameConfig(frame,previous.get(o.id)))updateFrames(next,avoidOverlap(previous,new Map([[o.id,frame]])));
     }
   }
   if(align){
     materialize(next);
     const boxes=aligned(ids.map(id=>parts(next).find(i=>i.id===id).freeBox),align);
     const edits=new Map(ids.map((id,i)=>[id,boxes[i]]));
     const horizontal=['顶对齐','底对齐','垂直居中'].includes(align);
     updateFrames(next,s.adapters.studio.avoid===false?edits:avoidOverlap(frames(next),edits,horizontal?'x':'y'));
   }
 }
 if(protectedIds?.size)for(const {id,key} of list){
   if(protectedIds.has(id)&&!sameConfig(s.p[key].find(v=>v.id===id),next[key].find(v=>v.id===id)))
     throw Error('预览会改变要求保留的对象，请核对。');
 }
 if(sameConfig(next,s.p))throw Error('当前已经是这些设置了。');
 return {base:JSON.stringify(s.p),next:portablePlan(next),lines,docked:moves.size>0&&!next.freeBoard,arranged:moves.size>0&&!!next.freeBoard,
   protectedIds:[...protectedIds??[]],local,fixedSize:[...local?next.nodes.filter(n=>!moves.has(n.id)).map(n=>n.id):[],
     ...ops.filter(op=>op.align||/^高度/.test(op.action)).flatMap(op=>op.ids??[op.o.id])]};
}
export function applyBatch(s,batch){
 if(!s.edit.value||batch.base!==JSON.stringify(s.p))throw Error('地图已变化，请重新预览。');
 if(batch.selection&&!sameConfig(batch.selection,s.adapters.studio.multi?.ids))throw Error('选择已变化，请重新框选。');
 const next=portablePlan(batch.next);
 const locked=s.adapters.studio.locked;
 if(s.p.layers.some((l,i)=>locked.has(l.id)&&!sameConfig(l,next.layers[i])))throw Error('图层锁定状态已变化，请重新预览。');
 for(const key of ['sources','relations','filterBindings','links','controls','panels']){
   const expected=batch.binding&&['sources','relations'].includes(key)?batch.binding.plan[key]:s.p[key];
   if(!sameConfig(expected,next[key]))throw Error('数据绑定发生变化，请重新预览。');
 }
 if(batch.binding){
   for(const source of next.sources)
     if(!s.p.sources.some(existing=>existing.id===source.id))s.rows[source.id]=batch.binding.data[source.id];
   s.p.sources=next.sources;
   s.p.relations=next.relations;
 }
 s.p.nodes=next.nodes;
 s.p.layers=next.layers;
 if(next.freeBoard)s.p.freeBoard=true;
 if(next.freeTheme)s.p.freeTheme=next.freeTheme;
 for(const m of s.p.maps)Object.assign(m,next.maps.find(v=>v.id===m.id));
}

// An explicit set of canvas IDs, never names from an assistant response.
export function spoken(text){
 return text.replace(/^(?:请)?(?:帮我)?(?:把|将)?(?:框选的|选中的|这些|这几个|这几张)?/,'')
   .replace(/(图表|指标卡?|组件)(?:的)?(?:颜色|配色)?(?:全部|都|统一|一起)?(?:调成|换成|改为|设成|设置成|改成)/g,'$1改成')
   .replace(/(?:的)?(?:字号|字体大小)(?:调到|改成|设为|调整到|调整为)?(\d+)(?:号|像素|px)?/g,'字号改为$1')
   .replace(/(?:都|统一|一起)?(?:一样宽|宽度一致|统一宽度)$/,'等宽')
   .replace(/(?:都|统一|一起)?(?:一样高|高度一致|统一高度)$/,'等高')
   .replace(/(?:横向|水平)均匀(?:分布|排开)/,'水平等间距')
   .replace(/(?:纵向|竖向|垂直)均匀(?:分布|排开)/,'垂直等间距')
   .replace(/(?:全部|都|统一|一起)?(?:靠左对齐|左边对齐)$/,'左对齐')
   .replace(/(?:换成|改成)(柔和|鲜明|落日|青红|多彩)(?:配色|色系)/,'改成$1');
}
export function selectionPlan(s,ids,text){
 if(!Array.isArray(ids)||ids.length<2||new Set(ids).size!==ids.length||!s.p.freeBoard)throw Error('请重新框选组件。');
 if(typeof text!=='string'||text.length>120||/保存|发布|删除|权限|覆盖|脚本|取消|不要|别改|数据源|无法|不能|失败/.test(text))throw Error('请只描述要修改的显示效果。');
 const list=objects(s.p).filter(o=>ids.includes(o.id)&&o.key!=='layers');
 if(list.length!==ids.length)throw Error('所选组件已变化，请重新框选。');
 let next=plain(s.p);
 const lines=[],edits=new Map();
 const before=frames(next);
 for(const part of splitCommands(text)){
   const raw=spoken(part.replace(/[“”「」\s]/g,'').replace(/^(?:请)?(?:帮我)?(?:把|将)?(?:当前)?(?:所选|选中|框选|这些|这几张)?的?(?:所有|全部)?(?:组件们?)?的?/,''));
   if(/^(?:图表|图|指标卡?)?(?:统一(?:一下)?(?:风格|样式|配色)|样式一致|配色一致)$/.test(raw)){
     const first=next.nodes.find(n=>n.id===ids[0]);
     const brush=first&&s.adapters.studio.appearanceOf?.(first);
     next.nodes=s.adapters.studio.paintCards(next,ids,brush);
     lines.push('统一样式 · 沿用首个所选组件的颜色或字号');continue;
   }
   const named=list.filter(o=>raw.startsWith(normalize(o.label))&&normalize(o.label)&&!['图表','指标','地图','表格'].includes(o.label))
     .sort((a,b)=>normalize(b.label).length-normalize(a.label).length);
   const name=named.length?normalize(named[0].label):'';
   if(name&&named.length>1&&normalize(named[1].label)===name)throw Error('名称重复，请使用统一的修改要求。');
   const match=/^(图表|指标卡?|地图|表格)?(?:都|一起|统一|全部|均)?的?(.+)$/.exec(raw.slice(name.length));
   if(!match)throw Error('请描述要修改的属性。');
   const [,type,op]=match;
   const targets=name?[named[0]]:list.filter(o=>!type||(type==='图表'?compatible(next.nodes.find(n=>n.id===o.id)?.component):type==='地图'?o.key==='maps':type==='表格'?o.type==='表格':o.type==='指标'));
   if(!targets.length||/放在|放到|移动到|移到|改名|标题|重命名/.test(op))throw Error('请检查选择范围和显示属性。');
   if(/^(左对齐|右对齐|顶对齐|底对齐|水平居中|垂直居中|等宽|等高|水平等间距|垂直等间距)$/.test(op)){
     const ordered=ids.filter(id=>targets.some(o=>o.id===id));
     const spacing=op.endsWith('等间距');
     if(ordered.length<(spacing?3:2))throw Error('请多选几个组件再排版。');
     const boxes=frames(next),list=ordered.map(id=>boxes.get(id));
     const values=spacing?distribute(list,op.startsWith('水平')?'x':'y'):aligned(list,op);
     updateFrames(next,new Map(ordered.map((id,i)=>[id,values[i]])));
     lines.push(ordered.length+' 个对象 · '+op);continue;
   }
   for(const o of targets){
     next=alter(s,next,o,op);
     lines.push(o.label+' · '+op);
   }
 }
 for(const [id,f] of frames(next))if(!sameConfig(f,before.get(id)))edits.set(id,f);
 if(edits.size&&s.adapters.studio.avoid!==false){
   const moved=avoidOverlap(before,edits);
   if([...moved].some(([id,f])=>!ids.includes(id)&&!sameConfig(f,before.get(id))))throw Error('会挤到未选中的组件，请先留出空间。');
   updateFrames(next,moved);
 }
 if(!lines.length||sameConfig(s.p,next))throw Error('没有可应用的变化。');
 return {base:JSON.stringify(s.p),lines,next:portablePlan(next),arranged:false,selection:[...ids]};
}
export function selectionReply(s,ids,request,reply){
 const original=selectionPlan(s,ids,request);
 const normalized=reply.replace(/[。！]$/,'')
   .replace(/[，,](?:并)?(?:保持|保留)(?:其余|其他|原有|原始|其中的?|其中|现有|当前|图中|组件中|原)?(?:的)?(?:数值|数据|设置|配置)(?:不变)?$/,'')
   .replace(/地图(?:1|一)?(?:的底图)?(?:改用|改为|换成|切换为|设为|改成)(深色|浅色|街道)(?:底图)?/g,'地图换成$1底图')
   .replace(/(?:地图的?)?底图(?:切换为|换成|改为|设为|改成)(深色|浅色|街道)(?:底图)?/g,'地图换成$1底图')
   .replace(/指标(?:卡)?(?:组件)?(?:的)?(?:数字|数值|文字)?(?:颜色)?(?:设置为|设为|改为|改成|换成)/g,'指标改成')
   .replace(/(深色底图|浅色底图|街道底图)和(?=指标)/,'$1，指标');
 const result=selectionPlan(s,ids,normalized);
 if(!sameConfig(original.next,result.next))throw Error('助手建议与要求不一致，未修改。');
 return original;
}

export function currentMapCommand(question){
 const text=question.trim().replace(/[。！]$/,'').replace(/^(?:请)?(?:帮我)?/,'');
 const delivery=text.replace(/^(?:现在|先|再|麻烦你|麻烦|请你)(?:帮我)?/,'');
 if(/^(?:把|将)?(?:这张图|这幅图|这张地图|当前地图|当前这张图)?(?:存成|存为|保存成|保存为|存个|存一份)(?:一份)?(?:私有)?草稿(?:[，,](?:先|暂时)?(?:不|别)发布)?$/.test(delivery))
   return {type:'save'};
 if(/^(?:把|将)?(?:这张图|这幅图|这张地图|当前地图|当前草稿|刚才的草稿)(?:发布|发布到我的地图)(?:[，,](?:只给自己看|仅自己可见|不共享))?$/.test(delivery))
   return {type:'publish',privateOnly:/只给自己看|仅自己可见|不共享/.test(delivery)};
 const save=/^(?:把|将)?(?:当前(?:这张)?地图|这张地图)?(?:「([^」]+)」)?(?:现在的(?:蓝色|橙色)圆点和(?:浅色|深色)底图)?保存(?:当前(?:这张)?地图|这张地图)?(?:为)?(新的?)?(?:私有)?(?:地图)?(?:草稿)?(?:，只保存这一张)?(?:，不发布)?(?:，不覆盖任何已有地图)?$/.exec(text);
 if(save)return {type:'save',title:save[1],fresh:!!save[2]||text.includes('不覆盖')};
 const publish=/^发布(?:当前(?:已保存的)?地图|这张地图)?(?:「([^」]+)」)?(?:到我的地图)?(?:，仅自己可见)?(?:，不共享)?(?:，不创建仪表盘)?(?:，不操作其他地图)?$/.exec(text);
 if(publish)return {type:'publish',title:publish[1],privateOnly:/仅自己可见|不共享/.test(text)};
 const edit=text.replace(/^(?:继续修改这张图|那就保留(?:浅色|深色)底图)，/,'')
   .replace(/(?:，(?:保留[^，。？！；]*(?:标题|底图|圆点)|其他不变|颜色、标题、数据都不变|不新建地图|(?:暂|先)?不保存(?:或发布)?))+$/,'')
   .replace(/^(?:把|将)?(?:当前)?(?:这张地图的?)?/,'');
 const base=/^底图(?:切换成|切换为|换成|改为|改成|切换到)(深色|浅色|街道)(?:底图)?$/.exec(edit);
 if(base)return {type:'base',value:base[1]};
 const point=/^(?:([^，。？！；]+?)图层的?)?(?:蓝色|橙色|红色|绿色)?(?:圆点|点位|点)(?:的)?(半径|大小|颜色)?(?:全部)?(?:改为|改成|调到|设为|换成)(\d+像素|蓝色|橙色|红色|绿色)$/.exec(edit);
 if(!point){
   const changes=edit.replace(/[，,](?:其他|其余)(?:图层)?(?:不动|保持不变|别动|不变)$/,'');
   // A style constraint is not another layer. Accept it only for disjoint edits.
   const keep=/[，,](大小|尺寸|半径|颜色|透明度|不透明度)(?:保持)?不变$/.exec(changes);
   if(!keep)return namedLayerEdit(changes);
   const command=namedLayerEdit(changes.slice(0,keep.index));
   const protectedKeys=keep[1]==='颜色'?['颜色','圆点','点位']:
     keep[1].endsWith('透明度')?['透明度','不透明度']:['大小','尺寸','点半径','半径','圆点半径','热区半径'];
   return command?.changes.some(c=>protectedKeys.includes(c.key))?null:command;
 }
 const size=point[3].endsWith('像素');
 if(size?!['半径','大小'].includes(point[2]):point[2]&&point[2]!=='颜色')return null;
 return {type:'point',layer:point[1],value:(size?'大小':'颜色')+'改为'+point[3]};
}
