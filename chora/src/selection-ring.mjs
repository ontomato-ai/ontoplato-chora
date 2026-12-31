import {orient2d} from 'robust-predicates';
import {readBoundaries} from './region-analysis.mjs';

const turn=(a,b,c)=>Math.sign(orient2d(...a,...b,...c));
function between(a,p,b){
  return p.every((v,i)=>v>=Math.min(a[i],b[i])&&v<=Math.max(a[i],b[i]));
}
function intersect(a,b,c,d){
  const s=turn(a,b,c),t=turn(a,b,d),u=turn(c,d,a),v=turn(c,d,b);
  return (s*t<0&&u*v<0)||(!s&&between(a,c,b))||(!t&&between(a,d,b))||
    (!u&&between(c,a,d))||(!v&&between(c,b,d));
}
export function closeSelection(vertices){
  const ring=[...vertices,vertices[0]];
  const feature={type:'Feature',id:'selection',properties:{},geometry:{type:'Polygon',coordinates:[ring]}};
  readBoundaries({type:'FeatureCollection',features:[feature]});
  const n=vertices.length;
  if(new Set(vertices.map(p=>p.join(','))).size!==n)throw Error('duplicate');
  for(let i=0;i<n;i++){
    const a=vertices[i],b=ring[i+1],c=vertices[(i+2)%n];
    if(!turn(a,b,c)&&!between(a,b,c))throw Error('overlap');
    for(let j=i+2;j<n;j++){
      if(i===0&&j===n-1)continue;
      if(intersect(a,b,vertices[j],ring[j+1]))throw Error('intersection');
    }
  }
  return ring;
}
