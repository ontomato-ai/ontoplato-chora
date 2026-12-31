export const actions=['hide_flows','show_flows','hide_stations','show_stations','light_base','dark_base','unsupported'];
export const labels={hide_flows:'隐藏流向线',show_flows:'显示流向线',hide_stations:'隐藏站点图层',show_stations:'显示站点图层',light_base:'切换到浅色街区',dark_base:'切换到夜间街区'};
export function intent(value){
  if(!value || Object.keys(value).length!==1 || !actions.includes(value.action))throw Error('模型候选未通过动作校验');
  return value.action;
}
