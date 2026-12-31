import {sameConfig} from '../../src/spatial-assets.mjs';
import {tiles} from '../../src/multi/model.mjs';

// Only a validated private draft can supply layout. No row payloads or
// data-driven tile stores are allowed in the first frame.
export function openingPlan(cover){
 const plan=cover?.draft?.plan;
 if(!cover?.image||cover.deferred||!cover.owner||!cover.ref||!cover.key?.digest||
   !Number.isSafeInteger(cover.draft?.revision)||!plan?.maps?.length||
   plan.analysisRecipe||plan.spatialProject||plan.freeBoard||
   !plan.sources?.length||!plan.layers?.length||
   plan.sources.some(s=>s.kind!=='ontology'||s.workflow||s.rows||s.data)||
   plan.layers.some(l=>tiles(l.type))||
   plan.choraLayers?.some(l=>/TileLayer$/.test(l.view?.component)))return;
 return {pending:true,plan,restored:plan};
}
export function verifyOpening(cover,item,session){
 if(!session?.editable||!session.draft||!sameConfig(session.actor,item.owner)||
    !sameConfig(cover.owner,item.owner)||item.ref!==cover.ref||
    session.draft.revision!==cover.draft.revision||!sameConfig(session.draft.plan,cover.draft.plan))
   throw Error('账号或草稿已变化，请重新打开');
 return session;
}
