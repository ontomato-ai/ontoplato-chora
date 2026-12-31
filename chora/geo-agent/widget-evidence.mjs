import {widgetKinds} from '../src/multi/model.mjs';
import {inputs,controls} from '../src/multi/contract.mjs';

export function operationRequested(operation,q){
 return ({SUM:/合计|总和|求和/,AVG:/平均|均值/,COUNT:/数量|计数/,MAX:/最高|最大|最强|最多/,MIN:/最低|最小|最弱|最少/})[operation]?.test(q);
}
export function checkWidgetEvidence(config,question){
 const issues=new Set();
 if(config.length!==1&&config.some(layer=>layer.view?.live))
   issues.add('view.live 只允许一个来源和一个图层。同一来源的回放、列表、筛选和统计放在同一个 widgets 数组，不能为回放重复建层');
 for(const {widgets=[]} of config){
   const seen=new Set();
   for(const w of widgets){
     const name=w.component;
     if(name==='ChoraControlBar'&&!widgets.some(item=>item.panel===name))
       issues.add('ChoraControlBar 需要控件以 panel 引用，不能只声明空容器');
     if(w.panel==='ChoraControlBar'&&!Object.hasOwn(inputs,name)&&!Object.hasOwn(controls,name))
       issues.add('ChoraControlBar 仅接收输入控件和地图控制项。'+
         (Object.hasOwn(widgetKinds,name)?name:'该组件')+' 不适用，保留图表可移到 ChoraDockPanel 或省略 panel。数值区间筛选可选 ChoraNumericControl');
     if(!Object.hasOwn(inputs,name)&&seen.has(name))
       issues.add('同层非输入组件不能重复。保留一个，其余数值用明细核查，不改为按组汇总，不引入新口径');
     seen.add(name);
     if(name==='ChoraComparativeFormula'&&w.config?.operation&&!operationRequested(w.config.operation,question))
       issues.add('对比指标无对应汇总依据，不推测聚合方式，可按明细展示实际值');
   }
 }
 if(issues.size)throw Error('请核对组件配置。'+[...issues].join('。')+'。只可纠正一次。');
}
