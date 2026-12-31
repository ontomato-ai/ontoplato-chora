import {businessTurn,analysisProposal} from './turn-analysis.mjs';
import {chatPreviewPlan,currentMapCommand,mapStyleCommand,applyBatch} from '../../portable/batch-edit.mjs';
import {requestsNewMap} from './result.mjs';
import {checkPlan,plain} from '../../src/multi/model.mjs';

const reference=/(?:这张|这幅|这份|当前|刚才的?|原来[的上]?|上面[的]?|现有[的]?|上一个|该)(?:地图|图|作品|草稿)|原图|接着改|继续修改/;
const change=/(?:改为|改成|改名|重命名|调成|切换|调整|设为|设置为|换成|改一下|改下|隐藏|显示|放到|放在|移到|移至|挪到|置顶|置底|上移|下移|对齐|换个|换为|调到|变成|改回|放大|缩小|加上|增加|添加|叠加|保留|去掉)/;
const visual=/底图|标题|图名|图表|分布图|明细|指标卡|字号|线宽|透明度|颜色|配色|图层|圆点|点位|半径|标签|布局|样式|柱状图|饼图/;
const clarify=message=>({kind:'clarify',message});
export function mapTurn(raw,plan){
 const text=raw.trim().replace(/[。！!]+$/,'').replace(/^(?:请你?|麻烦你?)?(?:帮我|给我)?/,'');
 if(!text)return {kind:'ask'};
 const explicit=reference.test(text);
 const named=[...plan.layers,...plan.nodes].some(o=>o.name&&text.includes(o.name));
 if(/^(?:先不看|暂时不看|不谈|先放下).+?[，,。](?:转而|改为|换成|我们)?(?:看|聊|分析|研究|关注)/.test(text))return {kind:'new'};
 if(/^(?:换个问题|另一个问题|另一个业务|再看另一个|接下来另看|换个主题|另外一个问题)[，,。：:\s]/.test(text))return {kind:'new'};
 const analysis=businessTurn(text,plan);
 if(analysis)return analysis;
 if(/^(?:如果|假如|如何|能否|是否|怎么|为什么|请问|可否|能不能)|[?？]|吗$|会怎样|会不会|有什么区别/.test(text))return {kind:'ask'};
 // Quoted labels are content, and a request to keep the map is not a new topic.
 const independent=text.replace(/[「“《"][^」”》"]+[」”》"]/g,'')
   .replace(/(?:不用|无需|不要|不必|不需要|禁止|别|不)(?:再)?(?:生成|创建|新建|另做|另建|重做|另画|再画|画|做|换)(?:一张)?(?:新)?(?:地图|图)?/g,'');
 const naming=/^(?:把|将)?(?:这张地图|这张图|当前地图|地图|图)?的?(?:标题|名称|名字|图名|改名|重命名|更名)/.test(independent);
 if(!naming&&(requestsNewMap(independent)||/另(?:做|画|建|外做|外画)|(?:再|重新)(?:做|画|出|生成|建)(?:一个|一张|一份)|^(?:来|给我|换)(?:一张)?新(?:的)?(?:地图|图)|换个(?:问题|主题)|另一张/.test(independent)))
   return {kind:'new'};
 if(/(?:不要|不用|禁止|别|不必|无需)(?:再|去)?(?:改|修改|保存|发布|删除|调整|动|切换)/.test(text))
   return clarify('已保留原图。请单独说明要修改的内容。');
 const instruction=text.replace(/^(?:不要|不用|无需|别|不必|不)(?:再)?(?:新建|另做|另建|生成|创建)(?:一张)?新?(?:地图|图)?[，,]\s*/,'')
   .replace(/^(?:在)?(?:当前这张|这张|当前|刚才的|原来这张|原)(?:地图|图)(?:的基础上|上|里|中)?[，,]?/,'')
   .replace(/^(?:继续修改|接着改)[，,]?/,'').replace(/(?:，|,)?(?:不要|不用|无需|别|不必|不)(?:新建|另建|另做)(?:一张)?新?(?:地图|图)$/,'');
 const command=currentMapCommand(instruction);
 if(command?.type==='save'||command?.type==='publish'){
   if(command.title&&command.title!==plan.title||command.fresh)return clarify('请核对当前地图。需要独立副本时，请在「我的地图」选择复制。');
   return {kind:command.type,privateOnly:command.privateOnly};
 }
 if(/^(?:把|将)?(?:这张图|当前地图|这张地图)?(?:再)?保存(?:一下|修改|更改|到原草稿|到原来的草稿|到当前草稿|至原草稿|这张图|草稿)$/.test(instruction))return {kind:'save'};
 if(/^重新发布(?:当前地图|这张图)?$/.test(instruction))return {kind:'publish'};
 if(/删除|授权|共享|另存|复制|发布|保存/.test(instruction))return clarify('请将编辑和保存分开提出。复制、删除和共享请在「我的地图」操作。');
 const title=/^(?:把|将)?(?:这张图|这张地图|当前地图|地图|图)?(?:的)?(?:标题|名称|名字|图名)?(?:改名为|重命名为|更名为|标题改为|标题改成|改为|改成|换成|设为)[「《“]?([^\n，,；;。！？]{1,100}?)[」》”]?$/.exec(instruction);
 if(title&&/(?:标题|名称|名字|图名|改名为|重命名为|更名为)/.test(instruction)){
   const value=title[1].trim();
   if(!value||value===plan.title)return clarify('请填写与当前标题不同的新名称。');
   return {kind:'title',value};
 }
 if(!command&&!((explicit||visual.test(text)||named)&&change.test(text)))return {kind:'ask'};
 if(/多少|有哪些|哪里|哪些|怎么样|能否|应该|建议/.test(instruction))return {kind:'ask'};
 return {kind:'edit',text:instruction.replace(/^(把|将)(?:这张图|这张地图|当前地图)的/,'$1'),command};
}

export function editProposal(state,turn,picks={}){
 if(turn.kind==='parallel'){
   const next={p:plain(state.p),data:state.data},additions=[],lines=[];
   for(const entry of turn.turns){
     if(entry?.kind!=='analysis')throw Error('请核对来源及统计口径。');
     const change=analysisProposal(next,entry,true);
     lines.push(...change.lines);
     if(change.existing)continue;
     applyProposal(next,change);
     additions.push(change);
   }
   if(!additions.length)throw Error('当前地图已包含各来源的记录数，无需重复添加。');
   return {base:JSON.stringify(state.p),additions,lines};
 }
 if(turn.kind==='analysis')return analysisProposal(state,turn);
 if(turn.kind==='title'){
   checkPlan({...plain(state.p),title:turn.value});
   return {base:JSON.stringify(state.p),title:turn.value,lines:['地图标题改为「'+turn.value+'」']};
 }
 const changes=turn.command?mapStyleCommand(state.p,turn.command):turn.text;
 return chatPreviewPlan(state,changes,picks);
}
export function applyProposal(state,proposal){
 if(proposal.base!==JSON.stringify(state.p))throw Error('地图已变化，请重新提出修改。');
 if(proposal.additions){
   const nodes=proposal.additions.map(item=>item.node),bindings=proposal.additions.map(item=>item.binding);
   const p=plain(state.p);
   p.nodes.push(...nodes);p.filterBindings.push(...bindings);
   checkPlan(p);
   state.p.nodes.push(...nodes);state.p.filterBindings.push(...bindings);
 }else if(proposal.title)state.p.title=proposal.title;
 else if(proposal.node){state.p.nodes.push(proposal.node);state.p.filterBindings.push(proposal.binding)}
 else applyBatch(state,proposal);
}
