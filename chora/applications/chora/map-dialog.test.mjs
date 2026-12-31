import test from 'node:test';
import assert from 'node:assert/strict';
import {mapDialog} from './map-dialog.mjs';

test('地图弹窗使用原生焦点管理，忙碌时 Esc 不得中断操作',()=>{
 const log=[],busy={value:true};
 const dialog=mapDialog('地图资源',busy,()=>log.push('cancel'));
 const el={showModal:()=>log.push('modal'),close:()=>log.push('closed')};
 const event={preventDefault:()=>log.push('prevent')};
 assert.equal(dialog['aria-label'],'地图资源');
 dialog.onVnodeMounted({el});
 dialog.onCancel(event);
 assert.deepEqual(log,['modal','prevent']);
 busy.value=false;
 dialog.onCancel(event);
 dialog.onVnodeBeforeUnmount({el});
 assert.deepEqual(log,['modal','prevent','prevent','cancel','closed']);
});
