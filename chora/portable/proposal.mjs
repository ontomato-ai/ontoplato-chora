import {revise,layerColor} from '../src/multi/revise.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {portablePlan} from './protocol.mjs';

function preserve(plan,part){
 const text=part.replace(/\s+/g,'');
 if(/^(?:不要?改动?其他(?:内容|配置|设置)?|其[他它](?:内容|配置|设置)?(?:保持)?不变)$/.test(text))return true;
 const requirement=/^(?:保留|保持)(.+?)(?:不变)?$/.exec(text)??/^(.+?)(?:保持)?不变$/.exec(text);
 if(!requirement)return false;
 const items=requirement[1].split(/、|和|与|及/);
 for(const raw of items){
   const item=raw.replace(/^(?:当前|原有|现有|原来的|我的)/,'');
   if(/^(?:手动修改的|手改的)?(?:地图)?标题$/.test(item))continue;
   const metric=/^(两个|两张|2个|所有|全部)?指标(?:卡)?$/.exec(item);
   if(metric){
     const count=plan.nodes.filter(n=>n.component==='ChoraFormula').length;
     if(!count||['两个','两张','2个'].includes(metric[1])&&count!==2)
       throw Error('当前指标数量与保留要求不一致，请核对。');
     continue;
   }
   if(!/^(?:矩形|多边形)?(?:圈选|框选)(?:工具|功能)?$/.test(item))return false;
   const tools=/^多边形/.test(item)?['polygon']:/^矩形/.test(item)?['box']:['box','polygon'];
   if(plan.controls&&!plan.controls.some(c=>c.component==='ChoraMapControls'&&(!c.tools||tools.some(t=>c.tools.includes(t)))))
     throw Error('当前地图缺少指定的圈选工具，请核对。');
 }
 return true;
}

function instruction(state,text){
 const parts=text.split(/[，,。；;\n]/).map(s=>s.trim()).filter(Boolean);
 const changes=parts.filter(part=>!preserve(state.p,part));
 if(changes.length!==1)throw Error('请一次只提交一项改图建议。');
 const change=changes[0];
 const match=/(?:改为|改成|换成|替换为)\s*(\S+)$/.exec(change);
 const color=match&&layerColor(match[1]);
 if(parts.length>1&&!color)throw Error('请一次只提交一项改图建议。');
 if(!color)return {text:change};
 const left=change.slice(0,match.index).trim();
 if(/删除|移除|隐藏|关闭|添加|新增|发布|保存|不要|不改|不想|暂不|不用|不希望|别把|别将|取消|并且/.test(left))
   throw Error('请一次只提交一项改图建议。');
 if(/^(?:请)?(?:只)?(?:把|将)?(?:当前|选中的?|当前选中的?)图层(?:的?颜色)?$/.test(left)||
   state.p.layers.length===1&&/^(?:请)?(?:只)?(?:把|将)?图层(?:的?颜色)?$/.test(left)){
   const id=state.active?.value??(state.p.layers.length===1?state.p.layers[0].id:null);
   if(!id)throw Error('请先选中要改色的图层。');
   return {text:'将 '+id+' 改为 '+color,color};
 }
 return {text:change,color};
}

// A colour change may replace a palette, but never change a filter, target or binding.
function verifyColor(plan,next,color){
 const changes=next.layers.filter((l,i)=>!sameConfig(l,plan.layers[i]));
 const target=changes[0];
 const layers=plan.layers.map(layer=>{
   if(layer.id!==target?.id)return layer;
   const {category,palette,...rest}=layer;
   return {...rest,color};
 });
 if(changes.length!==1||!sameConfig({...plan,layers},next))throw Error('修改与保留要求不一致，请核对。');
}
export function candidate(state,proposal,version){
 const input=JSON.parse(proposal);
 if(!version||input?.version!==version)throw Error('地图已变化，请让助手重新读取当前页面。');
 if(typeof input.text!=='string'||!input.text.trim())throw Error('请提供一项改图建议。');
 const change=instruction(state,input.text);
 const next=portablePlan(revise(state.p,state.data.value,change.text));
 if(sameConfig(state.p,next))throw Error('此建议与当前配置相同。');
 if(change.color)verifyColor(state.p,next,change.color);
 return {type:'proposal',next,version,text:input.text,run:input.run,colorOnly:!!change.color};
}
