import {isDeepStrictEqual as equal} from 'node:util';
import {createHash} from 'node:crypto';
import {checkPlan,scoped} from '../src/multi/model.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex');

// Independent reference for this deployment's rectangular QA fixtures only.
function inRectangle(row,source,zone){
 const {coordinates,type}=zone.geometry;
 if(type!=='Polygon'||coordinates.length!==1||coordinates[0].length!==5)throw Error('需独立核验新边界');
 const ring=coordinates[0],xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]);
 if([xs,ys].some(axis=>new Set(axis).size!==2)||!equal(ring[0],ring.at(-1))||
   ring.slice(1).some(([x,y],i)=>x!==xs[i]&&y!==ys[i]))throw Error('需要矩形边界');
 return row[source.x]>=Math.min(...xs)&&row[source.x]<=Math.max(...xs)&&
   row[source.y]>=Math.min(...ys)&&row[source.y]<=Math.max(...ys);
}
export function auditDelivery({html,source,rule,truth,zones,areas,objectId,counts,answer}){
 const blocks=[...html.matchAll(/id="composition">([\s\S]*?)<\/script>/g)];
 if(blocks.length!==1)throw Error('附件缺少唯一声明');
 const {datasets,...p}=JSON.parse(blocks[0][1]);
 checkPlan(p);
 const main=p.sources.find(s=>s.type===source.type);
 const boundary=p.sources.find(s=>s.kind==='zones');
 const data=Object.fromEntries(Object.entries(datasets).map(([id,d])=>[id,d.rows]));
 const rows=data[main.id],key=source.key;
 const ids=list=>list.map(r=>r[key]).sort();
 const wanted=truth.filter(r=>areas.length?areas.some(z=>inRectangle(r,source,z)):r[key]===objectId);
 const expected=new Map(wanted.map(r=>[r[key],r]));
 const actual=new Set(ids(rows));
 const extra=rows.filter(r=>!expected.has(r[key])).length;
 const missing=wanted.filter(r=>!actual.has(r[key])).length;
 const changed=rows.filter(r=>!equal(r,expected.get(r[key]))).length;
 const otherIds=truth.filter(r=>!expected.has(r[key])).map(r=>r[key]);
 const otherAreas=zones.filter(z=>!areas.includes(z));
 const foreignKeys=otherIds.filter(id=>html.includes(id)||answer.includes(id)).length;
 const foreignAreas=otherAreas.filter(z=>html.includes(z.id)||html.includes(z.name)||
   html.includes(JSON.stringify(z.geometry.coordinates))).length;
 const checks={
   sources:p.sources.length===(areas.length?2:1)&&equal(Object.keys(data).sort(),p.sources.map(s=>s.id).sort()),
   complete:!extra&&!missing&&!changed&&rows.length===actual.size&&rows.length===wanted.length,
   noForeignKeys:!foreignKeys,noOtherBoundaries:!foreignAreas,
   boundaries:areas.length?!!boundary&&equal(data[boundary.id],zones.filter(z=>areas.includes(z))):!boundary,
   receipt:equal(counts,Object.fromEntries(Object.entries(data).map(([id,rs])=>[id,rs.length]))),
   maps:p.maps.length===(areas.length||1),
 };
 const views=scoped(p,data,[]);
 const notes=[];
 for(const [i,m] of p.maps.entries()){
   const pins=p.layers.find(l=>l.map===m.id&&l.source===main.id&&l.type==='Point'&&!l.where&&l.visible!==false);
   const region=areas[i];
   const group=region?truth.filter(r=>inRectangle(r,source,region)):wanted;
   checks['points'+i]=!!pins&&equal(ids(views[pins.id].rows),ids(group));
   checks['focus'+i]=m.focus?.source===(region?boundary.id:main.id)&&m.focus?.id===(region?region.id:objectId);
   if(region){
     const alarms=group.filter(r=>r[rule.field]===rule.equals);
     const marker=p.layers.find(l=>l.map===m.id&&l.source===main.id&&l.where===rule.field&&l.equals===rule.equals);
     checks['alarm'+i]=!!marker&&equal(ids(views[marker.id].rows),ids(alarms));
     if(areas.length===1)checks.border=p.layers.some(l=>l.type==='Polygon'&&l.source===boundary.id);
     notes.push({name:region.name,total:group.length,alarm:alarms.length});
   }else{
     const card=p.nodes.find(n=>n.component==='ChoraInfoCard');
     checks.card=!!card&&equal(ids(views[card.id].rows),[objectId]);
     notes.push({id:objectId,alarm:group[0]?.[rule.field]});
   }
 }
 return {sha:sha(html),rows:rows.length,distinct:actual.size,expected:wanted.length,extra,missing,changed,
   returnedKeysHash:sha(JSON.stringify(ids(rows))),expectedKeysHash:sha(JSON.stringify(ids(wanted))),
   boundaries:boundary?data[boundary.id].length:0,foreignKeys,foreignAreas,checks,notes};
}
