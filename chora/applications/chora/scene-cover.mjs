// Schematic overview drawn from sampled tracks or event camera positions.
export function cover(scene){
  const canvas=document.createElement('canvas');
  canvas.width=360;canvas.height=150;
  const ctx=canvas.getContext('2d');
  const lines=scene.series?scene.series.map(points=>points.map(p=>[p[1],p[2]])):[scene.cues.map(c=>c.view)];
  let left=180,right=-180,top=-90,bottom=90;
  for(const line of lines)for(const [x,y] of line){
    left=Math.min(left,x);right=Math.max(right,x);top=Math.max(top,y);bottom=Math.min(bottom,y);
  }
  const scale=Math.min(326/Math.max(.001,right-left),118/Math.max(.001,top-bottom));
  const project=([x,y])=>[180+(x-(left+right)/2)*scale,75-(y-(top+bottom)/2)*scale];
  ctx.fillStyle='#122a40';ctx.fillRect(0,0,360,150);
  ctx.strokeStyle='#24445d';
  for(let i=0;i<360;i+=24){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i,150);ctx.moveTo(0,i);ctx.lineTo(360,i);ctx.stroke()}
  ctx.strokeStyle=scene.series?'#43cfe28a':'#79d7f2';ctx.lineWidth=scene.series?1:2;
  for(const line of lines){
    ctx.beginPath();
    for(const p of line)ctx.lineTo(...project(p));
    ctx.stroke();
    const dots=scene.series?[line.at(-1)]:line;
    for(const p of dots){
      ctx.beginPath();ctx.arc(...project(p),scene.series?1.6:5,0,Math.PI*2);
      ctx.fillStyle=scene.series?'#6ce2de':'#ffc28c';ctx.fill();
    }
  }
  return canvas.toDataURL('image/jpeg',.84);
}
