// Stern and half beam, rounded metres from each bundled GEV mesh.
const hulls={ferry:[65,13],cargo:[150,24],tanker:[125,22],tug:[14,5],pilot:[9,3],
  fishing:[6,2],dredger:[50,11],fast:[20,6],sail:[6,2],yacht:[9,2],generic:[20,4]};
// A moored ship's AIS point need not be at its centre. Keep the original
// position, but reduce its illustrative mesh when adjacent berths are close.
export function berthScale(ship,near,scale){
  if(!(ship.row.sog<=0.5)||!hulls[ship.hull])return 1;
  const [x,y]=ship.position,lonScale=Math.cos(y*Math.PI/180);
  const length=2*hulls[ship.hull][0]*scale;
  let factor=1;
  for(const other of near){
    if(other===ship)continue;
    const dy=(other.position[1]-y)*111320;
    if(Math.abs(dy)>length)continue;
    const dx=(other.position[0]-x)*111320*lonScale;
    factor=Math.min(factor,Math.hypot(dx,dy)/length);
  }
  return Math.max(0.12,factor);
}
export function foamOf(ships,scale,time){
  const lines=[],spray=[];
  for(const d of ships){
    const {sog,cog}=d.row;
    if(!(sog>0.5)||!Number.isFinite(cog)||!hulls[d.hull])continue;
    const [length,beam]=hulls[d.hull],heading=cog*Math.PI/180;
    const [x,y]=d.position,cos=Math.cos(heading),sin=Math.sin(heading);
    const unit=scale/111320,dx=unit/Math.max(0.001,Math.cos(y*Math.PI/180));
    const point=(aft,side)=>[x+dx*(side*cos-aft*sin),y-unit*(aft*cos+side*sin)];
    const reach=Math.min(length*6,sog*18);
    for(const sign of [-1,1]){
      const edge=t=>point(length*0.83+reach*t,sign*(beam*0.76+reach*t*0.29));
      for(let i=0;i<72;i++){
        const t=i/72,fade=(1-t)**1.4;
        lines.push({path:[edge(t),edge(t+1/72)],alpha:Math.round(148*fade),width:1.7+1.2*Math.sin(i*0.91-time/800)});
        const bow=u=>point(length*(u*1.8-0.94),sign*beam*(0.32+1.15*Math.sqrt(u)));
        lines.push({path:[bow(t),bow(t+1/72)],alpha:Math.round(165*fade),width:1.5});
        for(let j=0;j<4;j++){
          const seed=i*31+j*19+sign;
          const u=((i+0.27*j+time/1000*sog*0.5144*72/reach)%72)/72;
          const spread=j===0?beam*0.76+reach*u*0.29:beam*(0.24+0.17*j+u*0.62);
          spray.push({point:point(length*0.92+reach*u,sign*(spread+Math.sin(seed*19.2)*beam*(0.2+u))),
            radius:Math.max(0.65,beam*0.145)*(1.1+0.55*Math.cos(seed*13))*(1-0.3*u),
            alpha:Math.round((1-u)**1.7*(117+84*Math.sin(seed*7)))});
        }
      }
    }
  }
  return {lines,spray};
}
