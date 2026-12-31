// Initialize the same public layout boundary as the host before loading App Builder.
import {installContentLayout} from '../../OntoPlato/ontomato/packages/workbench-server/src/content/layout.ts';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const root=mkdtempSync(join(tmpdir(),'chora-review-'));
process.once('exit',()=>rmSync(root,{recursive:true,force:true}));
installContentLayout({runtimeRoot:root,publicSkillsRoot:root,knowledgeRoot:root,prompts:[],runtimeResources:[]});
