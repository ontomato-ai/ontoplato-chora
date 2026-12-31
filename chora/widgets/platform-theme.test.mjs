import test from 'node:test';
import assert from 'node:assert/strict';
import {platformTheme} from './platform-theme.mjs';

test('缺少宿主变量保留组件主题，接入平台后轴线文字跟随主题且不改变专题色',()=>{
 const base={palette:{secondary:{main:'#008877'},grey:{900:'#222'}},typography:{}};
 const values={};
 const style={getPropertyValue:key=>values[key]??'',fontFamily:'system-ui'};
 assert.equal(platformTheme(base,style),base);
 Object.assign(values,{'--sdk-text-color-primary':'#fff','--sdk-text-color-secondary':'#bbb',
   '--sdk-bg-color':'#111','--sdk-border-color-light':'#333','--text-xs':'12px'});
 const next=platformTheme(base,style);
 assert.deepEqual(next.components.MuiTableCell.styleOverrides.stickyHeader,{backgroundColor:'#111',color:'#fff'});
 assert.equal(next.palette.grey[900],'#fff');
 assert.equal(next.palette.text.secondary,'#bbb');
 assert.equal(next.palette.background.paper,'#111');
 assert.equal(next.palette.secondary,base.palette.secondary);
 assert.equal(next.typography.caption.fontSize,'12px');
 assert.equal(base.palette.grey[900],'#222');
});
