// ECharts preprocessors receive a private copy of the chart options.
const number=new Intl.NumberFormat('zh-CN',{maximumSignificantDigits:15});
export function valueText(value){
 if(!Number.isFinite(value))return '';
 const text=number.format(value);
 return Number(text.replaceAll(',',''))===value?text:'约'+text;
}
const ink={color:'#172c42',fontSize:12,fontWeight:600,textBorderColor:'#fff',textBorderWidth:3};
function labelText({seriesType,value,percent}){
 if(seriesType==='scatter')return value.map(valueText).join(', ');
 const text=valueText(Array.isArray(value)?value.at(-1):value);
 if(seriesType==='pie'&&text&&Number.isFinite(percent))return text+' · '+percent+'%';
 return text;
}

function histogram(render){
 return (params,api)=>{
   const rect=render(params,api);
   if(!rect?.shape)return rect;
   const {x,y,width}=rect.shape;
   const text=valueText(api.value(2));
   // Reserve enough horizontal space for each bin's actual digits.
   if(!text||width<text.length*7+3)return rect;
   const style={text,x:x+width/2,y:y-3,align:'center',verticalAlign:'bottom',
     fill:ink.color,stroke:'#fff',lineWidth:3,font:'600 12px system-ui'};
   return {type:'group',children:[rect,{type:'text',silent:true,style}]};
 };
}
export function chartValues(option){
 if(!Array.isArray(option.series))return;
 for(const s of option.series){
   if(s.type==='custom'&&s.encode?.y===2&&typeof s.renderItem==='function'){
     s.renderItem=histogram(s.renderItem);
     continue;
   }
   if(!['line','bar','scatter','pie'].includes(s.type))continue;
   const pie=s.type==='pie',compare=pie&&option.series.length>1;
   // CARTO places the top tick inside the first column's label area.
   if(s.type==='bar'&&option.yAxis?.axisLabel?.inside)option.yAxis.axisLabel.showMaxLabel=false;
   if(s.type==='line'&&option.xAxis?.type==='time'&&option.yAxis&&/（百帕）$/.test(s.name)){
     s.smooth=false;
     Object.assign(option.yAxis,{scale:true,min:'dataMin',max:'dataMax'});
   }
   if(s.type==='line'){s.showSymbol=true;s.symbolSize=4}
   if(pie){
     s.minShowLabelAngle=12;
     s.labelLine={show:false};
     if(!compare)s.radius=['52%','86%'];
   }
   s.label={...ink,show:true,position:pie?'inside':'top',distance:3,
     formatter:compare?p=>valueText(p.value):labelText};
   s.labelLayout={hideOverlap:true};
 }
}
