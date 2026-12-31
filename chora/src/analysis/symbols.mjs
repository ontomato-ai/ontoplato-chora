import {styleColors} from '../style-values.mjs';

export function categoryScale(values,palette){
  const colors=styleColors(palette||'Prism',6);
  const index=new Map([...new Set(values)].map((v,i)=>[v,colors[i%colors.length]]));
  return v=>v==null?'#8895a2':index.get(v);
}
export function thematic(rows,all,q){
  const colors=styleColors('Safe',6),missing='#8895a2';
  const category=q.scale==='category',field=category?q.category:q.measure;
  if(!field||!all.some(r=>Object.hasOwn(r,field)))throw Error('请选择可读的分类或度量字段');
  for(const key of [q.label,q.subtitle,q.sized?q.measure:null])if(key&&!all.some(r=>Object.hasOwn(r,key)))throw Error('标签或大小字段不可读，请重新绑定');
  const values=all.map(row=>row[field]);
  const present=values.filter(v=>v!=null);
  if(!category&&present.some(v=>!Number.isFinite(v)))throw Error('请绑定有限数值字段');
  if(q.sized&&(!q.measure||all.some(r=>r[q.measure]!=null&&(!Number.isFinite(r[q.measure])||r[q.measure]<0))))throw Error('大小需要非负数值度量');
  const legend=[];
  let paint;
  if(category){
    const lookup=categoryScale(values,'Safe');
    paint=lookup;
    for(const v of new Set(rows.map(r=>r[field])))if(v!=null)legend.push([String(v),paint(v)]);
  }else if(q.scale==='bands'){
    const cuts=q.cuts;
    if(!cuts?.length||cuts.some((v,i)=>i&&v<=cuts[i-1]))throw Error('分段阈值须严格递增，不能重复或交叉');
    paint=v=>colors[cuts.filter(c=>v>=c).length];
    for(let i=0;i<=cuts.length;i++)legend.push([!i?'小于 '+cuts[0]:i===cuts.length?'不小于 '+cuts.at(-1):'['+cuts[i-1]+', '+cuts[i]+')',colors[i]]);
  }else{
    const lo=present.reduce((n,v)=>Math.min(n,v),Infinity),hi=present.reduce((n,v)=>Math.max(n,v),-Infinity);
    paint=v=>{
      const ratio=hi>lo?(v-lo)/(hi-lo):0;
      return '#'+[35+195*ratio,119-36*ratio,180-134*ratio].map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
    };
    if(present.length)legend.push([String(lo),paint(lo)],...hi>lo?[[String(hi),paint(hi)]]:[]);
  }
  if(values.includes(null)||values.includes(undefined)||q.sized&&all.some(row=>row[q.measure]==null))legend.push(['缺失值',missing]);
  const max=q.sized?all.reduce((m,r)=>Math.max(m,r[q.measure]??0),0):0;
  return {legend,style:row=>({color:row[field]==null||q.sized&&row[q.measure]==null?missing:paint(row[field]),
    radius:q.sized&&max&&row[q.measure]!=null?4+12*Math.sqrt(row[q.measure]/max):7,
    text:[q.label,q.subtitle].filter(Boolean).map(k=>String(row[k]??'')).filter(Boolean).join('\n')})};
}

// 仅裁减文字，原始几何和点选主键全部保留。按屏幕格索引标签包围盒。
export function visibleLabels(data,project,text,size){
  const cells=new Map(),result=[];
  for(const d of data){
    const lines=text(d).split('\n');if(!lines.some(Boolean))continue;
    const {x,y}=project(d);
    const half=Math.max(...lines.map(s=>Array.from(s).length))*size*.55+3;
    const rect=[x-half,y-lines.length*size*1.3-4,x+half,y];
    const keys=[];
    for(let u=Math.floor(rect[0]/64);u<=Math.floor(rect[2]/64);u++){
      for(let v=Math.floor(rect[1]/64);v<=Math.floor(rect[3]/64);v++)keys.push(u+','+v);
    }
    if(keys.some(k=>cells.get(k)?.some(b=>rect[0]<b[2]&&rect[2]>b[0]&&rect[1]<b[3]&&rect[3]>b[1])))continue;
    for(const k of keys){if(!cells.has(k))cells.set(k,[]);cells.get(k).push(rect)}
    result.push(d);
  }
  return result;
}
