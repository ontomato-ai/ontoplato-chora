import {digest,parseReference,portablePlan} from './protocol.mjs';
import {readAttachment,readHistoricalHtml} from './attachment.mjs';
import {checkedRows,readSource} from '../src/multi/data.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {validateSelection} from '../geo-agent/selection.mjs';

export async function readHistoricalSnapshot(api,ref){
 return decodeSnapshot(await readHistoricalHtml(api,ref));
}
export async function readSnapshot(api,ref){
 return decodeSnapshot(await readAttachment(api,ref,true),parseReference(ref).sha);
}
async function decodeSnapshot({text,createdAt},expected){
 // Extract only the escaped JSON emitted by render.py. Do not mount the
 // document, execute its scripts or turn attachment content into markup.
 const tag='<script type="application/json" id="composition">';
 const start=text.indexOf(tag),end=text.indexOf('</script>',start+tag.length);
 if(start<0||end<0||start!==text.lastIndexOf(tag))throw Error('无法定位唯一的地图快照。');
 const {datasets,...raw}=JSON.parse(text.slice(start+tag.length,end));
 const plan=portablePlan(raw);
 if(expected!==undefined&&await digest(JSON.stringify(plan))!==expected)
   throw Error('快照与本次会话的地图定义不一致。');
 if(!datasets||Object.keys(datasets).length!==plan.sources.length)
   throw Error('快照来源不完整。');
 const data=Object.create(null);
 for(const source of plan.sources){
   if(!Object.hasOwn(datasets,source.id)||datasets[source.id]?.truncation)throw Error('快照缺少地图来源。');
   data[source.id]=checkedRows(await readSource(source,datasets),source);
 }
 return {plan,data,createdAt};
}

export function bindSnapshot(snapshot,plan){
 const scope=p=>p.maps.map(m=>[m.id,m.source,m.focus]);
 if(!sameConfig(plan.analysisRecipe??null,snapshot.plan.analysisRecipe??null)||!sameConfig(plan.sources,snapshot.plan.sources)||!sameConfig(plan.relations,snapshot.plan.relations)||
    !sameConfig(scope(plan),scope(snapshot.plan)))throw Error('草稿与快照的来源或范围不同，请读取本体。');
 validateSelection({...plan,nodes:plan.nodes.filter(n=>!n.config.related)},plan,snapshot.data);
 return snapshot.data;
}
