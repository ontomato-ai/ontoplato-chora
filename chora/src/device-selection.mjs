import {selectionDrawing as draw} from './selection-drawing.mjs';
import {t} from './locale.mjs';

export function selectionDrawing(map,controls,deviceCoordinate,changed,options){
  return draw(map,controls,changed,{
    ...options,pointName:t('设备点','Device point'),layerName:t('设备点图层','Device point layer'),
    hint:t('点击地图添加顶点；按住 Shift 点击设备标记，可取该设备的精确位置。','Click to add vertices. Shift-click a device marker for its exact position.'),
    snap(e){
      const marker=document.elementsFromPoint(e.clientX,e.clientY).map(el=>el.closest('.device-pin')).find(el=>el&&map.getContainer().contains(el));
      const id=marker?.dataset.deviceId,exact=id&&deviceCoordinate(id);
      return exact?{coordinates:exact,label:t('已取设备顶点 ','Vertex at device ')+id}:null;
    }
  });
}
