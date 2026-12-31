import {calculate} from '../../geo-agent/spatial.mjs';
import {disks} from '../../geo-agent/geometry.mjs';

// Only pass visible point features. An arbitrary location has no object to exclude.
export function quickQuery(op,points,items,radius,exclude){
  if(!points.length)return {};
  const [origin,end]=points,center=origin.xy;
  const loaded={sources:[{id:'points',key:'index',geometry:'geometry'}],data:{points:[]}};
  if(op==='distance')return end?calculate(loaded,{op,a:center,b:end.xy}):{};
  if(op==='radius'&&!(Number.isFinite(radius)&&radius>0))throw Error('请输入大于 0 的半径');
  const rows=loaded.data.points;
  items.forEach((item,index)=>{
    if((op==='nearest'||exclude)&&item.key===origin.key&&origin.key!=null)return;
    rows.push({index,geometry:item.geometry});
  });
  const found=calculate(loaded,{op:op==='radius'?'buffer':'nearest',from:'points',center,radius});
  const range=op==='radius'?disks([{geometry:{type:'Point',coordinates:center}}],radius)[0].geometry:null;
  return {range,hits:found.map(({id,meters})=>({item:items[id],meters}))};
}
