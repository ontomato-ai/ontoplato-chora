import {shipChoices} from './globe/ship-types.mjs';
import {rates} from './globe/voyage.mjs';
import {neighbor,reorder} from './layer-order.mjs';
import {categoryValue,fieldLabel,sourceLabel,itemLabel} from '../business-labels.mjs';
import {panels,controls,editorOnly,inputs,tools,defaultControls,corners,fieldsFor} from './contract.mjs';
import {defineComponent,h,inject,reactive,ref,onBeforeUnmount} from 'vue';
import {contextKey} from './state.mjs';
import {byId,members,kinds,widgetKinds,uid,plain,tiles,sourceOf} from './model.mjs';
import {scales,styleColors,customPattern} from '../style-values.mjs';
import {editAppFlow} from '../app-flow-editor.mjs';
import {initialFlow,loadSource} from '../app-flow.mjs';
import {catalog} from './data.mjs';
import {toolLabel} from './tool-icons.mjs';
import {canonical} from './contract.mjs';
import {nameOf} from './model.mjs';
export const button=(text,click,attrs={})=>h('button',{type:'button',onClick:click,...attrs},text);
const label=(title,ctrl)=>h('label',{class:'mx-field'},[h('span',title),ctrl]);
const title=text=>h('h4',text);
function dataSource(s,name,target,key,items,initial='',change){
  if(!s.adapters.studio?.pickSources)return select(name,target,key,items,initial,change);
  return label(name,s.adapters.studio.pickSources(name,target[key]??initial,items,v=>{target[key]=v;change?.(v)},s));
}
const named=items=>Object.fromEntries(items.map(s=>[s.id,s.display?sourceLabel(s):s.name||s.id]));
const options=list=>Object.fromEntries(list.map(v=>[v,v]));
const fieldContext=Symbol('column owner');
function select(name,target,key,items,initial='',change){
  const ctx=items[fieldContext];
  if(ctx){
    const {s,id}=ctx,ui=s.adapters.studio;
    const options={...items};delete options[fieldContext];
    const update=v=>{target[key]=v;change?.(v)};
    if(ui?.pickFields){
      const preview=value=>{
        const widget=s.p.nodes.find(n=>n.config===target);
        if(widget&&value&&['measure','dimension','series'].includes(key)){
          ui.fieldPreview={id:widget.id,patch:{[key]:value}};
          return ()=>{if(ui.fieldPreview?.id===widget.id)ui.fieldPreview=null};
        }
        if(!target.id||!s.p.layers.includes(target)||!['label','category','measure'].includes(key))return;
        ui.geometryPreview={id:target.id,key,value};
        return ()=>{if(ui.geometryPreview?.id===target.id)ui.geometryPreview=null};
      };
      return label(name,ui.pickFields(name,target[key]??initial,options,update,s,id,{preview,numeric:key==='measure'&&!['COUNT','DISTINCT'].includes(target.operation)}));
    }
  }
  return label(name,h('select',{'aria-label':name,value:target[key]??initial,onChange:e=>{
    const value=e.target.value;target[key]=value;change?.(value);
  }},Object.entries(items).map(([value,text])=>h('option',{value},text))));
}
function input(name,target,key,initial='',type='text',attrs={}){
  return label(name,h('input',{'aria-label':name,type,value:target[key]??initial,...attrs,
    onChange:e=>{if(e.target.checkValidity())target[key]=type==='number'?e.target.valueAsNumber:e.target.value}}));
}
const check=(name,o,k,def=true)=>label(name,h('input',{type:'checkbox',checked:o[k]??def,onChange:e=>o[k]=e.target.checked}));
const col=(s,id)=>({[fieldContext]:{s,id},'':'请选择',...Object.fromEntries(s.fields(id).map(k=>[k,fieldLabel(byId(s.p.sources,id),k)]))});
const component=render=>defineComponent({props:['spec'],setup(props){
  const s=inject(contextKey,null);if(!s)return ()=>h('p','请将控件放入 Chora 多图层地图');
  return ()=>{
    const spec=props.spec??{},list=s.p.layers.filter(l=>(!spec.map||l.map===spec.map)&&(!spec.layer||l.id===spec.layer));
    return render(s,list.find(l=>l.id===s.active.value)??list.at(-1),spec,list);
  };
}});
function move(list,i,j){
  if(j<0||j>=list.length)return;
  const [l]=list.splice(i,1);list.splice(j,0,l);
}
export const ChoraLayerManager=defineComponent({props:['spec','simple','layerLabel','manage'],setup(props){
  const s=inject(contextKey,null);if(!s)return ()=>h('p','请将管理器放入 Chora 多图层地图');
  const p=s.p,form=reactive({type:'Point',source:'',map:p.maps[0].id});
  function add(){
    const source=byId(p.sources,form.source);
    if(!source||tiles(form.type)!==(source.kind==='tile')){s.message.value='请选择与图层匹配的数据源';return}
    const l={...form,id:uid('layer'),visible:true,name:kinds[form.type]+' · '+source.name};
    p.layers.push(l);s.active.value=l.id;s.tab.value='图层';s.message.value='';
    const map=byId(p.maps,l.map);if(!map.source&&(source.x||source.geometry))map.source=source.id;
  }
  const drag=ref('');
  const locked=l=>!!s.adapters.studio?.locked?.has(l?.id);
  function rowTools(l,label){
    const {locked:locks,batch}=s.adapters.studio;
    const local=p.layers.filter(x=>x.map===l.map);
    const edge=(name,target)=>button(name,()=>props.manage.move(s,l.id,target.id),{disabled:locked(l)||target===l,'aria-label':name+label});
    return h('div',{class:'ce-row-tools'},[
      h('label',[h('input',{type:'checkbox',disabled:locked(l),checked:batch.has(l.id),'aria-label':'选择'+label,onChange:e=>e.target.checked?batch.add(l.id):batch.delete(l.id)}),'选择']),
      edge('置顶',local.at(-1)),edge('置底',local[0]),
      button(locked(l)?'解锁':'锁定',()=>{
        if(locked(l))locks.delete(l.id);
        else{locks.add(l.id);batch.delete(l.id)}
      },{'aria-pressed':locked(l)})
    ]);
  }
  function orderButton(layer,label,direction){
    const up=direction===1;
    const action=up?'上移':'下移';
    const icon=h('svg',{width:16,height:16,viewBox:'0 0 16 16',fill:'none','aria-hidden':true},
      h('path',{d:up?'M3 10l5-5 5 5':'M3 6l5 5 5-5',stroke:'currentColor','stroke-linecap':'round','stroke-linejoin':'round','stroke-width':1.6}));
    return button(icon,()=>{
      p.layers=reorder(p.layers,layer,direction);
      s.active.value=layer.id;
    },{class:'mx-order',title:action+'一层','aria-label':action+label,disabled:locked(layer)||locked(p.layers[neighbor(p.layers,layer,direction)])||neighbor(p.layers,layer,direction)<0});
  }
  function entry(l,i){
    const label=props.layerLabel?.(l)??l.name;
    const notice=s.rendered.value[l.id]?.error||s.rendered.value[l.id]?.warning||s.warnings[l.id];
    return h('li',{key:l.id,...props.manage?{
      draggable:!locked(l),onDragstart:e=>{drag.value=l.id;e.dataTransfer.setData('text/plain',l.id);e.stopPropagation()},
      onDragover:e=>{if(drag.value)e.preventDefault()},
      onDrop:e=>{if(!drag.value)return;e.preventDefault();e.stopPropagation();props.manage.move(s,drag.value,l.id);drag.value=''},
      onDragend:()=>drag.value=''
    }:{},'data-layer':l.id,'data-current':s.edit.value&&s.active.value===l.id},[
      h('div',{class:'mx-row'},[
        h('input',{type:'checkbox','aria-label':'显示'+label,disabled:locked(l),checked:l.visible!==false,onChange:e=>l.visible=e.target.checked}),
        h('i',{style:{background:l.palette||l.type==='Heatmap'||l.category?
          'linear-gradient(90deg,'+styleColors(l.palette||(l.type==='Heatmap'?'Sunset':'Prism'),6).join(',')+')':l.color||'#2169b4'}}),
        button(label,()=>{
          if(!s.edit.value){l.visible=l.visible===false;return}
          if(props.manage){s.active.value=l.id;s.adapters.studio.section='管理'}else if(s.adapters.studio)s.adapters.studio.layer(s,l.id);else{s.active.value=l.id;s.tab.value='图层'}
        },{class:'mx-layer-name',title:s.edit.value?'编辑此图层':l.visible===false?'显示图层':'隐藏图层',
          'aria-pressed':s.edit.value?s.active.value===l.id:l.visible!==false}),
        h('small',tiles(l.type)?'瓦片':s.rendered.value[l.id]?.error?'—':
          s.loading[l.source]||s.loading[l.aggregate]?'…':String(s.rendered.value[l.id]?.data?.length??0)),
        s.edit.value&&!props.spec&&p.layers.some(x=>x.map===l.map&&x!==l)?
          h('span',{class:'mx-layer-order'},[orderButton(l,label,1),orderButton(l,label,-1)]):null]),
      s.adapters.workspace&&s.views.value[l.id]?.highlight?h('small',{class:'mx-mark-count'},
        '高亮 '+s.views.value[l.id].rows.filter(row=>s.views.value[l.id].highlight.has(row)).length+' 条记录'):null,
      notice?h('small',{role:'alert'},notice):null,
      props.manage?rowTools(l,label):null,
      s.edit.value&&!props.simple&&s.active.value===l.id&&!locked(l)?h('div',{class:'mx-row'},[
        button('复制',()=>{
          const copy={...plain(l),id:uid('layer'),name:l.name+' 副本'};
          p.layers.splice(i+1,0,copy);s.active.value=copy.id;
          const binding=p.filterBindings.find(b=>b.from===l.id);
          if(binding)p.filterBindings.push({...plain(binding),from:copy.id});
        }),button('移除',()=>s.remove(l.id))]):null]);
  }
  return ()=>{
    const layers=p.layers.filter(l=>(!props.manage||l.map===props.manage.map)&&(!props.spec?.map||l.map===props.spec.map)&&(!props.spec?.layer||l.id===props.spec.layer));
    return h('aside',{class:'mx-side'},[
    title((props.spec?.name||'地图图层')+' · '+layers.length),
    s.edit.value&&!props.spec&&!(s.adapters.studio&&props.simple)?h(s.adapters.externalRefresh?'details':'div',{class:'mx-add',open:s.adapters.studio?.addLayer||undefined,onToggle:e=>{if(s.adapters.studio)s.adapters.studio.addLayer=e.target.open}},[
      s.adapters.externalRefresh?h('summary','添加图层与管理地图'):null,
      select('选择地图',form,'map',named(p.maps)),
      button(s.adapters.studio?'添加地图视图':'新建地图',()=>{
        const id=uid('map');p.maps.push({id,background:'positron',name:'地图 '+(p.maps.length+1)});form.map=id;
      }),button(s.adapters.studio?'移除空视图':'移除空地图',()=>{
        p.maps=p.maps.filter(m=>m.id!==form.map);
        if(p.controls)p.controls=p.controls.filter(c=>c.map!==form.map);
        for(const a of p.panels??[])if(a.map===form.map)a.map=p.maps[0].id;
        for(const c of p.controls??[])if(c.owners)c.owners=c.owners.filter(k=>k!==form.map);
        p.filterBindings=p.filterBindings.filter(b=>b.from!==form.map);
        for(const [id,f] of s.filters)if(f.owner===form.map)s.clear(id);
        form.map=p.maps[0].id;
      },{disabled:p.maps.length===1||p.layers.some(l=>l.map===form.map)}),
      select('图层类型',form,'type',kinds),
      dataSource(s,'图层来源',form,'source',{'':'选择数据源',...named(p.sources)}),button('添加图层',add,{class:'mx-primary'})]):null,
    ...[...new Set(layers.map(l=>l.group).filter(Boolean))].map(group=>{
      const groupItems=layers.filter(l=>l.group===group);
      return button(group+' · '+groupItems.filter(l=>l.visible!==false).length+'/'+groupItems.length,()=>{
        const value=!groupItems.every(l=>l.visible!==false);groupItems.filter(l=>!locked(l)).forEach(l=>l.visible=value);
      });
    }),
    s.edit.value&&!props.spec&&!s.adapters.studio&&layers.some((l,i)=>layers.findIndex(x=>x.map===l.map)!==i)?
      h('small',{class:'mx-order-help'},'同一地图中，排在上面的图层显示在前面。'):null,
    h('ul',layers.map(l=>entry(l,p.layers.indexOf(l))).reverse()),!layers.length?h('p','在编辑器中绑定数据并添加图层'):null
  ])};
}});
function voyageControls(s,l,columns){
  const src=sourceOf(s.p,l);
  if(!src?.key||!src.x||!src.y)return [h('small','请先绑定主键与经纬度字段')];
  const fields=Object.fromEntries(Object.entries(columns));
  const v=l.voyage;
  const enable=label('移动对象图层',h('input',{type:'checkbox',checked:!!v,'aria-label':'移动对象图层',onChange:e=>{
    if(!e.target.checked){delete l.voyage;return}
    const field=fields.samples?'samples':'';
    l.voyage={model:'auto',typeField:fields.shiptype?'shiptype':fields.shipType?'shipType':'',
      samples:field,trail:!!field,timeline:!!field,rate:20};
  }}));
  if(!v)return [enable];
  return [enable,select('三维模型',v,'model',shipChoices),
    v.model==='auto'?select('船型码字段',v,'typeField',fields):null,
    v.model!=='off'?input('模型倍率',v,'scale',1,'number',{min:0.1,max:8,step:0.1,required:true}):null,
    select('轨迹采样字段',v,'samples',fields,'',field=>{
      delete v.cursor;
      if(!field){v.trail=false;v.timeline=false}
    }),
    v.samples?[check('动态轨迹',v,'trail',false),v.trail?input('轨迹线宽',v,'width',3,'number',{min:1,max:12,required:true}):null,
      check('显示时间轴',v,'timeline',false),v.timeline?check('三维查看时自动运镜',v,'director',false):null,v.timeline?select('初始倍速',v,'rate',Object.fromEntries(rates.map(n=>[n,n+'×'])),20,value=>v.rate=Number(value)):null]:null,
    h('small','采样格式为 [时间毫秒, 经度, 纬度, 航向, 速度, 可选高度米] 的有序数组。模型仅作示意。')];
}
export const ChoraLayerStyleEditor=component((s,l,spec)=>{
  if(!l)return h('p','请选择图层');
  const ui=s.adapters?.studio;
  const live=key=>{
    const slot=key==='resolution'||key==='radius'&&l.type==='Cluster'?'geometryPreview':'preview';
    return ui?{
    onInput:({target})=>{
      ui[slot]=target.value!==''&&target.validity.valid?
        {id:l.id,key,value:target.type==='number'?target.valueAsNumber:target.value}:null;
    },
    onBlur:()=>{if(ui[slot]?.id===l.id&&ui[slot].key===key)ui[slot]=null}
    }:{};
  };
  const columns=col(s,l.source);
  const numeric=(text,key,value,min=0,max=1000,step=1)=>input(text,l,key,value,'number',{
    min,max,step,required:true,...(['minZoom','maxZoom'].includes(key)?{}:live(key))
  });
  const slider=(text,key,value,min,max,step)=>{
    const cur=l[key]??value;
    const set=e=>{const n=Number(e.target.value);if(Number.isFinite(n))l[key]=n};
    return label(text,h('div',{class:'mx-slider'},[
      h('input',{type:'range','aria-label':text,min,max,step,value:cur,onInput:set}),
      h('input',{type:'number','aria-label':text+'数值',min,max,step,value:cur,required:true,onInput:set,...live(key)})
    ]));
  };
  const swatches=['#1677ff','#00b96b','#faad14','#f5222d','#722ed1','#13c2c2','#eb2f96','#1f2937'];
  const color=(text,key,value)=>{
    const cur=l[key]??value;
    const apply=hex=>{l[key]=hex;if(key==='color'){delete l.palette;delete l.category}};
    return label(text,h('div',{class:'mx-color-pick'},[
      h('input',{type:'color','aria-label':text,value:cur,onInput:e=>apply(e.target.value)}),
      h('span',{class:'mx-swatches'},swatches.map(hex=>h('button',{
        type:'button',class:['mx-swatch',{'is-picked':String(cur).toLowerCase()===hex}],
        style:{background:hex},'aria-label':text+' '+hex,title:hex,onClick:()=>apply(hex)
      })))
    ]));
  };
  const type=l.type;
  const custom=customPattern.test(l.palette);
  const palette=()=>[
    select('色板',l,'palette',{'':type==='Heatmap'?'默认热力色板':'固定颜色',...options(Object.keys(scales)),[custom?l.palette:'#2864bc,#f9f7ed,#d85135']:'自定义三色'},'',v=>{if(!v&&type!=='Heatmap')delete l.category}),
    custom?l.palette.split(',').map((value,i)=>label('色标 '+(i+1),h('input',{type:'color',value,onChange:e=>{
      const colors=l.palette.split(',');colors[i]=e.target.value;l.palette=colors.join(',');
    }}))):null
  ];
  const data=[
    select('替换图层类型',l,'type',Object.fromEntries(Object.entries(kinds).filter(([key])=>tiles(key)===tiles(type))),'',next=>{
      if(next!=='Point')delete l.voyage;
      delete l.resolution;
      if(type==='Heatmap'&&next!=='Heatmap'){delete l.click;delete l.hover}
      if(l.measure&&['Cluster','Quadbin','H3'].includes(next))l.operation??='sum';
      if(next!=='Choropleth')delete l.aggregate;
      if(['Cluster','Heatmap','Quadbin','H3'].includes(next)){
        for(const n of s.p.nodes)if(n.config.targetLayer===l.id)delete n.config.targetLayer;
      }
      s.reset();
    }),
    input('图层名称',l,'name'),input('分组',l,'group'),select('所属地图',l,'map',Object.fromEntries(s.p.maps.map((m,i)=>[m.id,m.name||'地图 '+(i+1)]))),
    dataSource(s,'数据源',l,'source',named(s.p.sources.filter(a=>(a.kind==='tile')===tiles(type))),'',()=>{for(const key of ['voyage','infoFields','infoTitle','x','y','key','geometry','summary','distanceBand','where','equals','category','label','measure'])delete l[key];s.reset()}),
    check('参与全局筛选',l,'global'),
    !tiles(type)?[h('details',[h('summary','单独设置位置与编号'),select('对象编号',l,'key',columns),
      select('本层经度',l,'x',columns),select('本层纬度',l,'y',columns),select('位置或边界',l,'geometry',columns)]),
      h('details',[h('summary','关联统计与信息卡'),
        dataSource(s,'明细来源',{},'source',{'':'不关联',...named(s.p.sources.filter(a=>a.id!==l.source&&a.kind!=='tile'))},l.summary?.source,
          source=>{if(source)l.summary={source,left:sourceOf(s.p,l).key};else delete l.summary}),
        l.summary?[select('主表关联列',l.summary,'left',columns),
          ...['right','unique','time','note'].map((key,i)=>select(['明细关联列','去重编号','最新时间','明细说明'][i],l.summary,key,col(s,l.summary.source)))]:null]),
      select('分类字段',l,'category',columns),select('数值依据',l,'measure',{...(l.aggregate?col(s,l.aggregate):columns),'$count':'关联记录数'}),
      l.distanceBand?h('span',l.distanceBand.meters+' 米'+(l.distanceBand.inside?'以内':'以外')):select('只显示符合条件的数据',l,'where',columns),l.where?input('等于',l,'equals'):null,
      ...(['Arc'].includes(type)?[select('终点经度',l,'targetX',columns),select('终点纬度',l,'targetY',columns)]:[]),
      type==='Choropleth'?dataSource(s,'汇总对象',l,'aggregate',{'':'直接使用面属性',...named(s.p.sources.filter(a=>a.x&&a.y))}):null,
      ['Cluster','H3','Quadbin'].includes(type)?select('聚合方式',l,'operation',{count:'计数',sum:'求和',avg:'平均'},'count'):null]:null,
  ];
  const style=[slider('不透明度比例','opacity',0.85,0,1,0.05),numeric('最小缩放','minZoom',0,0,22),numeric('最大缩放','maxZoom',22,0,22),
    type!=='RasterTile'?[type!=='VectorTile'?palette():null,type!=='Heatmap'?color('颜色','color','#2169b4'):null]:null,
    ['Point','Cluster','Polygon','Line','Arc','Choropleth','H3','Quadbin'].includes(type)&&
      !(['Point','Cluster'].includes(type)&&l.icon)?[
        type==='Line'?null:color(type==='Arc'?'终点颜色':'描边颜色','stroke',type==='Arc'?'#f6a735':'#ffffff'),
        slider('线宽','width',type==='Arc'?3:['Point','Cluster'].includes(type)?1.5:1,0,30,0.5)]:null,
    ['Polygon','Choropleth'].includes(type)?check('填充',l,'fill'):null,
    type==='VectorTile'?slider('瓦片点径','size',5,1,100,1):null,
    ['Point','Cluster'].includes(type)?[slider('尺寸','size',7,1,40,1),check('按数值调整大小',l,'sized',false),select('图标',l,'icon',{'':'圆点',pin:'定位',diamond:'菱形'})]:null,
    ['Column','Cluster','Heatmap'].includes(type)?numeric(type==='Column'?'半径（米）':'半径（像素）','radius',type==='Column'?35:type==='Cluster'?50:40,1,500):null,
    type==='Arc'?numeric('动画速度','speed',1,0,5,0.25):null,
    ['Column','Arc','H3','Quadbin'].includes(type)?numeric('高度倍率','height',type==='Arc'?0.55:type==='Column'?12:0,0,1000,0.05):null,
    type==='H3'?numeric('分辨率','resolution',9,0,15):null,
    type==='Quadbin'?numeric('分辨率','resolution',14,8,18,2):null,
  ];
  const labels=!tiles(type)?[type==='Cluster'?h('small','聚合点显示数量，单个点可选择标签字段。'):null,select('标签字段',l,'label',{...columns,'':'不显示字段'}),numeric('标签最小缩放','labelZoom',0,0,22),numeric('字号','fontSize',12,8,40),color('文字颜色','labelColor','#142f47')]:[];
  const voyage=type==='Point'?voyageControls(s,l,columns):[];
  const parts={数据:data,样式:style,标签:labels,船舶与回放:voyage};
  return h('div',{key:l.id},parts[spec.section]??[...data,...voyage,title('外观'),...style,...(labels.length?[title('标签'),...labels]:[])]);
});
export const ChoraInteractionEditor=component((s,l)=>{
  if(!l)return h('p','请选择图层');
  if(tiles(l.type))return h('div',[title(l.name),check('允许点击',l,'click'),check('显示卡片',l,'popup'),
    h('p',l.type==='RasterTile'?'普通影像仅查询位置，圈选可限定显示范围。':'仅查看瓦片实际返回的属性，未提供来源对象清单时不联动明细。')]);
  if(l.type==='Heatmap')return h('p','密度图响应筛选，单个对象请使用点图层查看。');
  const fields=s.fields(l.source);
  let attrs=l.infoFields?JSON.parse(l.infoFields).map(f=>typeof f==='string'?{field:f}:f):fields.map(field=>({field}));
  const save=()=>l.infoFields=JSON.stringify(attrs);
  return h('div',[
    title(l.name),check('允许点击',l,'click'),check('对象高亮',l,'highlight'),check('显示卡片',l,'popup'),
    select('悬停',l,'infoHover',{on:'开启',off:'关闭'},'on'),
    select('点击行为',l,'action',{pick:'高亮并联动',view:'只查看',filter:'筛选并联动'},'pick'),
    select('展示位置',l,'infoMode',{popup:'地图弹窗',panel:'右侧面板'},'popup'),
    select('主题',l,'infoTheme',{light:'浅色',dark:'深色'},'light'),
    select('标题列',l,'infoTitle',col(s,l.source)),title('属性与顺序'),
    ...attrs.map((attr,i)=>h('div',{class:'mx-attr',key:attr.field},[
      h('div',{class:'mx-attr-head'},[
        h('b',{title:fieldLabel(sourceOf(s.p,l),attr.field)},fieldLabel(sourceOf(s.p,l),attr.field)),
        h('span',{class:'mx-attr-ops'},[
          button('↑',()=>{move(attrs,i,i-1);save()},{disabled:i===0,'aria-label':'上移',title:'上移'}),
          button('↓',()=>{move(attrs,i,i+1);save()},{disabled:i===attrs.length-1,'aria-label':'下移',title:'下移'}),
          button('×',()=>{attrs.splice(i,1);save()},{disabled:attrs.length<2,'aria-label':'移除',title:'移除',class:'mx-attr-remove'})
        ])
      ]),
      h('div',{class:'mx-attr-inputs'},[
        h('input',{placeholder:'显示名称',value:attr.label??'',onChange:e=>{attr.label=e.target.value||undefined;save()}}),
        h('select',{value:attr.format??'text',onChange:e=>{attr.format=e.target.value;save()}},
          ['text','number','percent'].map((v,j)=>h('option',{value:v},['文本','数值','百分比'][j])))
      ])
    ])),
    select('添加属性',{},'field',{[fieldContext]:{s,id:l.source},'':'请选择',...Object.fromEntries(fields.filter(k=>!attrs.some(a=>a.field===k)).map(k=>[k,fieldLabel(sourceOf(s.p,l),k)]))},'',field=>{if(field){attrs.push({field});save()}})
  ]);
});
export const ChoraFilterControl=component((s,l,spec)=>{
  const entries=[...s.filters].filter(([,f])=>!spec.owners||spec.owners.includes(f.owner));
  return h('div',{class:'mx-row mx-filters'},[
    ...entries.map(([id,f])=>button(f.label+' ×',()=>s.clear(id),{key:id})),
    button(toolLabel('reset','重置筛选'),()=>spec.owners?entries.forEach(([id])=>s.clear(id)):s.reset(),
      {class:'mx-action',title:'重置筛选','aria-label':'重置筛选'})]);
});
export const ChoraMapLegend=component((s,_,spec,list)=>{
  function symbols(l){
    const data=s.rendered.value[l.id]?.data??[];
    const colors=styleColors(l.palette||(l.type==='Heatmap'?'Sunset':'Prism'),6);
    const swatch=background=>h('i',{style:{background}});
    if(l.category&&data.length){
      const keys=[...new Set(data.map(d=>d.row[l.category]))];
      const source=sourceOf(s.p,l);
      return [itemLabel(source,l)+' ',...keys.map(v=>h('span',[swatch(s.rendered.value[l.id].categoryColor(v)),String(categoryValue(source.display?.labels?.[l.category],v)??'未分类')+' ']))];
    }
    if(l.palette&&data.length){
      const values=data.map(d=>d.value);
      const min=values.reduce((a,b)=>Math.min(a,b)),max=values.reduce((a,b)=>Math.max(a,b));
      return [itemLabel(sourceOf(s.p,l),l)+' '+min+' ',swatch('linear-gradient(to right,'+colors.join(',')+')'),String(max)];
    }
    return [swatch(l.color||'#2169b4'),itemLabel(sourceOf(s.p,l),l)];
  }
  return h('div',{class:'mx-legend'},list.filter(l=>{
    const z=s.zoom[l.map]??10;
    return l.visible!==false&&z>=(l.minZoom??0)&&z<=(l.maxZoom??24);
  }).map(l=>h('span',{key:l.id},symbols(l))));
});
export const ChoraMapControls=component((s,_,spec)=>s.p.maps.filter(m=>!spec.map||m.id===spec.map).map(m=>{
  const r=s.runtime.get(m.id);
  const drawing=r?.drawingState.value;
  const action=(key,title=tools[key])=>button(toolLabel(key,title),()=>r.run(key),{
    class:'mx-action',title,'aria-label':title,'data-tool':key,
    disabled:!r||key==='undo'&&!drawing.count||key==='finish'&&drawing.count<3||
      key==='clear'&&!drawing.mode&&!s.filters.has(m.id+':draw'),
    'aria-pressed':key==='view'?r?.viewport.value:['polygon','box'].includes(key)?key===drawing?.mode:undefined});
  const order=spec.tools??Object.keys(tools);
  const last=order.findLast(key=>['box','polygon','clear'].includes(key));
  const actions=order.map(key=>{
    if(key==='base')return select('底图',m,'background',{positron:'浅色',dark:'深色',voyager:'街道'},'positron');
    if(key==='zoom')return [action('in','放大'),action('out','缩小')];
    if(key==='polygon'&&drawing?.mode==='polygon')return [action(key),action('undo','撤销顶点'),action('finish','完成'),
      h('small',{role:'status'},drawing.count+' 个顶点 '+(drawing.extra??''))];
    return action(key);
  });
  if(order.length)actions.splice(last?order.lastIndexOf(last)+1:0,0,r?.analysisTools?.());
  if(last&&order.some(key=>key==='box'||key==='polygon')&&s.adapters.quickLink)
    actions.splice(order.lastIndexOf(last)+1,0,s.adapters.quickLink(s,m.id));
  return h('div',{class:['mx-row mx-geo-tools',{'ce-compare-tools':s.adapters.workspace&&s.p.maps.length>1}]},actions);
}));
export const ChoraLinkEditor=component(s=>{
  const p=s.p,all=members(p),sources=named(p.sources);
  return h('div',[
    title('数据源关联'),p.spatialProject||s.adapters.lockSources?p.relations.map(r=>h('p',sources[r.from]+' ↔ '+sources[r.to])):[...p.relations.map((r,i)=>h('div',{class:'mx-add'},[
      dataSource(s,'起点',r,'from',sources),select('关系',r,'kind',{key:'字段相等',intersects:'空间相交'}),
      r.kind==='key'?select('起点字段',r,'left',col(s,r.from)):null,
      dataSource(s,'终点',r,'to',sources),r.kind==='key'?select('终点字段',r,'right',col(s,r.to)):null,
      select('方向',r,'direction',{forward:'单向 →',both:'双向 ↔'},'forward'),
      button('删除关联',()=>p.relations.splice(i,1))])),
    button('新增关联',()=>p.relations.push({from:p.sources[0].id,to:p.sources[1].id,kind:'key',direction:'both'}),{disabled:p.sources.length<2})],
    title('筛选作用范围'),...p.filterBindings.map((b,i)=>h('div',{class:'mx-add'},[
      select('触发来源',b,'from',named([...p.maps,...all])),
      select('响应方式',b,'scope',{global:'全局联动',source:'同数据源',self:'仅当前图层',view:'只查看',highlight:'仅高亮',targets:'指定目标'}),
      b.scope==='targets'?all.map(a=>label(a.name,h('input',{type:'checkbox',checked:b.targets?.includes(a.id)??false,
        onChange:e=>{b.targets=e.target.checked?[...(b.targets??[]),a.id]:b.targets.filter(k=>k!==a.id)}}))):null,
      button('删除规则',()=>p.filterBindings.splice(i,1))])),
    button('添加规则',()=>p.filterBindings.push({from:[...all,...p.maps].find(a=>!p.filterBindings.some(b=>b.from===a.id)).id,scope:'global'}),
      {disabled:[...all,...p.maps].every(a=>p.filterBindings.some(b=>b.from===a.id))})
  ]);
});
export const Sources=defineComponent({setup(){
  const s=inject(contextKey),p=s.p,form=reactive({kind:'ontology',type:''}),list=ref([]),busy=ref(false);
  if(s.adapters.lockSources)return ()=>h('div',[title('当前使用的数据'),s.adapters.studio?.make?null:h('p','若要更换来源，请重新生成地图。'),
    ...p.sources.map(a=>h('details',{key:a.id,open:s.adapters.studio?.sourceId===a.id||undefined},[h('summary',sourceLabel(a)+' · '+(s.rows[a.id]?.length??0)),
      h('p',Object.keys(a.display.labels).map(key=>fieldLabel(a,key)).join('、')),
      h('details',[h('summary','查看技术字段'),...Object.keys(a.display.labels).map(key=>h('p',fieldLabel(a,key)+' → '+key))])]))]);
  if(p.spatialProject)return ()=>h('div',[title('本体来源'),h('p','按当前账号权限读取，字段来源由原查询固定。'),
    ...p.sources.map(source=>h('details',[h('summary',source.name),h('small',source.type),
      ...Object.entries(source.fields).map(([key,field])=>h('p',source.display.labels[key]+' → '+field))]))]);
  let closed=false,dialog;
  onBeforeUnmount(()=>{closed=true;dialog?.close()});
  async function editFlow(source){
    busy.value=true;
    try{
      const layer=p.layers.find(l=>l.source===source.id&&l.type==='Point');
      const mapping={longitude:source.x,latitude:source.y,label:layer?.label==='$row'?'':layer?.label,
        category:layer?.category,time:source.time};
      const flow=source.workflow?plain(source.workflow):initialFlow(source.type,mapping);
      const types=(await catalog('ontology')).map(([key])=>key),cache=new Map();
      for(const node of flow.nodes){
        if(node.kind==='source'&&!cache.has(node.type))cache.set(node.type,await loadSource(node.type));
      }
      if(closed)return;
      dialog=editAppFlow(flow,types,cache,async next=>{
        s.reset();
        const m=next.mapping;
        Object.assign(source,{kind:'workflow',workflow:next,x:m.longitude,y:m.latitude,time:m.time,key:'$row'});
        delete source.validPoints;
        if(layer)Object.assign(layer,{label:m.label||'$row',infoTitle:m.label||'$row',category:m.category});
        for(const n of p.nodes.filter(n=>n.source===source.id)){
          if(n.id==='categories'&&m.category)n.config.dimension=m.category;
          if(n.id==='times'&&m.time)n.config.dimension=m.time;
        }
        await s.load(source);
        s.message.value=s.errors[source.id]||'工作流已更新，请检查图层和图表绑定并保存地图';
      });
    }catch(e){s.message.value='工作流读取失败 · '+e.message}finally{busy.value=false}
  }
  async function discover(){
    busy.value=true;list.value=[];
    try{list.value=await catalog(form.kind);s.message.value=list.value.length?'':'当前无可用数据源'}
    catch(e){s.message.value=e.message}finally{busy.value=false}
  }
  async function add(){
    if(!form.type)return;
    const source={...form,name:list.value.find(([k])=>k===form.type)?.[1]??form.type};
    source.id=uid('src');p.sources.push(source);await s.load(source);
    s.message.value=s.errors[source.id]||'已读取，请绑定主键与空间字段';
  }
  return ()=>h('div',[
    title('绑定数据源'),s.snapshot?h('p',p.sources.every(a=>a.kind==='snapshot')?'仅使用原会话查询快照。':'当前为查询快照，保存后按登录身份读取绑定数据。'):[
      select('来源类型',form,'kind',{ontology:'本体对象',metric:'已发布指标',tile:'授权瓦片'},'',()=>{form.type='';list.value=[]}),
      form.kind==='tile'?input('服务名称',form,'type'):[
        button(busy.value?'正在读取…':'列出可读来源',discover,{disabled:busy.value}),select('数据来源',form,'type',{'':'请选择',...Object.fromEntries(list.value)})],
      button('绑定数据源',add,{class:'mx-primary'})],
    ...p.sources.map(a=>s.snapshot&&a.kind==='snapshot'?h('p',sourceLabel(a)+' · '+(s.rows[a.id]?.length??0)):h('details',{key:a.id},[
      h('summary',sourceLabel(a)+' · '+(s.rows[a.id]?.length??0)),
      !s.snapshot&&(a.kind==='workflow'||a.validPoints)?button('编辑工作流',()=>editFlow(a),{disabled:busy.value}):null,
      input('显示名称',a,'name'),...['key','x','y','geometry','time'].map((k,i)=>
        select(['主键','经度','纬度','几何','时间'][i],a,k,col(s,a.id),'',()=>{s.reset();s.rows[a.id]=[...(s.rows[a.id]??[])]})),
      s.adapters.fixedBindings?.includes(a.id)?h('small','已绑定业务操作，保留此来源'):button('移除来源',()=>{
        if(members(p).some(l=>l.source===a.id||l.aggregate===a.id||l.summary?.source===a.id||l.config?.related?.source===a.id)||p.relations.some(r=>[r.from,r.to].includes(a.id))){s.message.value='请先解除图层、图表及关系引用';return}
        for(const m of p.maps)if(m.source===a.id)delete m.source;
        p.sources.splice(p.sources.indexOf(a),1);delete s.rows[a.id];
      })]))
  ]);
}});
const positions={top:'顶部',bottom:'底部',left:'左侧',right:'右侧'};
function place(p,item){
  return [select('所在面板',item,'panel',{'':'直接停靠',...named(p.panels??[])},'',v=>{if(!v)delete item.panel}),
    !item.panel?select('停靠位置',item,'side',positions,'bottom'):null];
}
function choices(labelText,item,key,options,initial=[]){
  return [title(labelText),...Object.entries(options).map(([id,name])=>label(name,h('input',{type:'checkbox',
    checked:(item[key]??initial).includes(id),onChange:e=>{
      const values=new Set(item[key]??initial);
      if(e.target.checked)values.add(id);else values.delete(id);
      item[key]=[...values];
    }})))];
}
export const LayoutEditor=defineComponent({setup(){
  const s=inject(contextKey),p=s.p,form=reactive({kind:'ChoraMapControls',map:p.maps[0].id});
  const available=s.adapters.studio?Object.fromEntries(Object.entries(controls).filter(([name])=>!editorOnly(name))):controls;
  const add=()=>{
    const component=form.kind;
    if(Object.hasOwn(panels,component)){
      const a={id:uid('panel'),component,side:'bottom',columns:1};
      if(component==='ChoraFloatingPanel')Object.assign(a,{map:form.map,corner:'bottom-right'});
      (p.panels??=[]).push(a);
    }else{
      const c={id:uid('control'),component,side:'top'};
      if(!['ChoraFilterControl','ChoraLinkEditor'].includes(component))c.map=form.map;
      (p.controls??=defaultControls(p)).push(c);
    }
  };
  function edit(a,i,isPanel){
    const list=isPanel?p.panels:p.controls,kind=a.component;
    const remove=()=>{
      list.splice(i,1);
      if(isPanel)for(const item of [...p.controls??[],...p.nodes])if(item.panel===a.id)delete item.panel;
    };
    const map=select('目标地图',a,'map',{...kind==='ChoraMapControls'||isPanel?{}:{'':'所有地图'},...named(p.maps)},'',v=>{
      delete a.layer;if(!v)delete a.map;
    });
    const panelFields=[kind==='ChoraFloatingPanel'?[map,select('角落',a,'corner',Object.fromEntries(corners.map((v,i)=>[v,['左上','右上','左下','右下'][i]])))]:
      select('停靠位置',a,'side',positions,'bottom'),
      kind==='ChoraControlBar'?null:input('列数',a,'columns',1,'number',{min:1,max:4,required:true})];
    const controlFields=[...place(p,a),
      !['ChoraLinkEditor','ChoraFilterControl'].includes(kind)?map:null,
      ['ChoraLayerStyleEditor','ChoraInteractionEditor','ChoraMapLegend','ChoraLayerManager'].includes(kind)?
        select('绑定图层',a,'layer',{'':'自动',...named(p.layers.filter(l=>!a.map||l.map===a.map))},'',v=>{if(!v)delete a.layer}):null,
      kind==='ChoraMapControls'?choices('工具',a,'tools',tools,Object.keys(tools)):null,
      kind==='ChoraFilterControl'?[choices('显示来源',a,'owners',named([...p.maps,...members(p)]),[...p.maps,...members(p)].map(n=>n.id)),
        button('跟随所有来源',()=>delete a.owners)]:null];
    return h('details',{key:a.id},[h('summary',[a.name||controls[kind]||panels[kind],h('small',' · '+(byId(p.maps,a.map)?.name||a.map||a.side||''))]),
      select(isPanel?'替换面板':'替换控件',a,'component',isPanel?panels:available,'',next=>{
        for(const key of ['corner','map','layer','tools','owners'])delete a[key];
        if(next==='ChoraFloatingPanel')Object.assign(a,{map:p.maps[0].id,corner:'bottom-right'});
        if(!isPanel&&!['ChoraFilterControl','ChoraLinkEditor'].includes(next))a.map=p.maps[0].id;
      }),
      input('标题',a,'name'),isPanel?panelFields:controlFields,
      button('上移',()=>move(list,i,i-1)),button('下移',()=>move(list,i,i+1)),button('移除',remove)]);
  }
  return ()=>h('div',[title('控件与面板'),
    !p.controls?button('自定义默认控件',()=>p.controls=defaultControls(p)):button('恢复默认控件',()=>delete p.controls),
    select('添加类型',form,'kind',{...available,...panels}),['ChoraMapControls','ChoraMapLegend','ChoraFloatingPanel','ChoraLayerManager'].includes(form.kind)?select('所属地图',form,'map',named(p.maps)):null,
    button('添加到布局',add,{class:'mx-primary'}),
    title('布局面板'),...p.panels?.map((a,i)=>edit(a,i,true))??[],
    title('地图控件'),...p.controls?.map((a,i)=>s.adapters.studio&&editorOnly(a.component)?null:edit(a,i,false))??[]]);
}});

