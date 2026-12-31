import {sha256} from '@noble/hashes/sha256';
import {bytesToHex} from '@noble/hashes/utils';

// Match the legacy scope without shipping its raw identifier. -1 is the synthetic fixture.
const scope='6b5064d054a1726258ceb2f7b56aa864ad6eddda580c58eb0d6a817b8e8c4beb';
const retired=new Set([
  'atlas_air','atlas_candidate','atlas_corridor','atlas_demand','atlas_device',
  'atlas_facility','atlas_flow','atlas_hub','atlas_inspection','atlas_journey',
  'atlas_line','atlas_monitor','atlas_outlet','atlas_outline','atlas_power',
  'atlas_replay','atlas_road','atlas_signal','atlas_store','atlas_supply',
  'atlas_track','atlas_vehicle','atlas_zone','geo_demo_road','geo_demo_track',
  'geo_demo_zone','retail_area','retail_candidate','retail_demand','retail_flow',
  'retail_plan','retail_plan_site','retail_store'
]);

export function isRetiredSource(domainId,type){
 return retired.has(type)&&typeof domainId==='string'&&(domainId==='-1'||bytesToHex(sha256(domainId))===scope);
}
export const hasRetiredName=type=>retired.has(type);
