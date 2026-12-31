import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleAsset} from './multi/sample-asset.mjs';
const origin='https://example.org';
const root=origin+'/apps-sdk/component-packages/chora/'+'a'.repeat(64)+'/dist/';
const moduleUrl=root+'multi.mjs';
const ranges=[[0,0,0,0],[1,1,0,0]];
const resolve=(url,module=moduleUrl)=>sampleAsset(url,module,origin,ranges);
test('站点 sample 只加载同包资源，范围外返回同格式空瓦片',()=>{
 const sample=origin+'/chora-tiles/sample/';
 assert.equal(resolve(sample+'1/1/0.mvt?formatTiles=mvt'),root+'sample-xyz/1/1/0.mvt');
 assert.equal(resolve(sample+'1/1/0.png'),root+'sample-xyz/1/1/0.png');
 assert.equal(resolve(sample+'1/0/0.png'),root+'sample-xyz/empty.png');
 assert.equal(resolve(sample+'1/1/1.mvt'),root+'sample-xyz/empty.mvt');
});
test('保留业务源、其他域、越界坐标和非站点模块的原始请求',()=>{
 for(const url of ['/chora-tiles/observations/1/1/0.png','https://other.org/chora-tiles/sample/0/0/0.mvt','/chora-tiles/sample/1/2/0.png','/chora-tiles/sample/20/0/0.png'])
   assert.equal(resolve(url),url);
 const url='/chora-tiles/sample/0/0/0.mvt';
 assert.equal(resolve(url,origin+'/preview.mjs'),url);
});
