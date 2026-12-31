import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspaceReturn} from './result.mjs';

const path='/applications/app-test/workbench',root='#/applications/app-test';
const editor='#'+path+'?sourceRef=draft-'+'a'.repeat(32);

test('已显示的地图切回本应用根地址且面板被隐藏时只恢复一次',()=>{
  const recover=workspaceReturn(path);
  assert.equal(recover(root,false,true,false),false);
  assert.equal(recover(editor,true,true,false),false);
  assert.equal(recover(root,false,true,false),true);
  assert.equal(recover(root,false,true,false),false);
  assert.equal(recover('#'+path,true,true,false),false);
  assert.equal(recover(root,false,true,false),true);
});

test('正常显示、跨应用、带参入口、分享、离开面板和已卸载时不接管',()=>{
  for(const target of [root+'-another',root+'?standalone=1',root+'?sessionId=s',root+'/map','#/home',editor]){
    const recover=workspaceReturn(path);
    recover(editor,true,true,false);
    assert.equal(recover(target,false,true,false),false,target);
  }
  for(const [start,shown,connected,standalone] of [
    [editor,true,true,false],[editor,false,false,false],[editor,false,true,true],
    [editor+'&standalone=1',false,true,false],['#/home',false,true,false],
  ]){
    const recover=workspaceReturn(path);
    recover(start,true,true,false);
    assert.equal(recover(root,shown,connected,standalone),false,start);
  }
});
