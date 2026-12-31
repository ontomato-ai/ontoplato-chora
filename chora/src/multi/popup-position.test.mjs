import test from 'node:test';
import assert from 'node:assert/strict';
import {popupPosition} from './popup-position.mjs';
test('窄图信息卡避开上下选中点，宽图优先侧置',()=>{
  for(const hover of [false,true]){
    const top=popupPosition(240,360,120,30,hover);
    assert.ok(parseFloat(top.top)>30);
    const bottom=popupPosition(240,360,120,290,hover);
    assert.ok(parseFloat(bottom.bottom)>70);
    assert.ok(parseFloat(bottom.maxHeight)+parseFloat(bottom.bottom)<=352);
    assert.ok(parseFloat(popupPosition(800,400,100,10,hover).left)>100);
    assert.equal(parseFloat(popupPosition(800,400,760,10,hover).left),760-16-(hover?240:306));
  }
});
