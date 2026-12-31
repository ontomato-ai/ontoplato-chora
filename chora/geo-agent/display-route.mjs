import {isRetiredSource} from '../src/retired-sources.mjs';
import {createHash} from 'node:crypto';
import {ownerDigest,displayKey} from './display-layout.mjs';
import {parseReference} from '../portable/protocol.mjs';
import {previewCard} from '../portable/preview-card.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');

// Host-side, before model selection. Supply only authoritative session fields and the
// immutable manifest from this run's mounted skill. Never trust agent or user parameters.
export function displayMatcher({domainId,agentId,manifest}){
 if(!domainId||!agentId||manifest?.version!==1||!manifest.owner||!Array.isArray(manifest.entries))
   throw Error('缺少合法的对话路由配置');
 const index=new Map();
 for(const {aliases=[],plan,digest} of manifest.entries){
   if(!plan?.title||plan.analysisRecipe||plan.datasets||!plan.sources?.length||
      plan.sources.some(s=>s.kind!=='ontology')||digest!==hash(JSON.stringify(plan)))throw Error('未核验的展示声明');
   if(plan.sources.some(s=>isRetiredSource(domainId,s.type)))continue;
   for(const key of aliases){
     if(!/^[a-f0-9]{64}$/.test(key)||index.has(key))throw Error('展示问句冲突或摘要无效');
     index.set(key,{digest,title:plan.title});
   }
 }
 const owner=manifest.owner;
 return function match(turn){
   if(turn.agentId!==agentId||String(turn.user?.domainId)!==domainId||ownerDigest(turn.user)!==owner||
      turn.kind!=='user'||turn.firstTurn!==true||turn.hasContext!==false||turn.attachments?.length!==0||
      typeof turn.text!=='string'||!turn.runId||!turn.sessionId)return null;
   const hit=index.get(displayKey(turn.text));
   if(!hit)return null;
   return hit;
 };
}

export function createDisplayRoute(config){
 const match=displayMatcher(config);
 return async function route(turn,runVisual){
   const hit=match(turn);
   if(!hit)return null;
   turn.signal?.throwIfAborted();
   // The host owns execution, cancellation, artifact persistence and the final message.
   const result=await runVisual({skill:'chora-spatial',command:'visual',signal:turn.signal});
   turn.signal?.throwIfAborted();
   if(!result?.direct||!result.layout||result.warnings?.length||typeof result.delivery!=='string')
     throw Error('展示未完成，请核对技能版本、权限与来源。');
   const link=result.delivery.match(/\]\((\/applications\/app-[a-z0-9-]{1,60}\/(?:map|workbench)\?sourceRef=([\w.-]+))\)$/);
   if(!link)throw Error('缺少已核验的地图链接。');
   const ref=parseReference(link[2]);
   if(ref.session!==turn.sessionId||ref.run!==turn.runId||ref.sha!==hit.digest)
     throw Error('返回的地图不属于本轮或与登记布局不符。');
   return {content:previewCard(hit.title,link[1]),reference:link[2]};
 };
}
