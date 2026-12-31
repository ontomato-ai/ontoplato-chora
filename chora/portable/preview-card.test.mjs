import test from 'node:test';
import assert from 'node:assert/strict';
import {previewCard} from './preview-card.mjs';

test('标题和操作分行，完整保留间隔、单位及链接地址',()=>{
 const target='/applications/app-demo/map?sourceRef=abc.def.abcdefab-012.'+'e'.repeat(64);
 const title='模拟配送路网 · 300 秒可达分析';
 assert.equal(previewCard(title,target),'**'+title+'**\n\n[打开地图 ↗]('+target+')');
});
test('标题不能插入第二个链接或额外段落',()=>{
 const result=previewCard('**[伪造](other)\n> 新段落**','/applications/app-test/map');
 assert.equal(result.split('\n').length,3);
 assert.equal(result.match(/(?<!\\)\]\(/g)?.length,1);
 assert(!result.includes('**[伪造]'));
});
