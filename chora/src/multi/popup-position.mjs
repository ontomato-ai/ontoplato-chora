// Match InfoView's 8px edge inset and popup widths. Keep the hit point visible.
export function popupPosition(width,height,x,y,hover){
  const edge=8,gap=16;
  const box=Math.max(0,Math.min(hover?240:306,width-2*edge));
  const right=x+gap+box<=width-edge,left=x-gap-box>=edge;
  const at=right?x+gap:left?x-gap-box:Math.max(edge,Math.min(width-edge-box,x-box/2));
  const side=right||left,above=y>height/2;
  const vertical=side?'top':above?'bottom':'top';
  const inset=side?Math.max(edge,Math.min(height-320,y-56)):Math.max(edge,(above?height-y:y)+gap);
  return {left:at+'px',[vertical]:inset+'px',maxHeight:Math.max(0,height-inset-edge)+'px'};
}
