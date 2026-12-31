import {validateToolParams,TOOL_NAMES} from '@carto/agentic-deckgl/definitions';
const layers={点位:'ScatterplotLayer',热力:'HeatmapLayer',四边形网格:'QuadbinLayer',六边形网格:'H3HexagonLayer',三维柱状:'ColumnLayer',飞线:'ArcLayer',区域设色:'GeoJsonLayer'};
const kinds=['points','heat','grid','hex','column','arcs','regions'];
const styles={深色:'dark-matter',浅色:'positron',彩色:'voyager',Voyager:'voyager',Positron:'positron','Dark Matter':'dark-matter'};
export function deckCandidate(input){
  const result=validateToolParams(TOOL_NAMES.SET_DECK_STATE,input);
  if(!result.success||Object.keys(input).some(k=>!['layers','initialViewState','mapStyle'].includes(k)))throw Error('地图指令校验失败');
  const {layers:requested,initialViewState:view,mapStyle}=result.data;
  const change={};
  if(requested){
    const index=Object.values(layers).indexOf(requested[0]?.['@@type']);
    if(requested.length!==1||index<0||Object.keys(requested[0]).length!==1)throw Error('仅允许切换当前对象的图层类型');
    change.mapKind=kinds[index];
  }
  if(mapStyle)change.background=mapStyle==='dark-matter'?'dark':mapStyle;
  if(view){
    if(view.zoom>18||Math.abs(view.latitude)>85||view.pitch>60||Object.keys(input.initialViewState).some(k=>!['longitude','latitude','zoom','pitch','bearing'].includes(k)))throw Error('视角超出地图范围');
    change.view=view;
  }
  if(!Object.keys(change).length)throw Error('缺少地图操作');
  return change;
}
export function readCommand(text){
  const spec={};
  for(const part of text.trim().split(/[，,；]/)){
    const word=part.trim().replace(/^(?:请)?(?:把地图|地图)?(?:切换到|切换为|切到|改成|显示|使用|定位到)?/,'').replace(/底图$/,'');
    const xy=word.match(/^(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(?:缩放)?(\d+(?:\.\d+)?)(?:\s+倾角(\d+))?$/);
    if(Object.hasOwn(layers,word)&&!spec.layers)spec.layers=[{'@@type':layers[word]}];
    else if(Object.hasOwn(styles,word)&&!spec.mapStyle)spec.mapStyle=styles[word];
    else if(xy&&!spec.initialViewState)spec.initialViewState={longitude:+xy[1],latitude:+xy[2],zoom:+xy[3],...(xy[4]?{pitch:+xy[4]}:{})};
    else throw Error('无法识别指令，请按示例输入图层、底图或经纬度和缩放级别');
  }
  return deckCandidate(spec);
}
