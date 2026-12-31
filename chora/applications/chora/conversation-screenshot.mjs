import {AnalysisView} from '../../portable/analysis-view.mjs';
import {boardImage} from './board-image.mjs';
import {comparisonStrip,boardView} from '../../portable/board-view.mjs';
import {defineComponent,h,inject,onBeforeUnmount,onMounted,Teleport} from 'vue';
import {Composer} from '../../src/multi/page.mjs';
import {contextKey} from '../../src/multi/state.mjs';

export const screenshotTimeout=18000;
function expandColumns(root){
  let changed=false;
  for(const work of root.querySelectorAll('.mx-work')){
    const sides=[...work.querySelectorAll(':scope>.mx-region,:scope>.mx-side')]
      .filter(el=>el.scrollHeight>el.clientHeight&&el.clientHeight&&el.style.maxHeight!=='none');
    if(!sides.length)continue;
    // Expanding a scrolling column must not stretch its neighbouring maps.
    const stage=work.querySelector(':scope>.mx-stage');
    if(stage)stage.style.height=getComputedStyle(stage).height;
    for(const side of sides)side.style.setProperty('max-height','none','important');
    changed=true;
  }
  return changed;
}
const Capture=defineComponent({
  props:['job'],
  setup({job}){
    const state=inject(contextKey);
    let frame,marker,previous,stableSince;
    function settled(root){
      const boxes=[root,...root.querySelectorAll('.mx-widget,canvas,svg')];
      const signature=boxes.map(el=>{
        const {x,y,width,height}=el.getBoundingClientRect();
        return [x,y,width,height];
      }).join(';');
      const now=performance.now();
      if(signature!==previous){previous=signature;stableSince=now}
      // Wait through asynchronous chart mounts and resize callbacks.
      return now-stableSince>=500;
    }
    function poll(){
      if(job.signal.aborted)return;
      try{
        if(Object.values(state.errors).some(Boolean))throw Error('地图截图数据不可用。');
        const ready=state.p.sources.every(source=>source.kind==='member'||Object.hasOwn(state.rows,source.id));
        const frames=ready?state.p.maps.map(map=>state.runtime.get(map.id)?.capture()):[];
        const root=marker?.closest('.mx');
        if(ready&&frames.length&&frames.every(Boolean)&&root?.querySelector('.mx-work,.rx-map')&&document.fonts.status==='loaded'){
          if(!expandColumns(root)&&settled(root)){
            job.resolve(boardImage(root,frames,job.signal));
            return;
          }
        }else previous=null;
      }catch(error){job.reject(error);return}
      frame=requestAnimationFrame(poll);
    }
    onMounted(()=>{frame=requestAnimationFrame(poll)});
    onBeforeUnmount(()=>cancelAnimationFrame(frame));
    return ()=>h('span',{hidden:true,ref:el=>marker=el});
  }
});

export const ConversationScreenshot=defineComponent({
  props:['job'],
  setup(props){
    return ()=>{
      const {job}=props;
      const home=job.home;
      const editor=h('div',{class:['ce-root',{'ce-map-view':!job.board,'ce-dashboard':job.directory}]},
      [job.editorStyle&&(job.directory||job.snapshot.plan.freeBoard)?h('style',job.editorStyle):null,h(Composer,{class:job.directory?'mx-report':'',plan:job.snapshot.plan,reader:async source=>job.snapshot.data[source.id],
        adapters:{workspace:true,readOnly:true,lockSources:true,externalRefresh:true,captureMap:true,captureReach:!job.directory,
          onRoundLoaded:job.snapshot.onRoundLoaded,board:job.board?boardView:comparisonStrip,baseRegistry:job.registry}},
      {authorTools:({state})=>[h(Capture,{job}),job.snapshot.plan.analysisRecipe?
          h(AnalysisView,{recipe:job.snapshot.plan.analysisRecipe,rows:state.rows.result}):null]})]);
      // Let the same container queries and comparison rail allocate the report width.
      return h(Teleport,{to:home?.parentElement??job.target??'body'},h('div',{
        class:['chora-home chora-capture',{'is-map map-first':job.directory,compact:home?.classList.contains('compact')}],
        inert:true,'aria-hidden':'true',style:{position:'fixed',top:0,left:'-16000px',
          width:home?home.clientWidth+'px':'calc(95vw - 2px)',height:home?home.clientHeight+'px':'90dvh',pointerEvents:'none'}},
        [home?.querySelector('.chora-nav')?.offsetWidth?h('div',{class:'chora-nav'}):null,
         h('div',{class:'chora-canvas'},[editor])]));
    };
  }
});
