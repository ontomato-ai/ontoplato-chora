import {validId} from '../src/multi/model.mjs';

const normalize=text=>text.normalize('NFKC').replace(/\s+/gu,'');
const kinds={占比:'ChoraPie',比例:'ChoraPie',饼图:'ChoraPie',圆环图:'ChoraPie',数量:'ChoraBar',条形图:'ChoraBar',柱状图:'ChoraBar',直方图:'ChoraHistogram'};
export function simpleChartRequest(question){
 const text=normalize(question).replace(/[。!]$/u,'');
 if(/保存|发布|更新|修改|不要|忽略|只看|合计|平均|排行|走势|趋势|最大|最小|总和|按月|按日|按年/.test(text))return;
 const m=/^(?:请)?(?:帮我)?(?:画|做|生成|显示)(?:一?张)?([\p{L}\d]+?)(?:的)?地图,?(?:旁边)?按([\p{L}\d]+?)(?:看|画|显示|展示)(?:一下|一?个)?(?:各类|各自的)?(占比|比例|饼图|圆环图|数量|条形图|柱状图|直方图)(?:,点(?:一下|选)?图表看对应位置)?$/u.exec(text);
 if(m)return {subject:m[1],dimension:m[2],kind:kinds[m[3]]};
}
export function bindSimpleChart(request,bindings){
 const sources=bindings.sources.filter(s=>s.x&&s.y&&s.key&&validId(s.type)&&normalize(s.name)===request.subject);
 if(sources.length!==1)return;
 const [s]=sources;
 const fields=bindings.fields[s.type].filter(f=>normalize(f.label)===request.dimension);
 if(fields.length!==1)return;
 const [field]=fields;
 if(field.primaryKey||[s.key,s.x,s.y,s.time].includes(field.name))return;
 const measure=request.kind==='ChoraHistogram';
 if(measure?!/^(?:decimal|number|numeric|float|double|real|long|int(?:eger)?|bigint|smallint)$/i.test(field.type):
    !/^(?:varchar|char|string|text|boolean|bool)$/i.test(field.type))return;
 return {source:s,field,measure};
}
