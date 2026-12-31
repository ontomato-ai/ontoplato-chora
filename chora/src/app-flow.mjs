import {request,coordinates} from './spatial-assets.mjs';
import {beijingTime} from './beijing-time.mjs';

export async function loadSource(type){
  const rows=[];let fields=[];
  for(let page=1;;page++){
    const reply=await request('/api/data-query/data/getWholeClassDataByPage','POST',{classname:type,pagenum:page,pagecount:100});
    const r=Array.isArray(reply.data)?reply:reply.data;
    if(!Array.isArray(r?.data)||!Number.isInteger(r.total_page)||!Array.isArray(r.readable_fields))throw Error('无法确认对象分页与可读字段');
    fields=r.readable_fields;rows.push(...r.data);
    if(page>=r.total_page)return {fields,rows};
    if(!r.data.length)throw Error('对象分页提前结束，请重新读取');
  }
}
const usableKey=k=>['number','string','boolean'].includes(typeof k)&&k!=='';
export function evaluateNodes(nodes,sources){
  const outputs=new Map();
  const upstream=id=>{const out=outputs.get(id);if(!out||out.error)throw Error('请选择有效的上游节点');return out};
  const field=(out,k)=>{if(!out.fields.includes(k))throw Error('请选择当前可读字段');return k};
  for(const n of nodes){
    try{
      let rows,fields;
      if(n.kind==='source'){
        const src=sources.get(n.type);if(!src||src.error)throw Error(src?.error||'请选择本体对象类型');
        fields=src.fields.map(k=>n.id+'.'+k);
        rows=src.rows.map(r=>Object.fromEntries(src.fields.map((k,i)=>[fields[i],r[k]])));
      }else if(n.kind==='join'){
        const a=upstream(n.left),b=upstream(n.right);
        if(a.fields.some(k=>b.fields.includes(k)))throw Error('左右输入需要独立的数据源节点');
        field(a,n.lkey);field(b,n.rkey);fields=[...a.fields,...b.fields];rows=[];
        const index=new Map();for(const r of b.rows){const k=r[n.rkey];if(!usableKey(k))continue;if(!index.has(k))index.set(k,[]);index.get(k).push(r)}
        for(const r of a.rows)for(const match of index.get(r[n.lkey])||[]){if(rows.length>=100000)throw Error('关联超过 100000 行，请先筛选数据源');rows.push({...r,...match})}
      }else if(n.kind==='filter'){
        const a=upstream(n.input);field(a,n.field);fields=a.fields;rows=a.rows.filter(r=>n.value===''||String(r[n.field]??'')===n.value);
      }else throw Error('不支持的节点');
      outputs.set(n.id,{fields,rows});
    }catch(e){outputs.set(n.id,{error:e.message,fields:[],rows:[]})}
  }
  return outputs;
}
export function initialFlow(type,mapping){
  const ref=k=>mapping[k]?'s1.'+mapping[k]:'';
  return {version:1,nodes:[{id:'s1',kind:'source',type}],output:'s1',mapping:Object.fromEntries(['longitude','latitude','label','category','time'].map(k=>[k,ref(k)]))};
}
export function resultData(flow,results){
  const out=results.get(flow.output),m=flow.mapping;
  if(!out||out.error)throw Error(out?.error||'请选择输出节点');
  if(!m.longitude||!m.latitude||m.longitude===m.latitude||Object.values(m).some(k=>k&&!out.fields.includes(k)))throw Error('请检查地图与图表的字段映射');
  return out.rows.flatMap((row,i)=>{
    const pos=coordinates(row,m);
    if(!pos)return [];
    const time=String(row[m.time]??'');
    return [{type:'Feature',geometry:{type:'Point',coordinates:pos},properties:{label:String(row[m.label]??i+1),category:String(row[m.category]??''),time:beijingTime(time)?.slice(0,13)??time}}];
  });
}

// Joined rows need a unique identity within one load, even for one-to-many joins.
export async function workflowRows(flow,read=loadSource){
  const inputs=new Map();
  for(const node of flow.nodes){
    if(node.kind==='source'&&!inputs.has(node.type))inputs.set(node.type,await read(node.type));
  }
  const results=evaluateNodes(flow.nodes,inputs);
  const out=results.get(flow.output);
  if(!out||out.error)throw Error(out?.error||'请选择有效的工作流输出');
  if(Object.values(flow.mapping).some(k=>k&&!out.fields.includes(k)))throw Error('工作流字段不可读，请检查绑定');
  return out.rows.flatMap((row,i)=>coordinates(row,flow.mapping)?[{...row,$row:String(i+1)}]:[]);
}
