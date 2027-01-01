// Editorial seconds, not a conversion to elapsed historical time.
export function frameAt(scene,elapsed){
  const t=Math.max(0,Math.min(elapsed,scene.duration));
  const index=scene.cues.findLastIndex(c=>c.at<=t);
  const cue=scene.cues[index],next=scene.cues[index+1];
  const span=(next?.at??scene.duration)-cue.at;
  const p=span>0?(t-cue.at)/span:0;
  const ease=p*p*(3-2*p);
  const [x,y,zoom,pitch,bearing]=cue.view.map((v,i)=>v+((next?.view??cue.view)[i]-v)*ease);
  return {t,index,cue,camera:{center:[x,y],zoom,pitch,bearing}};
}

// Decorative loops. A formation has no correspondence to any actual unit.
export function formation(group,t){
  const {center:[x,y],radius:[a,b],phase,air,count}=group;
  return Array.from({length:count},(_,i)=>{
    const row=Math.ceil(i/2),side=i%2?1:-1;
    const angle=phase+t*(air?.104:.031)-row*(air?.14:.23);
    const dx=a+side*row*.055,dy=b+side*row*.055;
    const point=u=>[x+dx*Math.cos(u),y+dy*Math.sin(u),air?5200:0];
    const path=Array.from({length:32},(_,j)=>point(angle-(31-j)*(air?.048:.026)));
    return {path,position:path.at(-1),yaw:Math.atan2(dy*Math.cos(angle),-dx*Math.sin(angle))*180/Math.PI};
  });
}
