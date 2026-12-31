import {defineComponent,inject,provide,onMounted,onBeforeUnmount,watch,computed,ref,reactive,markRaw,nextTick} from 'vue';
import {MapCanvas} from '../map.mjs';
import {contextKey} from '../state.mjs';
import {earth} from './earth.mjs';
import {syncRows,decorate,flatStyle} from './plan.mjs';
import {render} from './view.html';

const format=ms=>new Date(ms).toISOString().slice(5,16).replace('T',' ');
export const ChoraGlobe=defineComponent({name:'ChoraGlobe',components:{MapCanvas},props:['engine','events','routes','start','end'],render,
setup(props){
  const {events,routes,start,end}=props;
  const state=inject(contextKey);
  provide('choraPreviewMapStyle',markRaw(flatStyle()));
  const auto=ref(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  const globe=ref(),mode=ref('3D'),playing=ref(false),speed=ref(1),fault=ref(''),ready=ref(false);
  const layers=reactive({quake:true,air:true,sea:true,trail:true,grid:true});
  const names={quake:'地震记录',air:'民航模拟',sea:'航运模拟',trail:'动态轨迹',grid:'经纬网格'};
  const notable=events.filter(e=>e.mag>=4.5).reverse();
  const initial=notable.find(e=>e.mag>=6)??events.at(-1);
  const time=ref(initial?.t??start),chosen=ref(initial),follow=ref(null);
  const progress=computed(()=>(time.value-start)/(end-start));
  const counts=computed(()=>({quake:events.filter(e=>e.t<=time.value).length,
    ...Object.fromEntries(['air','sea'].map(kind=>[kind,routes.filter(r=>r.kind===kind).length]))}));
  const bins=Array.from({length:96},(_,i)=>events.filter(e=>Math.floor((e.t-start)/(end-start)*96)===i).length);
  let viewer,map,animation,last,disposed=false;
  function redraw(){
    if(disposed)return;
    if(mode.value==='3D')viewer?.draw(time.value,layers,chosen.value,follow.value);
    else{
      syncRows(state,events,routes,time.value,layers);
      if(!map)return;
      map.setFilter('paths',['in',['get','kind'],['literal',['air','sea'].filter(k=>layers.trail&&layers[k])]]);
      map.setLayoutProperty('net','visibility',layers.grid?'visible':'none');
      if(follow.value){
        const item=routes.find(r=>r.id===follow.value);
        const row=state.rows[item.kind].find(r=>r.id===follow.value);
        if(row)map.jumpTo({center:[row.lon,row.lat],zoom:4});
      }
    }
  }
  watch(()=>state.runtime.get('map'),runtime=>runtime?.attachOverlay(m=>{
    map=m;decorate(m,routes);redraw();
    if(focusEvent&&chosen.value&&!follow.value)map.jumpTo({center:[chosen.value.lon,chosen.value.lat],zoom:3});
  }));
  function fail(message){
    if(disposed)return;
    fault.value=message;ready.value=false;mode.value='2D';
  }
  async function boot(){
    viewer?.destroy();viewer=null;fault.value='';ready.value=false;
    mode.value='3D';await nextTick();
    if(disposed)return;
    try{
      viewer=earth(props.engine,globe.value,props,select,fail);
      await viewer.image;
      if(!disposed&&!fault.value){ready.value=true;redraw()}
    }catch(e){fail(e.message)}
  }
  function home(){
    focusEvent=false;
    follow.value=null;
    if(mode.value==='3D')viewer?.home();
    else map?.jumpTo({center:[119,9],zoom:1.5});
  }
  function select(id){
    const event=events.find(e=>e.id===id);
    if(event){
      focusEvent=true;follow.value=null;chosen.value=event;time.value=event.t;layers.quake=true;
      if(mode.value==='3D')viewer?.focus(event);
      else map?.jumpTo({center:[event.lon,event.lat],zoom:3});
    }else{
      const route=routes.find(r=>r.id===id);
      if(!route)return;
      focusEvent=false;layers[route.kind]=true;follow.value=id;
    }
    redraw();
  }
  function tick(now){
    if(!playing.value)return;
    if(last&&now-last>=50){
      time.value=Math.min(end,time.value+(now-last)*speed.value*(end-start)/90000);
      last=now;
      if(time.value>=end)playing.value=false;
    }
    if(!last)last=now;
    if(playing.value)animation=requestAnimationFrame(tick);
  }
  watch(playing,v=>{
    cancelAnimationFrame(animation);last=0;
    if(v){if(time.value===end)time.value=start;animation=requestAnimationFrame(tick)}
  });
  watch(time,t=>{
    const current=notable.find(e=>e.t<=t);
    if(playing.value&&auto.value&&!follow.value&&layers.quake&&current&&current.id!==chosen.value?.id&&current.mag>=5){
      if(mode.value==='3D')viewer?.focus(current);
      else map?.easeTo({center:[current.lon,current.lat],zoom:3});
    }
    if(chosen.value?.t!==t)chosen.value=current;
    redraw();
  });
  watch(layers,()=>{
    if(follow.value&&!layers[routes.find(r=>r.id===follow.value).kind])follow.value=null;
    redraw();
  });
  let focusEvent=false;
  watch(mode,async()=>{
    const event=chosen.value;
    await nextTick();
    if(mode.value==='3D'&&viewer&&event&&focusEvent&&!follow.value)viewer.focus(event);
    if(mode.value==='2D'&&map&&event&&focusEvent&&!follow.value)map.jumpTo({center:[event.lon,event.lat],zoom:3});
    await nextTick();map?.resize();redraw();
  });
  onMounted(boot);
  onBeforeUnmount(()=>{disposed=true;cancelAnimationFrame(animation);viewer?.destroy()});
  return {auto,mode,globe,playing,time,speed,counts,progress,layers,names,chosen,notable,select,home,follow,
    ready,fault,boot,format,bins,spec:state.p.maps[0],flat:ref(false),route:computed(()=>routes.find(r=>r.id===follow.value))};
}});
