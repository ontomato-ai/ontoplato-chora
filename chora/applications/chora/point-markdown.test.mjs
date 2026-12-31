import test from 'node:test';
import assert from 'node:assert/strict';
import {displayStatistic,pointMarkdown} from './conversation-card.mjs';

const proof=[{listed:true,counts:[12,0,0],rule:''}];
test('保留表格、标题、强调、列表与解释，单一核算总数只放在表格内',()=>{
 const text='## **当前概况**\n\n| 项目 | 内容 |\n|:---|---:|\n| 代号 | **白鹭12** |\n| 记录数 | **999 条** |\n\n- **范围**：当前可见站点\n- 共 999 条记录。\n1. **原因**：站点不代表小时观测。';
 assert.deepEqual(pointMarkdown(text,proof),{body:text.replace('999','12').replace('- 共 999 条记录。\n',''),placed:true});
});
test('按列表结构消除重复，保留代码、链接、数字标识及表格转义',()=>{
 const text='### 核查\n- **范围**：北京\n- **范围**：北京\n\n| 地图 | 图层 |\n| --- | --- |\n| A\\|B | PM2.5 |\n\n[说明](https://example.org)\n\`\`\`\n共 23 条\n\`\`\`';
 assert.deepEqual(pointMarkdown(text,proof),{body:text.replace('- **范围**：北京\n',''),placed:false});
});
test('无总数行则保留外部卡片，单行横表校正数值，多层不误套合计',()=>{
 const text='图层 | 记录数\n---|---\n北京 | 98';
 assert.deepEqual(pointMarkdown(text,proof),{body:'图层 | 记录数\n---|---\n|北京 | 12|',placed:true});
 assert.equal(pointMarkdown(text,[...proof,...proof]).placed,false);
 assert.equal(pointMarkdown('**监测**：请核对。共 33 条。',proof).body,'**监测**：请核对。');
});
test('表格中的重复计数和加粗数字使用快照值，后续解释保留',()=>{
 const result=pointMarkdown('## 统计结果\n|项目|值|\n|---|---|\n|**第一可见图层记录数**|**77 条点位记录**|\n|记录数|77|\n\n- **依据**：仅含站点基础信息。',proof);
 assert.equal(result.body,'## 统计结果\n|项目|值|\n|---|---|\n|**第一可见图层记录数**|**12 条点位记录**|\n\n- **依据**：仅含站点基础信息。');
 assert.equal(result.placed,true);
});
test('跨图解释保留量词指代，标题不重复，图层名称以本轮为准',()=>{
 const a='## 北京站点\n\n|项目|内容|\n|---|---|\n|当前地图完整标题|北京站点|\n|第一可见图层名称|单车站点|\n|该层记录数|99|\n\n- **说明**：不能直接沿用这 12 个点位。\n- 图层和 12 条点位记录与上一轮一致。';
 const {body}=pointMarkdown(a,[{...proof[0],title:'监测站点'}]);
 assert.equal(body,'## 北京站点\n\n|项目|内容|\n|---|---|\n|第一可见图层名称|监测站点|\n|该层记录数|12|\n\n- **说明**：不能直接沿用这些点位。\n- 图层和记录数与上一轮一致。');
});
test('统计数字位于强调内部时保留强调和指代',()=>{
 const text='1. **这 12 条记录只是站点位置。**\n2. **12 个点位代表的是站点个数。** 不能用 12 这个数量推算浓度。';
 assert.equal(pointMarkdown(text,proof).body,'1. **这些记录只是站点位置。**\n2. **这些点位代表的是站点个数。** 不能用这个数量推算浓度。');
});

test('仅缩短统计摘要，保留小量、编号、原始坐标和科学计数',()=>{
 assert.equal(displayStatistic('合计125，算术均值41.666666，差值-0.00012345 kg'),'合计125，算术均值约41.67，差值约-0.00012 kg');
 const raw='ID 3.56789 经度119.123456，均值1.1234e-8，限值2.555';
 assert.equal(displayStatistic(raw),raw);
});