function tableEditor(cfg,available,columns){
  const captionFor=field=>columns[field]||field;
  const items=(cfg.displayColumns?JSON.parse(cfg.displayColumns):available).map(v=>typeof v==='string'?{field:v}:v);
  function update(){
    cfg.displayColumns=JSON.stringify(items.map(item=>Object.keys(item).length===1?item.field:item));
  }
  function edit(item){
    const {field,type}=item;
    const value=(caption,key)=>label(caption,h('input',{value:item[key]??'','aria-label':captionFor(field)+' '+caption,onChange:e=>{
      const text=e.target.value.trim();
      if(text)item[key]=text;else delete item[key];
      update();
    }}));
    const format=item.objectTypeField!==undefined?'dynamic':type??'auto';
    const formats={auto:'跟随字段',text:'文本',datetime:'日期时间',object:'对象编号',dynamic:'按列取对象类型'};
    return h('details',{key:field},[h('summary',captionFor(field)),value('列标题','title'),value('空值显示','empty'),
      select(captionFor(field)+' 格式',{format},'format',formats,'auto',next=>{
        for(const key of ['objectType','objectTypeField','timeZone','type'])delete item[key];
        if(next!=='auto')item.type=next==='dynamic'?'object':next;
        if(next==='datetime')item.timeZone='Asia/Shanghai';
        if(next==='dynamic')item.objectTypeField='';
        update();
      }),
      type==='datetime'?value('时区','timeZone'):null,
      format==='object'?value('对象类型','objectType'):null,
      format==='dynamic'?select(captionFor(field)+' 类型字段',item,'objectTypeField',columns,'',update):null,
      button('前移列',()=>{move(items,items.indexOf(item),items.indexOf(item)-1);update()}),
      button('后移列',()=>{move(items,items.indexOf(item),items.indexOf(item)+1);update()})]);
  }
  return [...new Set([...available,...items.map(c=>c.field)])].map(field=>{
    const index=items.findIndex(item=>item.field===field);
    return [label(captionFor(field),h('input',{type:'checkbox',checked:index>=0,disabled:items.length===1&&index>=0,
      onChange:e=>{if(e.target.checked)items.push({field});else items.splice(index,1);update()}})),index>=0?edit(items[index]):null];
  });
}

