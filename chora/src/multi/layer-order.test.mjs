import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultLayerOrder, previewOrder } from './layer-order.mjs';

test('defaultLayerOrder enforces canonical Z-order with Arc on top per map', () => {
  const plan = {
    maps: [{ id: 'm1' }, { id: 'm2' }],
    layers: [
      { id: 'arc1', map: 'm1', type: 'Arc' },
      { id: 'pt1', map: 'm1', type: 'Point' },
      { id: 'col1', map: 'm1', type: 'Column' },
      { id: 'poly1', map: 'm1', type: 'Polygon' },
      { id: 'line1', map: 'm1', type: 'Line' },
      { id: 'arc2', map: 'm2', type: 'Arc' },
      { id: 'pt2', map: 'm2', type: 'Point' },
    ],
  };
  const out = defaultLayerOrder(plan);
  assert.deepEqual(out.layers.filter(l => l.map === 'm1').map(l => l.id), ['poly1', 'line1', 'pt1', 'col1', 'arc1']);
  assert.deepEqual(out.layers.filter(l => l.map === 'm2').map(l => l.id), ['pt2', 'arc2']);
});

test('previewOrder floats visible Arc layers above non-Arc layers without altering analysis recipes', () => {
  const plan = {
    maps: [{ id: 'm1' }],
    layers: [
      { id: 'arc', map: 'm1', type: 'Arc' },
      { id: 'pt', map: 'm1', type: 'Point' },
    ],
  };
  assert.deepEqual(previewOrder(plan).layers.map(l => l.id), ['pt', 'arc']);
  assert.deepEqual(previewOrder({ ...plan, analysisRecipe: { version: 'chora-analysis-v1', steps: [] } }).layers.map(l => l.id), ['arc', 'pt']);
});
