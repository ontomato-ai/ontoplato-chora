import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fitPanel} from './panel-size.mjs';

test('工作台面板拒绝仅供组件使用的 SDK，即使脚本未达到压缩阈值',()=>{
 assert.throws(()=>fitPanel('import {MarkdownView} from "@ontomato/sdk/markdown";'),/不能加载/);
 const source='import {ref} from "vue";import {mountPanel} from "@ontomato/sdk/panel";';
 assert.equal(fitPanel(source),source);
});

test('大面板压缩保留模板绑定、外层引用和局部遮蔽',async()=>{
 const rows=Array.from({length:6000},(_,i)=>'{const localWorkspacePosition='+i+';total+=localWorkspacePosition}').join('');
 const packed=fitPanel('const offset=9;const mountPanel=p=>p;export default 1;await mountPanel({setup(){function readPosition(){let total=offset;'+rows+'return total}return {readPosition}}})');
 assert.ok(Buffer.byteLength(packed)<256*1024);
 const {runInNewContext}=await import('node:vm');
 const setup=runInNewContext(packed.replace('export default 1;','').replace('await mountPanel','mountPanel')).setup;
 assert.equal(setup().readPosition(),9+5999*6000/2);
});
