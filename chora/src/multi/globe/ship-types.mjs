import {mobileModels} from './mobility.mjs';
export const ships={
  ferry:['客船','ferry'],cargo:['货船','container_ship'],tanker:['液货船','tanker'],
  tug:['拖轮','tug'],pilot:['引航船','pilot_boat'],fishing:['渔船','fishing_boat'],
  dredger:['疏浚船','dredger'],fast:['高速船','fast_ferry'],sail:['帆船','sailboat'],
  yacht:['游艇','motor_yacht'],generic:['通用船体','generic_vessel']
};
export const shipChoices={auto:'按 AIS 船型码',...Object.fromEntries(Object.entries(ships).map(([k,v])=>[k,v[0]])),...Object.fromEntries(Object.entries(mobileModels).map(([k,v])=>[k,v.label])),off:'仅点位'};
export function shipType(d,v){
  if(v&&v.model!=='auto')return v.model;
  const code=Number(d.row[v?.typeField??'shipType']);
  if(!Number.isInteger(code))return 'generic';
  if(code>=60&&code<70)return 'ferry';
  if(code>=70&&code<80)return 'cargo';
  if(code>=80&&code<90)return 'tanker';
  if(code>=40&&code<50)return 'fast';
  return ({30:'fishing',31:'tug',32:'tug',33:'dredger',36:'sail',37:'yacht',50:'pilot',52:'tug'})[code]??'generic';
}
