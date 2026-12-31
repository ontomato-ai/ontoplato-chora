import {test} from 'node:test';
import assert from 'node:assert/strict';
import {snapshotInbox} from './snapshot.mjs';

const spec={target:'gauges',inbox:'gauge_input',stamp:'utc',key:'station',columns:['station','reading','utc'],limit:80};
test('快照接收表仅支持明确的字段和安全标识符',()=>{
  for(const invalid of [{key:'absent'},{stamp:'station'},{target:'gauge_input'},{target:'public.x'},
    {inbox:'a'.repeat(60)},{limit:0},{columns:[...spec.columns,'station']},{columns:[...spec.columns,"'bad"]}])
    assert.throws(()=>snapshotInbox({...spec,...invalid}));
  const {install,rollback}=snapshotInbox(spec);
  assert.match(install,/SECURITY INVOKER/);
  assert.match(install,/SHARE ROW EXCLUSIVE MODE NOWAIT/);
  assert.doesNotMatch(rollback,/"gauges"|CASCADE/);
});
