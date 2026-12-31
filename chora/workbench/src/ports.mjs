import {inject,watch} from 'vue';
export const useMember=()=>inject('metricMember');
export const usePanelContext=()=>inject('analysisPanel');
export function useMemberOutput(port,read){
  const member=useMember(),panel=usePanelContext();
  watch(read,value=>panel.instance.output(member.key,port,value),{immediate:true});
}
