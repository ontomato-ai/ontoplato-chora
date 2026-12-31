import test from 'node:test';
import assert from 'node:assert/strict';
import {pointNarrative} from './conversation-card.mjs';

const proof=[{rule:'只统计可见站点',answers:['达到阈值 7 条']}];
test('同源应用复合问题保留代号、标题、图层和解释，数字由已有卡片给出',()=>{
 const text='验收代号：白鹭9452e\n当前地图标题：北京站点验收e42ac2\n第一可见图层：监测站位置\n该图层记录数：12 条点位记录\n\n以上为只读引用当前地图快照，未制图、未修改。';
 assert.equal(pointNarrative(text,proof),text.replace('该图层记录数：12 条点位记录\n\n',''));
 const jersey='**验收代号**：白鹭9452e\n- 第一可见图层：单车站点位置（本轮统计该图层命中 78 条点位记录）\n- 该图层记录数：99 条\n未修改。';
 assert.equal(pointNarrative(jersey,proof),'验收代号：白鹭9452e\n第一可见图层：单车站点位置\n未修改。');
});
test('核算数字不重复，保留同句中的地点、独立建议和时间',()=>{
 assert.equal(pointNarrative('地图标题：北京，图层：中心站，共 1,234 条记录。建议 18:00 核实。',proof),'地图标题：北京，图层：中心站。建议 18:00 核实。');
 assert.equal(pointNarrative('共 12 条记录。\n只统计可见站点\n达到阈值 7 条\n平均值为 19.3。',proof),'');
 assert.equal(pointNarrative('第一可见图层为“监测站位置”，该图层命中 12 条点位记录。',proof),'第一可见图层为“监测站位置”。');
 assert.equal(pointNarrative('代号：A12\n代号：A12\n图层：PM2.5',proof),'代号：A12\n图层：PM2.5');
 assert.equal(pointNarrative(null,proof),'');
});
test('刷新后去掉重复命中数，保留范围与跨图解释',()=>{
 assert.equal(pointNarrative('该图层记录数：78 条\n统计结果（当前筛选命中 78 个对象，未配置圈选筛选）。',proof),'统计结果（未配置圈选筛选）。');
 const result=pointNarrative('该图层记录数：12 条（本轮当前范围全部记录，未配置判断条件，无圈选）\n北京这张的「监测站点」12 条，与之前泽西的「单车站点」78 条，来自不同的数据来源和对象。\n本轮核算只覆盖北京这张图的 12 条点位记录，78 条属于另一张地图的范围。',proof);
 assert.equal(result,'（本轮当前范围全部记录，未配置判断条件，无圈选）\n北京这张的「监测站点」，与之前泽西的「单车站点」，来自不同的数据来源和对象。\n本轮核算只覆盖北京这张图的记录，另一组记录属于另一张地图的范围。');
});
test('表格计数行与括注去重后不留空标签，正文仍解释统计范围',()=>{
 const text='| 完整标题 | 单车 |\n| 该图层记录数 | 78 |\n当前是北京（12 个点位），上一张是泽西（78 个点位）。只能引用本轮快照中的 12，不能拼接。';
 assert.equal(pointNarrative(text,proof),'完整标题 · 单车\n当前是北京，上一张是泽西。只能引用本轮快照中的核算值，不能拼接。');
});
test('不同表格标签和中文量词不额外重复站点数',()=>{
 const text='| 该层记录数 | 12 |\n这一层只有 12 个监测站点位，记录的是站点本身，不含逐小时的观测数值。';
 assert.equal(pointNarrative(text,proof),'这一层只有监测站点位，记录的是站点本身，不含逐小时的观测数值。');
});
