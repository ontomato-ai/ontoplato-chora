// CustomerObjectPanelRows.displayText serializes numeric fields as strings
// and null as the empty string. Classify by the viewer's schema, never by
// appearance: a string identifier such as "001" must remain a string.
const integers=new Set(['int','integer','bigint','long','smallint','tinyint']);
const decimals=new Set(['float','double','decimal','numeric','number']);
export function typedValue(raw,type){
 if(!integers.has(type)&&!decimals.has(type))return raw;
 if(raw==null||raw==='')return null;
 const numeric=typeof raw==='number'||typeof raw==='string'&&/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[Ee][+-]?\d+)?$/.test(raw);
 const value=numeric?Number(raw):NaN;
 if(!Number.isFinite(value)||integers.has(type)&&!Number.isSafeInteger(value))
   throw Error('本体返回了无效或超出可用精度的数值，请核对字段。');
 return value;
}
