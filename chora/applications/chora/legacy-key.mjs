import {sha256} from '@noble/hashes/sha256';
import {bytesToHex} from '@noble/hashes/utils';

export function legacyKey(value){
 return typeof value==='string'&&value.length===36?bytesToHex(sha256(value)):null;
}
