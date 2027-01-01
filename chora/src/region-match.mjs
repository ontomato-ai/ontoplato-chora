// XYZ packs can be overscaled. Prefer the most resolved covered view, then newest.
export function regionMatch(rows,[lng,lat,zoom]){
 if(![lng,lat,zoom].every(Number.isFinite))return;
 const x=((lng+180)%360+360)%360-180;
 return rows.filter(({bounds:[w,s,e,n],min})=>zoom>=min&&x>=w&&x<=e&&lat>=s&&lat<=n)
   .sort((a,b)=>b.max-a.max||b.stamp-a.stamp||a.id.localeCompare(b.id))[0];
}

// Run at most one verified open at a time. Movement supersedes pending work.
export function regionFollower({store,view,enabled,show,clear,error}){
 let epoch=0,running=false,queued=false,active;
 function reset(){epoch++;queued=false;active=undefined}
 async function match(){
   const token=++epoch;
   if(!enabled())return;
   if(running){queued=true;return}
   running=true;
   try{
     const rows=await store.list();
     if(token!==epoch||!enabled())return;
     const row=regionMatch(rows,view());
     if(row&&row.path===active?.path&&row.revision===active.revision)return;
     if(active){active=undefined;clear()}
     if(!row)return;
     const pack=await store.open(row);
     if(token!==epoch||!enabled()||regionMatch(rows,view())!==row)return;
     show(pack);active=row;
   }catch{
     if(token===epoch){
       if(active){active=undefined;clear()}
       error();
     }
   }finally{
     running=false;
     if(queued){queued=false;void match()}
   }
 }
 return {match,reset};
}
