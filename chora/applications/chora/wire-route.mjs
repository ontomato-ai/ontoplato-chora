// Orthogonal detours along card gutters. Minimise crossed cards before length.
export function route(start,end,blocks){
 const [x,y]=start,[a,b]=end;
 const xs=new Set([x,a]),ys=new Set([y,b]);
 for(const r of blocks){
   xs.add(r.left);xs.add(r.right);ys.add(r.top);ys.add(r.bottom);
 }
 function score(points){
   let hits=0,length=0;
   for(let i=1;i<points.length;i++){
     const [u,v]=points[i-1],[w,z]=points[i];
     length+=Math.abs(u-w)+Math.abs(v-z);
     if(u===w&&v===z)continue;
     for(const r of blocks){
       if(Math.min(u,w)<r.right&&Math.max(u,w)>r.left&&Math.min(v,z)<r.bottom&&Math.max(v,z)>r.top)hits++;
     }
   }
   return {points,hits,length};
 }
 let best;
 function consider(mid){
   const next=score([start,...mid,end]);
   if(!best||next.hits<best.hits||next.hits===best.hits&&next.length<best.length)best=next;
 }
 for(const u of xs)consider([[u,y],[u,b]]);
 for(const v of ys)consider([[x,v],[a,v]]);
 if(best.hits){
   // For crowded rows try both outer corridors.
   for(const u of [Math.min(...xs),Math.max(...xs)])for(const v of ys){
     consider([[x,v],[u,v],[u,b]]);
     consider([[u,y],[u,v],[a,v]]);
   }
 }
 return best;
}
