// A permission-limited card must never encode names, coordinates, data or saved pixels.
export function layoutCover(config){
 const widgets=new Set(config.flatMap(layer=>layer.widgets??[]).map(w=>w.component));
 const has=k=>widgets.has('Chora'+k);
 const chips=['TextControl','CategoryControl','NumericControl','DateRangeControl'].filter(has);
 const left=has('Formula')||has('InfoCard'),right=has('Table'),bottom=has('Playback');
 const canvas=document.createElement('canvas');
 canvas.width=640;canvas.height=400;
 const c=canvas.getContext('2d');
 const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
 const label=(text,x,y)=>{c.fillStyle='#34516d';c.font='16px sans-serif';c.fillText(text,x,y)};
 rect(0,0,640,400,'#edf2f6');
 const y=chips.length?62:12,end=bottom?337:388;
 chips.forEach((k,i)=>{
   const w=616/chips.length;
   rect(12+i*w,12,w-4,40,'#fff');
   label(({TextControl:'搜索',CategoryControl:'分类',NumericControl:'范围',DateRangeControl:'日期'})[k],26+i*w,38);
 });
 const x=left?146:12,w=(right?478:628)-x;
 rect(x,y,w,end-y,'#d9eaf1');
 for(let i=1;i<6;i++)rect(x+i*w/6,y,1,end-y,'#c6dfe8');
 for(let i=1;i<5;i++)rect(x,y+i*(end-y)/5,w,1,'#c6dfe8');
 label('地图',x+w/2-16,(y+end)/2+5);
 if(left){rect(12,y,126,end-y,'#fff');label(has('Formula')?'统计':'详情',28,y+32);
   if(has('InfoCard')&&has('Formula'))label('详情',28,y+94)}
 if(right){rect(486,y,142,end-y,'#fff');label('列表',504,y+32);
   for(let j=y+54;j<end-8;j+=32)rect(502,j,110,2,'#edf2f6')}
 if(bottom){rect(12,345,616,43,'#fff');label('时间轴',26,373);rect(96,364,510,4,'#6aa6b6')}
 return canvas.toDataURL('image/png');
}
