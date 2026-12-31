import {deckCandidate,readCommand} from "./deck-command.mjs";
import {platformDeckState} from './platform-model.mjs';
import {computed,defineComponent,h,reactive,ref,watch,onBeforeUnmount} from 'vue';
import {useMember,useMemberOutput,usePanelContext} from '@ontomato/sdk/panel';
import {chartKinds,mapKinds,backgrounds,defaults,effects,customPattern,parseDisplay,ranges,styleColors} from './style-values.mjs';
export {chartKinds,mapKinds,backgrounds,styleColors};

export function stylePreferences(panel,key,initial=defaults){
  const state=panel.instance.state;
  const field='choraStyle_'+key;
  const display=reactive({...initial,options:{...effects}});
  const status=ref('');
  const personal=panel.manifest?.state?.[field]?.personal;
  function restore(raw){
    if(!raw)return;
    try{Object.assign(display,parseDisplay(raw))}
    catch{status.value='保存的样式无效，保留当前显示'}
  }
  if(personal)watch(()=>state.values.value[field],restore,{immediate:true});
  else if(panel.previewKey){
    try{restore(localStorage.getItem(panel.previewKey+field))}catch{status.value='无法读取本机样式'}
  }
  function save(){
    try{
      const raw=JSON.stringify(parseDisplay(JSON.stringify(display)));
      if(personal){state.set(field,raw);status.value='已提交个人面板样式'}
      else{localStorage.setItem(panel.previewKey+field,raw);status.value='已保存到此浏览器'}
    }catch{status.value='保存失败，请检查面板状态或浏览器存储'}
  }
  return {display,saveControl:()=>personal||panel.previewKey?h('div',[h('button',{type:'button',onClick:save},'保存样式'),h('span',{role:'status'},status.value)]):null};
}

export const ChoraStyleControl=defineComponent({name:'ChoraStyleControl',setup(){
  const member=useMember(),panel=usePanelContext();
  const {display,saveControl}=stylePreferences(panel,member.key);
  const request=ref(''),draft=ref(null),message=ref(''),view=ref(null);
  const busy=ref(false);
  let pending;
  onBeforeUnmount(()=>pending?.abort());
  async function ask(){
    if(busy.value){pending.abort();return}
    if(!request.value.trim()){message.value='请输入改图需求';return}
    busy.value=true;draft.value=null;message.value='智能助手正在生成地图指令…';
    pending=new AbortController();
    const signal=AbortSignal.any([pending.signal,AbortSignal.timeout(90000)]);
    try{
      const response=await platformDeckState(request.value,signal);
      if(!signal.aborted)propose(response);
    }catch(e){message.value=signal.aborted?'请求已取消或超时，保留原图':e.message}
    finally{pending=null;busy.value=false}
  }
  function propose(input){
    try{draft.value=typeof input==='string'?readCommand(input):deckCandidate(input);message.value='待确认 '+JSON.stringify(draft.value)}
    catch(e){draft.value=null;message.value=e.message}
  }
  watch(()=>member.inputs.value.deckState,raw=>{
    if(!raw)return;
    try{propose(JSON.parse(raw))}catch{draft.value=null;message.value='无法解析智能体地图指令'}
  },{immediate:true});
  useMemberOutput('camera',()=>view.value);
  if(!member.scoped)watch(view,v=>panel.instance.output(member.key,'camera',v));
  function apply(){
    const {view:camera,...changes}=draft.value;
    Object.assign(display,changes);
    if(camera)view.value=JSON.stringify(camera);
    draft.value=null;message.value='已应用';
  }
  const custom=ref(customPattern.test(display.palette)?display.palette:'#007c83,#f6df99,#ab3451');
  const choices={Bold:'Bold · 分类',Prism:'Prism · 分类',Safe:'Safe · 分类',Sunset:'Sunset · 连续',TealRose:'TealRose · 发散',custom:'自定义'};
  for(const port of [...Object.keys(defaults),'effects']){
    const read=()=>port==='effects'?JSON.stringify(display.options):display[port];
    useMemberOutput(port,read);
    if(!member.scoped)watch(read,value=>panel.instance.output(member.key,port,value),{immediate:true});
  }
  const manual=computed(()=>customPattern.test(display.palette));
  function select(port,label,items){
    const value=port==='palette'&&manual.value?'custom':display[port];
    return h('label',{style:{display:'grid',gap:'5px'}},[label,
      h('select',{style:{padding:'7px',font:'inherit',color:'inherit',background:'inherit',border:'1px solid #8888',borderRadius:'5px'},
        value,onChange:e=>display[port]=e.target.value==='custom'?custom.value:e.target.value},
        Object.entries(items).map(([value,text])=>h('option',{value},text)))]);
  }
  const {swatches,sliders}=effectControls(display,custom);
  return ()=>h('section',{'aria-label':'显示样式',style:{display:'grid',gap:'12px'}},[
    select('chartKind','图表类型',chartKinds),select('palette','CARTO 色板',choices),swatches(),
    select('mapKind','地图图层',mapKinds),...sliders(),select('background','底图样式',backgrounds),saveControl(),
    h('details',[h('summary','地图指令'),h('input',{'aria-label':'地图指令',placeholder:'显示飞线，深色底图，定位到116.32 39.98 缩放12',style:{width:'100%'},disabled:busy.value,value:request.value,onInput:e=>{request.value=e.target.value;draft.value=null;message.value=''}}),
      h('button',{type:'button',disabled:busy.value,onClick:()=>propose(request.value)},'预览指令'),
      location.protocol.startsWith('http')?h('div',[
        h('small','只发送输入框内容。请要求智能助手仅返回 CARTO set-deck-state 参数 JSON，图层只需 @@type。'),
        h('button',{type:'button',onClick:ask},busy.value?'取消生成':'发送给智能助手')]):null,h('p',{role:'status'},message.value),draft.value?h('button',{type:'button',onClick:apply},'确认应用'):null])
  ]);
}});

export function effectControls(display,custom){
  const manual=computed(()=>customPattern.test(display.palette));
  function swatches(){
    const colors=manual.value?display.palette.split(','):styleColors(display.palette,5);
    return h('div',{style:{display:'flex',gap:'4px'}},colors.map((color,i)=>manual.value?
      h('input',{type:'color','aria-label':'颜色 '+(i+1),value:color,onInput:e=>{colors[i]=e.target.value;display.palette=custom.value=colors.join(',')}}):
      h('span',{style:{background:color,height:'10px',flex:1,borderRadius:'3px'}})));
  }
  function sliders(){
    const keys=({arcs:['speed','width','height'],column:['scale'],grid:['depth'],hex:['depth']})[display.mapKind]??[];
    return keys.map(key=>{
      const [label,min,max,step]=ranges[key];
      return h('label',[label+' '+display.options[key],h('input',{type:'range','aria-label':label,min,max,step,value:display.options[key],onInput:e=>display.options[key]=e.target.valueAsNumber})]);
    });
  }
  return {swatches,sliders};
}
