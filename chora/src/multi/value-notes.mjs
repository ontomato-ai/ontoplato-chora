import {h} from 'vue';
import {fieldLabel} from '../business-labels.mjs';
import {compareRows,arrangeLabels} from './attention.mjs';

const unitSuffix=/[（(]([%％‰℃°㎡²³μµa-zA-Z0-9/·]+|(?:万|亿|千)?(?:英亩|亩|公顷|平方公里|平方米|公里|千米|米|厘米|毫米|吨|公斤|千克|元|美元|人|户|个|件|次|单|辆|台|家|座|分钟|小时|天|秒|度|摄氏度)(?:\/(?:月|日|年|天|秒|小时))?)[）)]$/;
const format=new Intl.NumberFormat('zh-CN',{maximumSignificantDigits:15});
function metricLine(source,field,n){
 const raw=field==='$count'?'关联数量':fieldLabel(source,field);
 const title=raw.replace(/^pm(25|10)$/i,(_,n)=>n==='25'?'PM2.5':'PM10');
 const match=title.match(unitSuffix)??title.match(/[，,](?:人民币)?(元\/月|单\/日|人\/日)$/);
 const unit=match?.[1]??'';
 const name=match?title.slice(0,match.index):title;
 const value=format.format(n);
 const approx=Number(value.replaceAll(',',''))===n?'':'约';
 return {name,value:approx+value+unit};
}

export function noteField(layer,source,nodes){
 if(!['Point','Column'].includes(layer.type))return;
 if(layer.metricFocus)return layer.metricFocus.field;
 if(layer.measure)return layer.measure;
 const fields=new Set(nodes.filter(n=>n.source===layer.source&&n.visible!==false&&
   (!n.config?.targetLayer||n.config.targetLayer===layer.id)).map(n=>n.config?.measure).filter(Boolean));
 if(fields.size)return fields.size===1?[...fields][0]:undefined;
 // Without a binding, only use an unambiguous metric with a declared unit.
 const candidates=Object.entries(source.display?.labels??{}).filter(([k,label])=>
   ![source.key,source.x,source.y,source.time,layer.x,layer.y,layer.infoTitle].includes(k)&&
   !/编号|标识|经度|纬度|坐标/.test(label)&&unitSuffix.test(fieldLabel(source,k)));
 if(candidates.length===1)return candidates[0][0];
}

export function notePoints(layer,source,data,field,project,width,height){
 const focus=layer.metricFocus,cs=focus?.criteria;
 const comparison=cs&&compareRows(data.map(d=>d.row),cs,focus.logic);
 const hit=!!comparison?.hits.length;
 const selected=cs&&new Set(hit?comparison.hits:comparison.references);
 const points=[];
 for(const {row,position,value} of data){
   if(!position)continue;
   const {x,y}=project(position);
   if(x<0||x>width||y<0||y>height)continue;
   const n=field==='$count'?(layer.measure==='$count'?value:null):row[field];
   const name=row[layer.infoTitle]??row.name??row[layer.label]??row[source.key];
   let label=null;
   if(selected?.has(row))label=cs.map(({field,op,baseline},i)=>{
     const limit=comparison.limits[i],v=row[field];
     const relation=v===limit?'等于':v>limit?'高于':'低于';
     return {...metricLine(source,field,v),relation:' · '+relation+(op?'标准':baseline?'均值':'中位数')};
   });
   if(!cs&&Number.isFinite(n))label=[metricLine(source,field,n)];
   points.push({x,y,label,name,hit,prefix:cs?(hit?'重点 · ':'对照 · '):'',n});
 }
 if(focus&&!cs)points.sort((a,b)=>Number(!!b.label)-Number(!!a.label)||(focus.order==='low'?a.n-b.n:b.n-a.n));
 return points;
}

const ellipsis={overflow:'hidden',whiteSpace:'nowrap',textOverflow:'ellipsis'};
function lineView({name,value,relation=''}){
 return h('div',{title:name+' '+value+relation,style:{display:'flex',gap:'4px'}},[
   h('span',{style:ellipsis},name),
   h('b',{style:{flexShrink:0,fontVariantNumeric:'tabular-nums'}},value),
   relation?h('span',{style:ellipsis},relation):null
 ]);
}

export function renderNotes(points,width,height){
    // Leave the underlying symbols available for click and hover. A value
    // attached to one of several co-located rows is not a location total.
    const seen=new Map();
    const pixel=p=>Math.round(p.x)+','+Math.round(p.y);
    for(const p of points)seen.set(pixel(p),(seen.get(pixel(p))??0)+1);
    const visible=points.map(p=>!p.prefix&&(seen.get(pixel(p))>1||
      /^[-+]?\d+\.\d+,[-+]?\d+\.\d+/.test(p.name))?{...p,label:null}:p);
    const focus=visible.some(p=>p.prefix);
    const budget=focus?Infinity:Math.max(1,Math.min(3,Math.floor(width*height/(232*48*10))));
    const boxes=arrangeLabels(visible,width,height).slice(0,budget);
    return boxes.map(({left,top,w,h:height,point})=>[h('svg',{style:{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none'}},[
      h('line',{x1:point.x,y1:point.y,x2:Math.max(left,Math.min(point.x,left+w)),y2:Math.max(top,Math.min(point.y,top+height)),stroke:point.hit?'#c53924':'#3980b6','stroke-width':2})
    ]),h('div',{class:'bf-note','data-x':point.x,'data-y':point.y,style:{
      position:'absolute',left:left+'px',top:top+'px',width:w+'px',height:height+'px',pointerEvents:'none',
      boxSizing:'border-box',padding:'4px 8px',background:'var(--paper,#fff)',color:'var(--regular,#202938)',
      borderLeft:'3px solid '+(point.hit?'#c53924':'#2169b4'),borderRadius:'6px',boxShadow:'0 2px 8px #15204430',
      fontSize:'12px',lineHeight:'20px',whiteSpace:'nowrap',overflow:'hidden',zIndex:1
    }},[h('strong',{style:{display:'block',...ellipsis}},point.prefix+point.name),...point.label.map(lineView)])]);
  }
