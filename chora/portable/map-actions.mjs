export const mapParts={道路名称:'roadNames',地名:'places',建筑:'buildings'};
export function togglePart(map,key,visible){
 if(map.provider&&map.provider!=='planet')throw Error('当前底图不支持单独控制标注和建筑。');
 map[key]=visible;
}
export function pinCamera(s,map){
 const runtime=s.runtime.get(map.id);
 if(!runtime)throw Error('请等地图加载完成再保存视角。');
 Object.assign(map,runtime.camera(),{keepCamera:true});
}
export function mapCommand(s,item,text){
 const change=/^(显示|隐藏|打开|关闭)(道路名称|道路名|路名|地名|建筑物?|建筑轮廓)$/.exec(text);
 if(change){
   const key=change[2].startsWith('建筑')?'buildings':change[2]==='地名'?'places':'roadNames';
   togglePart(item,key,['显示','打开'].includes(change[1]));
   return true;
 }
 if(/^(?:将|把)?(?:当前|现在的?)视角(?:设置|设|保存)为默认(?:视角)?$/.test(text)){
   pinCamera(s,item);return true;
 }
 const base=/^(?:底图)?(?:换成|改成|改为|设为|切换到|使用|用)(深色|浅色|街道)(?:底图|地图)?$/.exec(text);
 if(base){
   if(item.provider&&item.provider!=='planet')throw Error('请先切换到 OpenFreeMap 再设置颜色风格。');
   item.background=({深色:'dark',浅色:'positron',街道:'voyager'})[base[1]];return true;
 }
 const term=text.replace(/^(?:底图服务|底图)?(?:换成|改成|改为|切换到|改用|使用|设为|用)/,'');
 if(term===text)return false;
 const matches=s.adapters.studio.bases?.filter(([,name])=>name.replace(/\s+/g,'').toLowerCase()===term.toLowerCase())??[];
 if(matches.length!==1)return false;
 item.provider=matches[0][0];return true;
}
export function openTool(ui,request){
 const text=request.trim().replace(/^请(?:帮我)?/,'').replace(/[。！]$/,'');
 if(/^(添加|新增|管理)数据(?:源)?$/.test(text)&&ui.make){ui.making=true;return true}
 if(/^(新增|添加)(组件|图表)$/.test(text)){ui.mode='添加';return true}
 if(/^(检查地图|检查图层遮挡|调整布局|设置底图)$/.test(text)){
   ui.mode='地图';ui.section=text==='调整布局'?'控件与布局':text==='设置底图'?'常用':'检查';return true;
 }
 return false;
}
