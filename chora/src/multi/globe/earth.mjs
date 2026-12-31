import {frame} from './series.mjs';
export function earth(C,host,props,select,fail){
  if(!C)throw Error('Cesium 资源未加载');
  const viewer=new C.Viewer(host,{baseLayer:false,baseLayerPicker:false,animation:false,timeline:false,
    homeButton:false,fullscreenButton:false,sceneModePicker:false,navigationHelpButton:false,geocoder:false,
    infoBox:false,selectionIndicator:false,msaaSamples:1,orderIndependentTranslucency:false,requestRenderMode:true,maximumRenderTimeChange:Infinity});
  const {scene,camera,entities}=viewer;
  const xyz=(x,y,z=0)=>C.Cartesian3.fromDegrees(x,y,z);
  const color=s=>C.Color.fromCssColorString(s);
  scene.backgroundColor=color('#030a13');
  scene.sun.show=false;scene.moon.show=false;
  viewer.resolutionScale=.9;
  scene.light=new C.DirectionalLight({direction:C.Cartesian3.negate(xyz(120,22,0),new C.Cartesian3())});
  scene.light.direction=C.Cartesian3.normalize(scene.light.direction,new C.Cartesian3());
  scene.globe.baseColor=color('#092c41');
  scene.globe.showGroundAtmosphere=true;
  scene.globe.enableLighting=false;
  if(scene.skyAtmosphere)scene.skyAtmosphere.show=true;
  scene.screenSpaceCameraController.minimumZoomDistance=220000;
  scene.screenSpaceCameraController.maximumZoomDistance=40000000;
  scene.screenSpaceCameraController.enableCollisionDetection=true;
  scene.renderError.addEventListener(()=>fail('三维渲染中断'));
  const image=C.SingleTileImageryProvider.fromUrl('earth.jpg').then(provider=>{
    if(viewer.isDestroyed())return;
    const layer=viewer.imageryLayers.addImageryProvider(provider);
    layer.brightness=.86;layer.saturation=.86;scene.requestRender();
  }).catch(()=>fail('地球影像加载失败'));
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const range=()=>Math.max(12500000,Math.min(34500000,6300000*(Math.hypot(1,Math.max(host.clientWidth,host.clientHeight)*1.73/Math.min(host.clientHeight*.70,host.clientWidth*.8))-1)));
  function look(lon,lat,height,animate=true){
    const destination=xyz(lon,lat,height);
    camera.cancelFlight();
    if(animate&&!reduced)camera.flyTo({destination,duration:1.25});
    else camera.setView({destination});
  }
  const home=(animate=true)=>look(119,9,range(),animate);
  home(false);
  const grid=[];
  function line(points){
    grid.push(entities.add({polyline:{positions:C.Cartesian3.fromDegreesArray(points),width:.8,material:color('#92d8fa').withAlpha(.18)}}));
  }
  for(let x=-180;x<180;x+=15)line([x,-89,x,0,x,89]);
  for(let y=-75;y<=75;y+=15)line(Array.from({length:121},(_,i)=>[-180+i*3,y]).flat());
  const events=props.events.map(e=>{
    const big=e.mag>=4.5;
    return entities.add({id:e.id,position:xyz(e.lon,e.lat,3000),point:{pixelSize:big?11:5,
      color:color(big?'#ffaf61':'#ffdf94'),outlineColor:color('#692e1e'),outlineWidth:1.3}});
  });
  const ring=entities.add({show:false,position:xyz(0,0),ellipse:{semiMinorAxis:100000,semiMajorAxis:100000,
    height:5000,material:color('#ff9129').withAlpha(.14),outline:true,outlineColor:color('#ffbc71')},
    label:{text:'',font:'bold 16px sans-serif',showBackground:true,backgroundColor:color('#301b14').withAlpha(.87),
     pixelOffset:new C.Cartesian2(0,-34),fillColor:color('#ffd3a2')}});
  const tracks=props.routes.map(r=>{
    const air=r.kind==='air',ink=color(air?'#51eaff':'#93ffc5'),alt=air?125000:5400;
    const coords=r.points.map(p=>xyz(p.x,p.y,alt));
    const line=entities.add({polyline:{positions:coords,width:1.2,material:ink.withAlpha(.33)}});
    const tail=entities.add({polyline:{positions:coords,width:4,material:new C.PolylineGlowMaterialProperty({glowPower:.28,color:ink})}});
    const track={r,coords,line,tail,alt};
    C.Model.fromGltfAsync({url:air?'a320.glb':'container_ship.glb',id:{id:r.id},show:false,
      minimumPixelSize:37,environmentMapOptions:{enabled:false},shadows:C.ShadowMode.DISABLED,
      lightColor:new C.Cartesian3(3,3,3)}).then(model=>{
      if(viewer.isDestroyed()){model.destroy();return}
      model.environmentMapManager.enabled=false;
      track.model=scene.primitives.add(model);
      if(track.matrix)applyPose(track);
      scene.requestRender();
    }).catch(()=>{if(!viewer.isDestroyed())fail('三维模型加载失败')});
    return track;
  });
  const handler=new C.ScreenSpaceEventHandler(scene.canvas);
  handler.setInputAction(e=>{
    const id=scene.pick(e.position)?.id?.id;
    if(id)select(id);
  },C.ScreenSpaceEventType.LEFT_CLICK);
  function applyPose(track){
    track.model.show=track.visible;
    track.model.modelMatrix=track.matrix;
    track.model.minimumPixelSize=track.large?175:38;
  }
  function draw(t,layers,selected,follow){
    grid.forEach(o=>o.show=layers.grid);
    events.forEach((o,i)=>o.show=layers.quake&&props.events[i].t<=t);
    ring.show=!!selected&&layers.quake&&selected.t<=t;
    if(ring.show){
      ring.position=xyz(selected.lon,selected.lat,7200);
      ring.label.text='M '+selected.mag+'  ·  '+selected.place.split(', ').at(-1);
      const radius=(reduced?1:.58+((t-selected.t)%1800000)/1800000)*Math.min(280000,camera.positionCartographic.height*.03);
      ring.ellipse.semiMinorAxis=ring.ellipse.semiMajorAxis=radius;
    }
    for(const track of tracks){
      const {r,coords,line,tail,alt}=track;
      track.visible=layers[r.kind];line.show=tail.show=track.visible&&layers.trail;
      const p=frame(r,t),v=xyz(p.lon,p.lat,alt);
      track.matrix=C.Transforms.headingPitchRollToFixedFrame(v,new C.HeadingPitchRoll(C.Math.toRadians(p.heading+180),0,0));
      track.large=follow===r.id;
      if(track.model)applyPose(track);
      if(!track.visible)continue;
      tail.polyline.positions=[...coords.slice(Math.max(0,p.i-35),p.i+1),v];
      if(follow===r.id){
        camera.cancelFlight();
        camera.lookAt(v,new C.HeadingPitchRange(C.Math.toRadians(p.heading-38),-.64,1450000));
        camera.lookAtTransform(C.Matrix4.IDENTITY);
      }
    }
    scene.light.direction=C.Cartesian3.negate(C.Cartesian3.normalize(camera.positionWC,new C.Cartesian3()),new C.Cartesian3());
    scene.requestRender();
  }
  return {image,draw,home,focus:e=>look(e.lon,e.lat,5000000),destroy(){handler.destroy();viewer.destroy()}};
}
