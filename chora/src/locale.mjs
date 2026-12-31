export function normalize(value){return value?.toLowerCase().startsWith('zh')?'zh-CN':'en'}
function preferredLanguage(){
  // The workbench supplies the locale on the document in opaque-origin previews.
  if(location.href==='about:srcdoc')return document.documentElement.lang;
  try{return localStorage.getItem('app-locale')}
  catch(error){
    if(error.name!=='SecurityError')throw error;
    return document.documentElement.lang;
  }
}
export const language=normalize(new URLSearchParams(location.search).get('lang')||preferredLanguage()||'zh-CN');
export const t=(zh,en)=>language==='en'?en:zh;
document.documentElement.lang=language;
export const mapLocale=language==='zh-CN'?{'NavigationControl.ZoomIn':'放大','NavigationControl.ZoomOut':'缩小','NavigationControl.ResetBearing':'重置正北','AttributionControl.ToggleAttribution':'显示或隐藏地图署名','Map.Title':'地图'}:{};
