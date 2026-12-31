import assert from 'node:assert/strict';

// The local analysis demo has six points within one kilometre of its centre.
export async function quickMapCheck(page){
  const map=page.locator('.mx-canvas'),panel=map.locator('.qa-map');
  const click=name=>panel.getByRole('button',{name,exact:true}).click();
  await page.getByRole('button',{name:'空间分析',exact:true}).click();
  await map.click({position:{x:60,y:90}});
  await panel.locator('summary').waitFor();
  assert.match(await panel.innerText(),/中心 · -?\d+\.\d+, -?\d+\.\d+/);
  await click('5 公里');
  assert.match(await panel.innerText(),/6 个点位/);
  await panel.getByLabel('半径',{exact:true}).fill('0');
  await panel.getByRole('alert').waitFor();
  await click('500 米');
  await map.locator('.qa-grip').waitFor({state:'attached'});
  await click('查找最近');
  assert.match(await panel.innerText(),/1 个点位/);
  await click('测距');
  await map.click({position:{x:75,y:80}});
  await map.click({position:{x:180,y:130}});
  assert.match(await panel.innerText(),/直线距离/);
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'detached'});
  assert.equal(await map.locator('.qa-grip').count(),0);
}
