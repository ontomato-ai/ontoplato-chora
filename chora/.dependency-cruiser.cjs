const shared='^src/analysis/(definition|symbols|geometry|resources|execute|tiles)[.]mjs$';
const delivery='^(src/analysis/|analysis-(service|source)[.]mjs$|src/analysis[.]test[.]mjs$|evaluation/((build-)?analysis-demo|check-chora-(tasks|implementation|previews|followup))[.]mjs$)';
module.exports={forbidden:[
 {name:'分析交付禁止循环引用',severity:'error',from:{path:delivery},to:{circular:true}},
 {name:'分析交付依赖须可解析',severity:'error',from:{path:delivery},to:{couldNotResolve:true}},
 {name:'分析计算不依赖界面或服务',severity:'error',from:{path:shared},to:{path:['^src/analysis/(panel|controls|canvas|geotiff)','^src/multi/(editor|page|state|map|render)','^(serve|analysis-(service|source))[.]','node_modules/(geotiff|vue|@vue|@deck[.]gl|maplibre-gl)/']}},
 {name:'服务端禁止引用展示组件',severity:'error',from:{path:'^analysis-(service|source)[.]mjs$'},to:{path:'^src/(multi/|analysis/(canvas|controls|panel))'}},
 {name:'运行代码不依赖测试与隔离样例',severity:'error',from:{path:'^(src/|geo-agent/|workbench/|analysis-(service|source)[.]|tile-service[.])',pathNot:'[.]test[.]mjs$'},to:{path:'^(evaluation/((build-)?analysis-demo|check-chora-)|src/analysis[.]test[.]mjs$)'}}
],options:{doNotFollow:{path:'node_modules'},enhancedResolveOptions:{exportsFields:['exports'],conditionNames:['import','node','default']}}};