export const Widgets=defineComponent({props:['target','common'],setup(props){
  const s=inject(contextKey),p=s.p,form=reactive({component:'ChoraCategory',source:''});
  function add(){
    if(!form.source)return;
    const config=form.component==='ChoraFormula'?{operation:'COUNT'}:{};
    p.nodes.push({...form,name:widgetKinds[form.component],id:uid('chart'),config});
  }
  function edit(n,i){
    const kind=canonical(nameOf(n.component)),columns=col(s,n.source);
    const keys=
      kind==='ChoraScatterPlot'?['x','y']:kind==='ChoraPlayback'?['period']:kind==='ChoraTable'?['rowKey']:Object.hasOwn(inputs,kind)?['dimension']:
      kind==='ChoraInfoCard'?['device','infoTitle']:kind.includes('Comparative')?['dimension','measure','series']:
      ['ChoraFormula','ChoraHistogram','ChoraRange'].includes(kind)?['measure']:['dimension','measure'];
    const focused=props.target===n.id;
    return h(focused?'div':'details',{key:n.id,...!focused&&s.adapters.studio?.selected===n.id?{open:true}:{}},[
      focused?null:[h('summary',n.name),input('标题',n,'name')],
      props.common?null:select('替换组件',n,'component',widgetKinds,'',next=>{
        const dimension=n.config.dimension;
        n.config=next==='ChoraFormula'?{operation:'COUNT'}:{};
        if(dimension&&fieldsFor(next).includes('dimension'))n.config.dimension=dimension;
        if(n.name===widgetKinds[kind])n.name=widgetKinds[next];
        p.links=p.links.filter(link=>![link.from,link.to].some(port=>port.split('.')[0]===n.id));
        s.clear(n.id);
        if(s.filters.get('pick')?.owner===n.id)s.clear('pick');
      }),
      props.common?null:dataSource(s,'数据源',n,'source',named(p.sources.filter(a=>a.kind!=='tile')),'',()=>{s.clear(n.id);n.config={}}),...keys.map(key=>select(({rowKey:'行标识',dimension:'按哪一项分组或筛选',measure:'统计哪一项',series:'对比组',x:'横轴',y:'纵轴',device:'对象编号',period:'时间列',infoTitle:'标题字段'})[key]??key,n.config,key,columns)),
      ['ChoraFormula','ChoraCategory','ChoraBar','ChoraPie','ChoraTimeSeries'].includes(kind)?
        select('计算',n.config,'operation',{COUNT:'记录数',SUM:'合计',AVG:'平均值',MIN:'最小值',MAX:'最大值',DISTINCT:'不重复的数量'},n.config.measure?'SUM':'COUNT'):null,
      kind==='ChoraTimeSeries'?input('数值单位',n.config,'unit'):null,
      kind==='ChoraPlayback'?select('轨迹编号',n.config,'track',columns,'',v=>{
        if(!v){delete n.config.track;delete n.config.targetLayer}
        else n.config.targetLayer??=p.layers.find(l=>l.type==='Point'&&l.source===n.source)?.id;
      }):null,
      kind==='ChoraPlayback'&&n.config.track?select('轨迹点图层',n.config,'targetLayer',named(p.layers.filter(l=>l.type==='Point'&&l.source===n.source))):null,
      kind==='ChoraTimeSeries'?select('时间粒度',n.config,'stepSize',{minute:'分钟',hour:'小时',day:'天',week:'周',month:'月'},'hour'):null,
      ['ChoraPie','ChoraCategory','ChoraBar'].includes(kind)?select('色板',n.config,'palette',{'':'默认',...options(Object.keys(scales))}):null,
      kind==='ChoraHistogram'?input('分档数量',n.config,'bins',10,'number',{min:1,max:100,required:true,
        onInput:({target})=>{
          if(s.adapters.studio)s.adapters.studio.binPreview=target.validity.valid?{id:n.id,bins:target.valueAsNumber}:null;
        },
        onBlur:()=>{if(s.adapters.studio)s.adapters.studio.binPreview=null}
      }):null,
      kind==='ChoraTable'?select('行定位图层',n.config,'targetLayer',{'':'不定位',...named(p.layers.filter(l=>!tiles(l.type)&&!['Cluster','H3','Quadbin','Heatmap'].includes(l.type)))}):null,
      kind==='ChoraTable'?[h('small','展开列名可设置格式和时区。日期时间列的无时区值按 UTC 解析。'),...tableEditor(n.config,s.fields(n.source),columns)]:null,
      kind==='ChoraCategoryControl'&&n.config.initialValue===undefined?check('多选',n.config,'multiple'):null,
      kind==='ChoraTextControl'?input('输入提示',n.config,'placeholder'):null,
      kind==='ChoraInfoCard'?[select('主题',n.config,'infoTheme',{light:'浅色',dark:'深色'},'light'),
        ...s.fields(n.source).map(field=>{
          const attrs=n.config.infoFields?JSON.parse(n.config.infoFields):s.fields(n.source);
          const matches=a=>(a.field??a)===field;
          return label(columns[field]||field,h('input',{type:'checkbox',checked:attrs.some(matches),disabled:attrs.length===1&&attrs.some(matches),
            onChange:e=>n.config.infoFields=JSON.stringify(e.target.checked?[...attrs,field]:attrs.filter(a=>!matches(a)))}));
        })]:null,
      focused?null:place(p,n),
      props.common?null:check('参与全局筛选',n,'global'),props.common?null:select('布局',n,'layout',{auto:'自适应',wide:'占整行',primary:'左右栏主视图',split:'与地图等宽'},'auto'),
      focused?null:[button('上移',()=>move(p.nodes,i,i-1)),button('下移',()=>move(p.nodes,i,i+1)),button('复制',()=>p.nodes.splice(i+1,0,{...plain(n),id:uid('chart'),name:n.name+' 副本'})),button('移除',()=>s.remove(n.id))]]);
  }
  return ()=>{
    if(props.target){
      const i=p.nodes.findIndex(n=>n.id===props.target);
      return i<0?null:edit(p.nodes[i],i);
    }
    const selected=p.nodes.findIndex(n=>n.id===s.adapters.studio?.selected);
    if(selected>=0)return h('div',[edit(p.nodes[selected],selected),button('全部组件与新增',()=>s.adapters.studio.selected='')]);
    return h('div',[title('图表、信息卡与筛选器'),select('组件',form,'component',widgetKinds),dataSource(s,'来源',form,'source',{'':'请选择',...named(p.sources.filter(a=>a.kind!=='tile'))}),
    button('添加组件',add,{disabled:!form.source}),...p.nodes.map(edit)]);
  };
}});
export const Editor=component(s=>{
  const tabs={'图层':ChoraLayerStyleEditor,'交互':ChoraInteractionEditor,'数据':Sources,'图表':Widgets,'联动':ChoraLinkEditor,'布局':LayoutEditor};
  if(s.adapters.studio)delete tabs.联动;
  return h('aside',{class:'mx-side mx-editor'},[
    h('nav',Object.keys(tabs).map(name=>button(name,()=>s.tab.value=name,{'aria-pressed':name===s.tab.value}))),
    h(tabs[s.tab.value])
  ]);
});
