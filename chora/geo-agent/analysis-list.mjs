// Plain, script-free session attachment. Values are never markup, even for object IDs.
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function analysisList(rows){
 const body=rows.map(({id,ids,meters})=>{
   if(!Array.isArray(ids)||meters!=null&&(!Number.isFinite(meters)||meters<0))
     throw Error('结果缺少有效的附近地点或距离，请核对数据');
   const distance=meters==null?'—':meters.toLocaleString('zh-CN',{maximumFractionDigits:2});
   return '<tr><th scope="row">'+escape(id)+'</th><td>'+escape(ids.join('、')||'未找到')+'</td><td>'+distance+'</td></tr>';
 }).join('');
 return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
   '<title>最近地点明细</title><style>body{font:16px/1.6 system-ui;color:#17334a;margin:4%;max-width:960px}h1{font-size:24px}table{border-collapse:collapse;width:100%}td,th{padding:9px;text-align:left;overflow-wrap:anywhere;border-bottom:1px solid #dce6ec}tr>:last-child{text-align:right}thead{position:sticky;top:0;background:#075c54;color:white}tbody tr:nth-child(even){background:#f3f7fa}</style>'+
   '<h1>最近地点明细</h1><p>共 '+rows.length+' 条 · 直线距离 · 距离相同时列出全部并列地点</p>'+
   '<table><thead><tr><th scope="col">对象编号</th><th scope="col">最近地点编号</th><th scope="col">距离（米）</th></tr></thead><tbody>'+body+'</tbody></table></html>';
}
