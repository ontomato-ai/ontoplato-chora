// Synthetic tickets for the private Qingchuan demonstration only. Not ontology records.
const rows=[
  ['SIM-001','A0343','传感器','通信检查','待处理'],
  ['SIM-002','A1003','传感器','通信检查','处理中'],
  ['SIM-003','A1051','冷机','告警复核','待处理'],
  ['SIM-004','A1051','冷机','现场检查','处理中'],
  ['SIM-005','A0031','电表','检修记录核验','处理中'],
  ['SIM-006','A0811','冷机','通信检查','待处理'],
  ['SIM-007','A2071','排风机','通信检查','已完成'],
  ['SIM-008','A0919','循环泵','检修复核','已完成'],
  ['SIM-009','A0139','冷机','告警复核','待处理'],
  ['SIM-010','A0379','传感器','通信检查','待处理'],
  ['SIM-011','A0223','循环泵','例行巡检','已完成'],
  ['SIM-012','A2539','循环泵','通信检查','处理中']
];
export function fixture(appId,agentId){
  if(appId!=='app-a840a2df-1360-5eac-8384-4a49ce091be6'||agentId!=='4380c5fb-8844-58c1-9fb7-7ebc69a195f6')return '';
  return JSON.stringify({kind:'模拟工单',domain:'-1',type:'atlas_device',
    orders:rows.map(([id,device,kind,subject,status])=>({id,device,kind,subject,status}))});
}
