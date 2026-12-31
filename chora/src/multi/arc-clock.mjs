// At normal speed the pulse traverses one arc in 2600 ms.
const duration=2600;
export function arcClock(){
  const clocks=new Map();
  return (speeds,time,moving)=>{
    for(const id of clocks.keys())if(!speeds.has(id))clocks.delete(id);
    const phases=new Map();
    for(const [id,speed] of speeds){
      const previous=clocks.get(id);
      const now=Math.max(time,previous?.time??time);
      const elapsed=previous?(now-previous.time)*previous.speed:0;
      const phase=((previous?.phase??0)+elapsed/duration)%1;
      clocks.set(id,{time:now,speed:moving?speed:0,phase});
      phases.set(id,phase);
    }
    return phases;
  };
}

// rAF is driven by the display, not by completion of deck's GPU commands.
// Only pace automatic pulses. A filter or camera change must still draw immediately.
export function arcFrames(tick,failed){
  let frame,context,fence,playing=false;
  function clear(){
    cancelAnimationFrame(frame);
    if(fence)context.deleteSync(fence);
    fence=null;
  }
  function poll(time){
    if(!playing||context.isContextLost())return;
    const result=context.clientWaitSync(fence,0,0);
    if(result===context.TIMEOUT_EXPIRED){
      frame=requestAnimationFrame(poll);
      return;
    }
    clear();
    if(result===context.WAIT_FAILED){playing=false;failed();return}
    tick(time);
  }
  return {
    play(value){
      playing=value;
      clear();
      if(!value)context=null;
    },
    painted(gl){
      if(!playing||!gl||gl.isContextLost())return;
      clear();
      context=gl;
      fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(!fence){playing=false;failed();return}
      frame=requestAnimationFrame(poll);
    }
  };
}
