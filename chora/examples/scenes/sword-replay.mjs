export const sword={
 title:'联合利剑—2024B',duration:40,
 cues:[
  {at:0,time:'05:04',title:'演习公告',source:'新华社',url:'https://english.news.cn/20241014/3442057aaa884926a226018cf30856b6/c.html',
   detail:'东部战区宣布组织陆军、海军、空军、火箭军等兵力，在台湾海峡及台岛周边开展联合演习。',view:[120.3,23.51,6.22,24,-7]},
  {at:8,time:'08:10',title:'海警巡航',source:'中国海警局 · 新华网',url:'https://www.news.cn/politics/20241014/bd8b069f1023433eb781be7ba5d311c6/c.html',
   detail:'中国海警局通报，4 支海警舰艇编队在台岛周边海域开展执法巡查。海警活动单列记录。',view:[119.45,23.78,7.55,49,15]},
  {at:17,time:'13:05',title:'辽宁舰编队参演',source:'国防部网站',url:'https://www.mod.gov.cn/gfbw/qwfb/16345256.html',
   detail:'公开报道确认辽宁舰航母编队在台岛以东海空域参加演习。画面使用通用舰船模型。',view:[122.24,23.73,7.67,52,-21]},
  {at:26,time:'18:06',title:'演习结束公告',source:'新华社',url:'https://www.news.cn/20241014/a0e1e7c249cd4f76b61f9d32bdbac0ec/c.html',
   detail:'东部战区宣布完成演习各项科目。镜头拉回全域，保留示意航迹供回看。',view:[121.16,24.28,6.9,34,6]},
  {at:34,time:'次晨',title:'跨日观测汇总',source:'台湾防务部门 · 公开回顾',url:'https://www.mnd.gov.tw/en/File/52284#page=5',
   detail:'10 月 14 日晨至 15 日晨的统计。架次可包含重复出动，不能据此推算同一时刻的飞机数。',stats:['军机 153 架次','军舰 14 艘','公务船 12 艘'],view:[120.53,23.42,6.23,20,0]}
 ],
 freeze:26,
 groups:[
  [[119.6,23.92],[.52,.29],2,false],[[122.83,23.63],[.55,.37],.4,false],
  [[121.91,25.88],[.64,.25],4,false],[[120.86,21.35],[.58,.31],1,false],
  [[120.13,24.85],[.78,.38],3,true],[[122.69,24.66],[.69,.42],1,true],
  [[122.24,22.41],[.73,.38],4,true],[[119.6,22.57],[.74,.38],5,true]
 ].map(([center,radius,phase,air],i)=>({center,radius,phase,air,count:air?5:3,label:(air?'AIR':'SEA')+' / 0'+(i%4+1)}))
};
