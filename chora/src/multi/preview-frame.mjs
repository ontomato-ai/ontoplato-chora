// Match ConversationScreenshot's layout settling interval and ReachMap's tile budget.
const settleMs=500, tileBudgetMs=3000, drawBudgetMs=15000;

export function previewFrame(map,hasBase,painted,finish,layerDelay){
  let frame,previous,stableSince,drawnAt,stopped=false;
  let tileSeen=!hasBase,baseReady=!hasBase;
  const tile=event=>{if(event.tile?.state==='loaded')tileSeen=true};
  const idle=()=>{if(tileSeen&&map.areTilesLoaded())baseReady=true};
  const invalidate=()=>{baseReady=!hasBase};
  const deadline=setTimeout(()=>complete('地图绘制超时，请关闭预览后重试。'),drawBudgetMs);
  function stop(){
    stopped=true;
    clearTimeout(deadline);
    cancelAnimationFrame(frame);
    map.off('sourcedata',tile);
    map.off('idle',idle);
    map.off('movestart',invalidate);
  }
  function complete(message){
    if(stopped)return;
    stop();
    finish(message);
  }
  function check(now){
    if(stopped)return;
    const overlay=painted(),canvas=map.getCanvas();
    const {x,y,width,height}=map.getContainer().getBoundingClientRect();
    // A synchronized overlay can mount during a resize and retain its old
    // wrapper size even when MapLibre's own canvas is already correct.
    if(overlay&&overlay.clientWidth!==canvas.clientWidth)overlay.parentElement.style.width=canvas.clientWidth+'px';
    if(overlay&&overlay.clientHeight!==canvas.clientHeight)overlay.parentElement.style.height=canvas.clientHeight+'px';
    const camera=map.getCenter();
    const signature=[x,y,width,height,camera.lng,camera.lat,map.getZoom(),map.getPitch(),map.getBearing()].join(',');
    // A chart may move the whole map without firing a resize event.
    const aligned=overlay&&width&&height&&canvas.width&&canvas.height&&
      Math.abs(canvas.width-overlay.width)<=1&&Math.abs(canvas.height-overlay.height)<=1&&
      Math.abs(canvas.clientWidth-width)<=1&&Math.abs(canvas.clientHeight-height)<=1;
    if(!aligned||previous!==signature||map.isMoving())stableSince=now;
    previous=signature;
    if(aligned)drawnAt??=now;
    if(aligned&&now-stableSince>=settleMs+layerDelay()&&(baseReady||now-drawnAt>=tileBudgetMs)){
      complete();
      return;
    }
    frame=requestAnimationFrame(check);
  }
  map.on('sourcedata',tile);
  map.on('idle',idle);
  map.on('movestart',invalidate);
  frame=requestAnimationFrame(check);
  return stop;
}
