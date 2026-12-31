import {defineComponent,h,inject,onBeforeUnmount,onMounted,ref,shallowRef} from 'vue';
import {contextKey} from './state.mjs';

// The workbench keeps its map projection mounted behind the directory. Unmount
// only the inactive renderer, preserving the Composer, filters and camera.
export function directoryMap(component){
  const renderer=defineComponent({...component,props:[...component.props,'resumeView']});
  return defineComponent({props:component.props,setup(props){
    const state=props.state??inject(contextKey);
    const surface=shallowRef(),hidden=ref(false);
    let observer,resumeView;
    onMounted(()=>{
      if(state.adapters.captureMap||state.adapters.layoutPreview)return;
      const section=surface.value.$el.closest('.chora-content > .chora-canvas');
      if(!section)return;
      const content=section.parentElement;
      function sync(){
        const paused=section.classList.contains('map-stashed')&&!!content.querySelector(':scope > .chora-directory');
        if(paused===hidden.value)return;
        if(paused){
          const id=props.spec?.id??state.p.layers[0].map;
          const current=state.runtime.get(id);
          // Having permission to edit does not imply an edit is in progress.
          if(state.edit?.value||current?.drawingState?.value?.mode)return;
          const restore=state.voyages?.restore(id);
          if(current)resumeView={camera:restore?undefined:current.camera(),autoFit:restore?!props.spec?.center:current.autoFit(),
            viewport:current.viewport.value,selection:current.selection()};
        }
        hidden.value=paused;
      }
      observer=new MutationObserver(sync);
      observer.observe(section,{attributes:true,attributeFilter:['class']});
      observer.observe(content,{childList:true});
      sync();
    });
    onBeforeUnmount(()=>observer?.disconnect());
    return ()=>hidden.value?null:h(renderer,{...props,ref:surface,resumeView});
  }});
}

// Non-interleaved deck owns its own WebGL context. MapLibre removes its
// controls (finalizing deck) and releases only the base canvas context.
// luma.gl WebGLDevice.destroy() also leaves CanvasContext observers (including
// a MediaQueryList listener) attached, retaining the entire map tree until destroyed.
export function overlayContext(){
  let context,device,disposed=false;
  function release(gl){
    if(gl&&!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  function stopDevice(dev){
    dev?.canvasContext?.destroy?.();
  }
  return {
    device(dev){
      if(disposed){
        stopDevice(dev);
        release(dev?.gl);
      }else device=dev;
    },
    initialized(gl){
      if(disposed)release(gl);
      else context=gl;
    },
    dispose(map,overlay){
      disposed=true;
      const active=device||overlay?._deck?.device;
      // Deck can be finalized between creating its device and notifying
      // onWebGLInitialized. Capture its owned canvas before remove detaches it.
      const pending=!context&&!active?.gl&&map?.getContainer().querySelector('canvas[id="deckgl-overlay"]');
      try{map?.remove()}finally{
        stopDevice(active);
        stopDevice(overlay?._deck?.device);
        release(context||active?.gl||pending?.getContext?.('webgl2'));
        context=null;
        device=null;
      }
    }
  };
}
