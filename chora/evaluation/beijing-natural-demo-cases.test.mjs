import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cases, forbiddenPromptTerms, sourceTypes} from './beijing-natural-demo-cases.mjs';

const plan = JSON.parse(readFileSync(new URL('../examples/beijing/showcase.ontology.plan.json', import.meta.url), 'utf8'));
const planTypes = new Set(plan.sources.map(source => source.type));
const actionPattern = /点击|拖动|切换|圈选|播放|清除|输入/u;

test('北京 Demo 至少有 50 条且编号、提示词、效果唯一', () => {
  assert.ok(cases.length >= 50, '案例数量只有 ' + cases.length);
  assert.equal(new Set(cases.map(item => item.id)).size, cases.length, '案例编号重复');
  assert.equal(new Set(cases.map(item => item.prompt)).size, cases.length, '提示词重复');
  assert.equal(new Set(cases.map(item => item.effectKey)).size, cases.length, '效果标识重复');
  assert.deepEqual([...new Set(cases.map(item => item.id))].sort(), Array.from({length: cases.length}, (_, index) => 'BJ-' + String(index + 1).padStart(3, '0')));
});

test('每条案例都绑定北京计划中的真实来源', () => {
  for (const item of cases) {
    assert.ok(item.sources.length > 0, item.id + ' 没有来源');
    for (const sourceType of item.sources) {
      assert.ok(sourceTypes.includes(sourceType), item.id + ' 使用了未登记来源 ' + sourceType);
      assert.ok(planTypes.has(sourceType), item.id + ' 的来源 ' + sourceType + ' 不在北京地图计划中');
    }
  }
});

test('每条案例都有至少两步可操作交互', () => {
  for (const item of cases) {
    assert.ok(item.interaction.kind, item.id + ' 缺少交互类型');
    assert.ok(item.interaction.steps.length >= 2, item.id + ' 少于两步交互');
    for (const current of item.interaction.steps) {
      assert.ok(current.action && current.target && current.result, item.id + ' 存在不完整交互步骤');
      assert.match(current.action, actionPattern, item.id + ' 的步骤没有点击、拖动、切换、圈选、播放或清除动作');
    }
  }
});

test('提示词不泄露内部组件或底层实现专有名词', () => {
  for (const item of cases) {
    for (const term of forbiddenPromptTerms) {
      assert.equal(item.prompt.includes(term), false, item.id + ' 暴露了禁用词 ' + term);
    }
    assert.match(item.prompt, /北京/u, item.id + ' 没有明确北京真实场景');
  }
});

test('案例数据保持冻结，便于被 Demo 运行器重复读取', () => {
  assert.equal(Object.isFrozen(cases), true);
  for (const item of cases) {
    assert.equal(Object.isFrozen(item), true, item.id + ' 未冻结');
    assert.equal(Object.isFrozen(item.sources), true, item.id + ' 来源未冻结');
    assert.equal(Object.isFrozen(item.interaction.steps), true, item.id + ' 交互步骤未冻结');
  }
});
