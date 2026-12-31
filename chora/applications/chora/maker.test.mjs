import 'vue';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import './test-locale.mjs';
import {blank,suggest,sourceFrom,withLayer,detach} from '../../portable/new-map.mjs';
import {portablePlan,projection} from '../../portable/protocol.mjs';
import {checked,options} from './resources.mjs';
const attrs=[{name:'id',primaryKey:true},{name:'longitude'},{name:'latitude'},{name:'count'}];
const meta={className:'sites',attrs};
test('空白草稿可回读，不能带业务引用',()=>{
 const b=blank('新地图');
 assert.deepEqual(portablePlan(JSON.parse(projection(b,0).config.definition)),b);
 assert.throws(()=>portablePlan({...b,nodes:[{}]}));
 assert.throws(()=>portablePlan({...b,blankDraft:false}));
});
test('字段歧义、同列和缺失指标要求明确选择',()=>{
 assert.equal(suggest(attrs,'x'),'longitude');
 assert.equal(suggest([...attrs,{name:'lng'}],'x'),'');
 assert.throws(()=>sourceFrom(meta,'s','latitude','latitude'));
 assert.throws(()=>withLayer(blank('新图'),sourceFrom(meta,'s','longitude','latitude'),{map:'map',type:'Column'}));
});
test('添加、回读、移除数据时保留底图，原图不变',()=>{
 const b=blank('站点','amap');
 const p=portablePlan(withLayer(b,sourceFrom(meta,'s','longitude','latitude'),{map:'map',type:'Column',height:12,measure:'count'}));
 assert.equal(p.maps[0].provider,'amap');assert.equal(p.layers[0].measure,'count');assert.equal(b.layers.length,0);
 assert.equal(detach(p,'s').blankDraft,true);
 assert.throws(()=>detach({...p,nodes:[{source:'s'}]},'s'));
});
test('底图地址、署名和标识校验',()=>{
 const v={id:'base-'+'1'.repeat(32),kind:'raster',name:'测试底图',url:'https://example.org/{z}/{x}/{y}.png',attribution:'测试'};
 assert.equal(checked(v).url,v.url);
 assert.equal(options({items:[v]}).at(-1)[1],v.name);
 for(const url of ['http://example.org','https://example.org/no-tiles',v.url+'?key=sample','data:text/plain,1'])assert.throws(()=>checked({...v,url}));
 assert.throws(()=>checked({...v,attribution:'<img>'}));
});
import {tileEndpoint} from '../../src/tile-endpoint.mjs';
import {customStyle} from '../../src/basemap-provider.mjs';
import {globalStyle} from '../../src/base.mjs';
test('WMS、WMTS 与 ArcGIS 的瓦片顺序与坐标参数',async()=>{
 const item={url:'https://example.org/tiles',layer:'city:street',matrix:'WebMercatorQuad'};
 const wms=await customStyle({...item,kind:'wms'},globalStyle());
 assert.match(wms.sources.custom.tiles[0],/SRS=EPSG:3857.*BBOX=\{bbox-epsg-3857\}/);
 assert.match(tileEndpoint({...item,kind:'wmts'}).url,/TILEMATRIX=\{z\}&TILEROW=\{y\}&TILECOL=\{x\}/);
 assert.equal(tileEndpoint({...item,kind:'arcgis'}).url,item.url+'/tile/{z}/{y}/{x}');
 assert.throws(()=>tileEndpoint({...item,kind:'wmts',matrix:''}));
});
import {baseAccess} from './sharing.mjs';
test('底图角色授权仅关联指定目录 USE，撤销回读且不修改地图和数据授权',async()=>{
 const app='app-11111111-1111-1111-1111-111111111111',id='chora-bases-'+app.slice(4);
 let policy,grants=[],revision=1,linked=false;
 const api=async(path,{body}={})=>{
   if(path.endsWith('getCur'))return {data:{id:'owner',domainId:'this'}};
   if(path.endsWith('navigation'))return {data:[{id:app,ownerUserId:'owner'}]};
   if(path.endsWith('/'+id))return {projection:{id,domainId:'this',ownerId:'owner',editable:true,visibility:'private',
     componentId:'domain-package:chora-workspace:ChoraMapEditor',description:'Chora basemap catalogue',revision}};
   if(path.endsWith('getRoleInfoPage'))return {data:{data:[{roleType:0,roleName:'演示',id:1}],totalPages:1}};
   if(path.endsWith('getPostInfoPage'))return {data:{data:policy?[policy]:[],totalPages:1}};
   if(path.endsWith('getRolePosts'))return {data:linked?[{postId:7}]:[]};
   if(path.endsWith('policies/usage'))return {data:{roles:[],userCount:0}};
   if(path.endsWith('configuration/objects'))return {data:grants};
   if(path.endsWith('policies/save')){
     if(!body.id)policy={id:7,...body.values};
     else{
       assert.deepEqual(body.values,{projectionGrants:{[id]:'use'}});
       grants=[{target:{kind:'PROJECTION',id},verb:'USE'}];
     }
     return {data:policy};
   }
   if(path.endsWith('-policies')){
     assert.deepEqual(body,{id:1,policyIds:[7]});linked=path.endsWith('add-policies');return {};
   }
   throw Error(path);
 };
 const service=baseAccess(api,app);
 const state=await service.inspect(1);
 assert.equal(state.linked,false);
 revision++;
 await assert.rejects(service.update(state),/变化/);
 assert.equal(policy,undefined);
 const enabled=await service.update(await service.inspect(1));
 assert.equal(enabled.linked,true);
 assert.equal((await service.update(enabled)).linked,false);
});
