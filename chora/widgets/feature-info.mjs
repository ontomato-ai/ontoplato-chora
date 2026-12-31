import React from 'react';
import WrapperWidgetUI from '@carto/react-ui/src/widgets/WrapperWidgetUI.js';
import TooltipData from '@carto/react-ui/src/components/organisms/TooltipData.js';
import Close from '@mui/icons-material/esm/Close.js';
import Settings from '@mui/icons-material/esm/Tune.js';
import Panel from '@mui/icons-material/esm/ViewSidebarOutlined.js';
import Popup from '@mui/icons-material/esm/PlaceOutlined.js';

export {TooltipData};
export function FeatureInfo({title,items,panel,onSwitch,onClose,onSettings}){
  const actions=[];
  function action(id,label,Icon,callback){
    if(callback)actions.push({id,name:label,label,tooltip:{text:label},icon:React.createElement(Icon,{fontSize:'small'}),action:callback});
  }
  action('settings','配置信息卡',Settings,onSettings);
  action('switch',panel?'改为地图弹窗':'改为右侧面板',panel?Popup:Panel,onSwitch);
  action('close','关闭信息卡',Close,onClose);
  return React.createElement(WrapperWidgetUI,{title,actions,expandable:false,margin:0},
    React.createElement(TooltipData,{items}));
}
