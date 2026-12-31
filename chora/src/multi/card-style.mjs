// CSS pixels for the outer widget box. The available column width takes precedence.
export const limits={width:[160,1600],height:[80,1000],fontSize:[14,64]};
export function checkCardStyle(style){
 if(style===undefined)return;
 if(!style||typeof style!=='object'||Array.isArray(style))throw Error('组件外观格式无效');
 for(const [key,value] of Object.entries(style)){
   if(key==='color'&&typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value))continue;
   if(Object.hasOwn(limits,key)&&Number.isInteger(value)&&value>=limits[key][0]&&value<=limits[key][1])continue;
   throw Error('组件颜色或尺寸无效，请恢复自动尺寸。');
 }
}
export function cardAttributes(style){
 if(!style)return {};
 checkCardStyle(style);
 const {width,height,color,fontSize}=style;
 return {style:{
   ...width?{width:width+'px',maxWidth:'100%',flex:'0 1 '+width+'px'}:{},
   ...height?{height:height+'px',maxHeight:'none',overflow:'auto'}:{},
   ...color?{'--ce-number-color':color}:{},...fontSize?{'--ce-number-size':fontSize+'px'}:{},
   boxSizing:'border-box'
 },'data-card-size':!!(width||height),'data-value-color':!!color,'data-value-size':!!fontSize};
}
