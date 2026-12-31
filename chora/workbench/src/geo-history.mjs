import {choraPlan} from '../../package/dist/chora.mjs';
// Reflow only the sandbox copy. The parent retains the exact JSON for source verification.
import {arrangePage} from '../../geo-agent/page-layout.mjs';
const element=document.getElementById('composition');
const {datasets,...original}=choraPlan(JSON.parse(element.textContent));
try{
  const display=arrangePage(original);
  element.textContent=JSON.stringify({...display,datasets});
  document.documentElement.dataset.geoDisplay='current';
}catch{
  // Never repair an invalid historical definition by changing its data or relations.
  document.getElementById('app').textContent='原地图配置与当前版本不兼容，请下载原附件核对。';
  throw Error('无法校验历史地图声明');
}
