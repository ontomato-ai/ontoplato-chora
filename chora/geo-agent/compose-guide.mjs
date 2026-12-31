export function composeGuide(guide,tiles){
 const route='新的地理业务问题（含周边资源、覆盖、分布、位置、时空变化与比较）即使没有要求制图，也先使用 tiles.cjs atlas、fields、design 自主制图，无需用户提供标题和编号。明确要求新建个人地图并保存草稿（含保存个人草稿、按键关联、空间连接和专题图）的请求统一使用本技能 tiles.cjs catalog、components、compose。禁止改走 geo.cjs discover/create、--draft 或应用发布。';
 return guide.replace('# 空间分析','# 空间分析\n'+tiles)
   .replace('新图先按下文运行 discover','仅前述会话地图与个人草稿流程都不适用时，新图才按下文运行 discover')
   .replace(/^(description: )/m,'$1'+route)
   .replace('## 业务地图生成与核验 v2','## 业务地图生成与核验 v2\n'+route)
   .replace('2. 按 discover 结果选择','2. '+route+' 其他请求按 discover 结果选择');
}
