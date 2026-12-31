import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fitImage} from './board-image.mjs';

test('整幅等比缩放，竖长看板与宽屏均不裁切',()=>{
  assert.deepEqual(fitImage(800,3200,1440),[720,2880]);
  assert.deepEqual(fitImage(1600,900,1440),[1440,810]);
  assert.throws(()=>fitImage(0,800,1440));
});
