import distance from '@turf/distance';
import {mobileModels} from './mobility.mjs';
import {shipType} from './ship-types.mjs';

// Nearby moving ships of a different kind make the next shot easier to follow.
export function nextShip(data,current,seen,player,settings){
  const next=player.frames[player.index.value+1];
  const origin=current?.position;
  const available=data.filter(d=>d.key!==current?.key&&!seen.has(d.key)&&!d.group);
  const kind=current&&shipType(current,settings);
  const ranked=available.map(d=>{
    const point=next?.byKey.get(d.key);
    const inMotion=mobileModels[settings?.model]?point&&(point[0]!==d.position[0]||point[1]!==d.position[1]):d.row.sog>0.5;
    const moving=inMotion&&point&&!next.jumps?.has(d.key)&&!next.split;
    const km=origin?distance(origin,d.position):0;
    return {d,score:Math.log1p(km)+(moving?0:6)+(kind===shipType(d,settings)?1.8:0)};
  });
  ranked.sort((a,b)=>a.score-b.score);
  return ranked[0]?.d;
}

// Every scheduled action is cancelled on manual input or a clock replacement.
export function director({getMap,loaded,aim,player,selected,current,fleet,settings,phase,follow,center,orbit,stopOrbit,motion}){
  const seen=new Set();
  let timer,clock;
  function stop(){
    if(!phase.value)return;
    clearTimeout(timer);
    phase.value='';
    aim(null);
    stopOrbit();
    getMap()?.stop();
    clock=null;
  }
  function after(ms,action){
    timer=setTimeout(()=>{
      if(!phase.value||motion.matches||clock!==player.value||!current.value||document.hidden){stop();return}
      action();
    },ms);
  }
  // Give the destination tiles a bounded settling period after large zoom changes.
  function settle(action,remaining=24){
    if(remaining&&!loaded())after(200,()=>settle(action,remaining-1));
    else after(350,action);
  }
  function followShot(){
    phase.value='跟随';
    follow.value=true;
    clock.play();
    after(4300,()=>{
      phase.value='环绕';
      orbit();
      after(7200,switchTarget);
    });
  }
  function approach(){
    const ship=current.value;
    const profile=mobileModels[settings.value?.model];
    const heading=clock.frames[clock.index.value].bearings?.get(ship.key)??ship.row.cog??0;
    const small=['pilot','tug','fishing','yacht','sail'].includes(shipType(ship,settings.value));
    const large=['cargo','tanker'].includes(shipType(ship,settings.value));
    phase.value='靠近'+(profile?.label??'船舶');
    getMap().flyTo({center:center(ship),zoom:profile?.zoom??(small?16.45:large?14.55:15.35),
      pitch:settings.value?.model==="aircraft"?30:61,bearing:heading-53,duration:2700});
    after(2850,()=>settle(followShot,10));
  }
  function switchTarget(){
    stopOrbit();
    clock.pause();
    follow.value=false;
    if(clock.time.value>=clock.end){stop();return}
    let target=nextShip(fleet.value,current.value,seen,clock,settings.value);
    if(!target){
      seen.clear();
      target=nextShip(fleet.value,current.value,seen,clock,settings.value);
    }
    if(!target){stop();return}
    seen.add(target.key);
    selected.value=target.key;
    aim(center(target));
    phase.value='切换目标';
    getMap().flyTo({center:center(target),zoom:settings.value?.model==="aircraft"?8:12.8,pitch:40,bearing:getMap().getBearing()+35,duration:2500});
    after(2650,approach);
  }
  function toggle(){
    if(phase.value){stop();return}
    if(!current.value||!player.value||!fleet.value.length||motion.matches)return;
    stopOrbit();
    follow.value=false;
    clock=player.value;
    clock.pause();
    if(clock.time.value>=clock.end)clock.seek(clock.start);
    if(!current.value){stop();return}
    seen.clear();seen.add(current.value.key);
    const port=center(current.value);
    aim(port);
    phase.value='加载地球';
    getMap().jumpTo({center:[port[0],Math.min(port[1],55)],zoom:1.15,bearing:0,pitch:0});
    after(450,()=>settle(()=>{
      phase.value='全球';
      after(1650,()=>{
        phase.value=mobileModels[settings.value?.model]?'进入区域':'进入海域';
        getMap().flyTo({center:port,zoom:settings.value?.model==="aircraft"?8:12.3,pitch:44,bearing:18,duration:4800});
        after(4900,()=>settle(approach,12));
      });
    }));
  }
  function skipGap(){
    if(!phase.value||!clock?.playing.value)return;
    const next=clock.frames[clock.index.value+1];
    if(!next?.split)return;
    clearTimeout(timer);
    stopOrbit();
    follow.value=false;
    clock.pause();
    phase.value='跳过缺测';
    after(1300,()=>{
      clock.seek(next.time);
      after(100,switchTarget);
    });
  }
  return {toggle,stop,skipGap};
}
