// Freeze the rendered, read-only Composer, including any HTML, inline SVG and canvas widgets.
// The SVG is decoded locally. Never embed a live link or fetch a remote resource in the copy.
const properties=('display position box-sizing width height min-width min-height max-width max-height '+
  'top right bottom left z-index margin padding border-top border-right border-bottom border-left border-radius border-collapse border-spacing '+
  'background-color box-shadow opacity overflow overflow-x overflow-y scrollbar-width visibility color vertical-align '+
  'font-family font-stretch font-kerning font-variant-numeric font-size font-weight font-style line-height letter-spacing text-align text-overflow '+
  'text-decoration white-space word-break overflow-wrap writing-mode direction text-transform '+
  'transform transform-origin clip-path object-fit object-position aspect-ratio table-layout '+
  'flex-direction flex-wrap flex-grow flex-shrink flex-basis order align-items justify-items align-self '+
  'justify-self align-content justify-content gap grid-template-columns grid-template-rows grid-column '+
  'grid-row grid-auto-flow grid-auto-rows grid-auto-columns float clear list-style-type '+
  'fill fill-opacity stroke stroke-width stroke-opacity stroke-dasharray text-anchor dominant-baseline').split(' ');
const safeImage=/^data:image\/(png|jpeg|webp);base64,/i;
function copyElement(el){
  if(el.matches('script,style,link,iframe,object,embed,video,foreignObject,template,[hidden]'))return;
  const style=getComputedStyle(el);
  if(style.display==='none')return;
  const canvas=el.localName==='canvas';
  const node=canvas?document.createElement('img'):el.cloneNode(false);
  for(const attr of Array.from(node.attributes)){
    if(/^on|^data-|^(style|src|srcset|poster|action|formaction|background|srcdoc)$/i.test(attr.name)||
       attr.localName==='href'&&!attr.value.startsWith('#')||/url\(\s*[^#]/i.test(attr.value))node.removeAttributeNode(attr);
  }
  if(canvas){
    if(!el.width||!el.height)return;
    node.src=el.toDataURL('image/png');
  }else if(el.localName==='img'){
    if(!safeImage.test(el.src))return;
    node.src=el.src;
  }else if(el.localName==='input'){
    node.setAttribute('value',el.value);
    node.toggleAttribute('checked',el.checked);
  }else if(el.localName==='option')node.toggleAttribute('selected',el.selected);
  for(const key of properties){
    const value=style.getPropertyValue(key);
    if(!value||value.includes('url('))continue;
    if(el instanceof SVGElement&&key==='transform'&&el.hasAttribute('transform'))continue;
    node.style.setProperty(key,value);
  }
  // Resolved pixel margins can be zero during offscreen layout. Preserve CSS auto alignment.
  const computed=el.computedStyleMap?.();
  for(const side of ['left','right','top','bottom']){
    const key='margin-'+side;
    if(computed?.get(key)?.value==='auto')node.style.setProperty(key,'auto');
  }
  // Keep a single line of text on one line despite subpixel rounding in SVG.
  if(!el.childElementCount&&el.textContent.trim()&&style.whiteSpace==='normal'){
    const range=document.createRange();
    range.selectNodeContents(el);
    if(range.getClientRects().length===1)node.style.whiteSpace='nowrap';
  }
  if(style.backgroundImage.includes('gradient(')&&!style.backgroundImage.includes('url('))
    node.style.backgroundImage=style.backgroundImage;
  if(!canvas)for(const child of el.childNodes){
    const copy=child.nodeType===3?child.cloneNode():child.nodeType===1?copyElement(child):null;
    // A standalone SVG has no host container queries or flex line breaks from pseudo-elements.
    if(copy?.style&&el.matches('.mx-head')&&child.offsetParent===el){
      Object.assign(copy.style,{position:'absolute',margin:'0',inset:'auto',
        left:child.offsetLeft+'px',top:child.offsetTop+'px',boxSizing:'border-box',
        width:child.offsetWidth+'px',height:child.offsetHeight+'px'});
    }
    if(copy)node.appendChild(copy);
  }
  return node;
}

export function fitImage(width,height,limit){
  if(!(width>0&&height>0&&Number.isFinite(width+height)))throw Error('预览区域尚未就绪');
  const scale=Math.min(limit/width,2*limit/height);
  return [Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale))];
}

export async function boardImage(root,frames,signal){
  signal.throwIfAborted();
  const bounds=root.getBoundingClientRect();
  const width=Math.ceil(Math.max(bounds.width,root.scrollWidth));
  const height=Math.ceil(Math.max(bounds.height,root.scrollHeight));
  const canvas=document.createElement('canvas');
  [canvas.width,canvas.height]=fitImage(width,height,1440);
  const image=new Image();
  try{
    const copy=copyElement(root);
    copy.style.margin='0';
    copy.style.overflow='visible';
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('width',width);svg.setAttribute('height',height);
    const scene=document.createElementNS(svg.namespaceURI,'foreignObject');
    scene.setAttribute('width','100%');scene.setAttribute('height','100%');
    scene.appendChild(copy);svg.appendChild(scene);
    image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await image.decode();
    signal.throwIfAborted();
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const attribution=[...new Set(frames.map(f=>f.attribution).filter(Boolean))].join(' · ');
    if(attribution&&!copy.textContent.includes(attribution)){
      ctx.font='12px system-ui';ctx.textAlign='right';
      const w=Math.min(canvas.width,ctx.measureText(attribution).width+12);
      ctx.fillStyle='#fffffff0';ctx.fillRect(canvas.width-w,canvas.height-20,w,20);
      ctx.fillStyle='#24383e';ctx.fillText(attribution,canvas.width-6,canvas.height-6,w-12);
    }
    if(frames.some(f=>f.partial)){
      ctx.font='bold 16px system-ui';ctx.textAlign='left';
      ctx.fillStyle='#fff6df';ctx.fillRect(0,0,184,30);
      ctx.fillStyle='#734209';ctx.fillText('底图未完整加载',10,21);
    }
    // Leave space for the JSON envelope in the 512 KiB directory file.
    for(const quality of [.9,.8,.68,.52]){
      const url=canvas.toDataURL('image/jpeg',quality);
      if(url.length<508*1024)return url;
    }
    throw Error('完整预览超出缩略图容量');
  }finally{
    canvas.width=0;canvas.height=0;
    image.src='';
  }
}
