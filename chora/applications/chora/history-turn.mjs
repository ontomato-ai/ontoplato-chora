// Resolve only explicit references within the mounted conversation.
const ordinals=['零','一','二','三','四','五','六','七','八','九','十'];
export function historyTurn(text,index,total){
 const m=text.trim().match(/^(?:请)?(?:回到|切回|切到|继续修改|接着修改|打开|再看|修改)?(?:之前的|刚才的)?(第(?:[一二三四五六七八九十]|\d+)|上(?:一)?|下(?:一)?|最早那|最后一|最新那)张(?:地图|图)(?:上|中|里)?[，,。\s]*(.*)$/);
 if(!m)return;
 const [,key,request]=m;
 const target=key[0]==='第'?(Number(key.slice(1))||ordinals.indexOf(key.slice(1)))-1:
   key[0]==='上'?index-1:key[0]==='下'?index+1:key==='最早那'?0:total-1;
 if(index<0||target<0||target>=total||/第[一二三四五六七八九十\d]+张|另一张|上[一]?张|下[一]?张/.test(request))
   return {message:'请从当前对话已加载的地图中指定一张。'};
 return {target,request};
}
const topicText=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'').replaceAll('公交车站','公交站').replaceAll('站点','站').replace(/周边|附近|周围/g,'周围').replace(/最近距离|最短距离/g,'最短距离');
export function topicTurn(text,entries){
 const m=text.trim().match(/^(?:请)?(?:回到|切回|切到|打开|继续修改|接着修改|再看|继续看|接着看|修改)(?:之前|刚才|先前)?(?:讨论过|讨论|分析过|分析|说过|提到|关于|做过|聊过|聊|讲过|讲)?的?([^，,。？！?]{2,}?)的?(?:那张(?:地图|图)|的地图|的分析)[，,。\s]*(.*)$/);
 if(!m)return;
 const terms=topicText(m[1]).split(/的|与|以及|和|、/).filter(Boolean);
 const hits=entries.flatMap((entry,i)=>{
   const values=(entry.topics?.()??[]).map(topicText);
   return terms.length&&terms.every(t=>t.length>=2&&values.some(v=>v.includes(t)))?[i]:[];
 });
 if(hits.length!==1||/那张|第.+张|另[一]?张/.test(m[2]))
   return {message:'请用地图序号明确要修改的对象，当前对话未能唯一匹配该主题。'};
 return {target:hits[0],request:m[2]};
}
export function historyRouter(){
 const cards=new WeakMap();
 function register(card,entry){
   cards.set(card,entry);
   return ()=>cards.delete(card);
 }
 function route(host,card,text){
   const current=cards.get(card);
   if(!current)return;
   const ordered=Array.from(host.querySelectorAll('.xp-card'),el=>cards.get(el))
     .filter(x=>x&&x.session===current.session);
   const turn=historyTurn(text,ordered.indexOf(current),ordered.length)??topicTurn(text,ordered);
   if(!turn)return;
   if(turn.message)return turn.message;
   const next=ordered[turn.target];
   if(next===current)return turn.request?current.edit(turn.request):true;
   if(!current.close())return '请先处理当前地图的修改，再切换地图。';
   next.open(turn.request);
   return true;
 }
 return {register,route};
}
