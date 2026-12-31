import {h,defineComponent} from 'vue';
import {Composer} from './page.mjs';
import {readSource} from './data.mjs';
import {zoneRows,legacyBindings} from '../compatibility/campus-bindings.mjs';
import {upgradeReports} from '../compatibility/report-columns.mjs';
import {useWorkspace} from './workspace.mjs';

// Shared assembly boundary for the SDK entry and the offline preview.
export const ChoraMapView=defineComponent({props:['plan','snapshot','member','reader','adapters'],setup(props,{slots}){
  const reader=(source,snapshot,signal)=>source.kind==='zones'?zoneRows():(props.reader??readSource)(source,snapshot,signal);
  const plan=upgradeReports(props.plan);
  const workspace=useWorkspace(props,plan);
  return ()=>{
    const session=workspace?.session.value;
    const draft=session?.saved;
    const current=draft?upgradeReports(JSON.parse(draft.config.definition)):plan;
    return h(Composer,{...props,key:session?'draft':'published',plan:current,reader,workspace,
      adapters:props.adapters??legacyBindings},slots);
  };
}});
