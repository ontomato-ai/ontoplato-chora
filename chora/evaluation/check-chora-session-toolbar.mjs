// 登录后由验收脚本传入当前隔离会话的右侧面板。只读检查，禁止创建或保存地图。
import assert from 'node:assert/strict';

export async function checkSessionToolbar(board,mode){
 const header=board.locator('.xp-design .mx-head').first();
 await header.waitFor({state:'visible'});
 const result=await header.evaluate(el=>{
   const visible=selector=>Array.from(el.querySelectorAll(selector)).filter(e=>e.getClientRects().length);
   const labels=selector=>visible(selector).map(e=>e.innerText.trim()||e.getAttribute('aria-label'));
   return {
     actions:labels('button'),
     primary:labels('button.mx-primary'),
     titles:visible(':scope > h2,:scope > input[aria-label="地图标题"]').length,
     statuses:labels(':scope > small.xp-draft'),
     overflow:el.scrollWidth-el.clientWidth,
     dialogs:el.ownerDocument.querySelectorAll('dialog[open]').length
   };
 });
 assert.equal(result.titles,1);
 assert.equal(result.dialogs,0);
 assert.ok(result.primary.length<=1);
 assert.ok(result.overflow<=1);
 assert.equal(new Set(result.actions).size,result.actions.length);
 if(mode==='close'){
   assert.deepEqual(result.actions,['取消','放弃修改','保存并收起']);
   assert.deepEqual(result.primary,['保存并收起']);
   assert.deepEqual(result.statuses,[]);
 }else if(mode==='dirty'){
   assert.deepEqual(result.primary,['保存草稿']);
   assert.deepEqual(result.statuses,['有未保存修改']);
 }else if(mode==='review'){
   assert.deepEqual(result.actions,['取消','应用修改']);
   assert.deepEqual(result.primary,['应用修改']);
 }else if(mode==='publish'){
   assert.deepEqual(result.actions,['取消',result.primary[0]]);
   assert.match(result.primary[0],/^确认(?:重新)?发布$/);
 }else assert.equal(mode,'view');
 return result;
}
