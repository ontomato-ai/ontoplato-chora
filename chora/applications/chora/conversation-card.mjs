// Restore application-relative links which AgentChat rendered as plain spans.
function bindStoredMapLinks(root,links,onCleanup,paths,session){
  if(!root||!session)return;
  const bound=new Map();
  function unbind(node,{role,tabindex}){
    delete node.dataset.choraMapHref;
    for(const [name,value] of Object.entries({role,tabindex})){
      if(value===null)node.removeAttribute(name);
      else node.setAttribute(name,value);
    }
    bound.delete(node);
  }
  function bind(){
    const displayed=[...root.querySelectorAll('a, p > span')];
    for(const node of displayed){
      if(node.tagName!=='A')continue;
      const href=workspaceHref(node.getAttribute('href'),paths,session);
      if(href)node.setAttribute('href',href);
    }
    for(const [node,original] of bound){
      if(node.textContent.trim()!==original.label||displayed.filter(el=>el.textContent.trim()===original.label).length!==1||
        !displayed.includes(node))unbind(node,original);
    }
    for(const [label,href] of links){
      const matches=displayed.filter(node=>node.textContent.trim()===label);
      if(matches.length!==1)continue;
      const [node]=matches;
      if(node.tagName!=='SPAN'||node.childElementCount||node.classList.contains('link-pending')||bound.has(node))continue;
      bound.set(node,{label,role:node.getAttribute('role'),tabindex:node.getAttribute('tabindex')});
      node.dataset.choraMapHref=href;
      node.setAttribute('role','link');
      node.tabIndex=0;
    }
  }
  bind();
  const observer=new MutationObserver(bind);
  observer.observe(root,{childList:true,subtree:true,characterData:true,attributeFilter:['href']});
  onCleanup(()=>{
    observer.disconnect();
    for(const [node,original] of bound)unbind(node,original);
  });
}

// Only match text from an authorized turn. Repeated station names need an explicit side/time.
export function pointMentions(proof){
  const names=new Map();
  proof.forEach((s,part)=>s.groups.forEach((rows,group)=>rows.forEach((row,index)=>{
    const name=row.name.trim();
    if(!name||/^\d+$/.test(name))return;
    if(!names.has(name))names.set(name,[]);
    names.get(name).push({type:'point',part,group,index,
      label:[s.side,s.title,row.time,'第 '+row.index+' 条'].filter(Boolean).join(' · ')});
  })));
  return names;
}
// Numeric counts are not record references. Only enrich an explicit reference
// when that exact row was selected by this turn's calculation.
export function pointReference(text,layer){
  const match=/^(记录序号|点位编号|指标)\s*[：:]?\s*(\d+)(?![\d.]|[,，]\d{3}|\s*(?:个|条|家|座|处|项|次|%|％))/.exec(text);
  if(!match)return;
  const n=Number(match[2]);
  if(match[1]==='指标'){
    if(!layer.fields[n-1]?.name)return;
  }else if(!layer.answerIndices?.includes(n))return;
  return match;
}
export function pointVerdict(layer,group){
  if(layer.listed)return '';
  if(group===2)return '数据不完整，未参与判断';
  if(!layer.rule||![0,1].includes(group))return '';
  return (group===0?'符合':'不符合')+'地图条件（'+layer.rule+'）';
}
function suppressSnapshotLink(root,link,onCleanup){
  if(!root||!link)return;
  let hidden=null;
  function update(){
    const matches=[...root.querySelectorAll('a, p > span')].filter(node=>{
      if(node.textContent.trim()!==link.label)return false;
      if(node.tagName==='A'){
        const href=node.getAttribute('href');
        return (href?.startsWith('/')?'#'+href:href)===link.href;
      }
      return !node.childElementCount&&(!node.dataset.choraMapHref||node.dataset.choraMapHref===link.href)&&!node.classList.contains('link-pending');
    });
    const node=matches.length===1?matches[0]:null;
    const paragraph=node?.closest('p');
    const next=paragraph?.textContent.trim()===link.label?paragraph:node;
    if(next===hidden)return;
    hidden?.removeAttribute('data-chora-preview-replaced');
    hidden=next;
    hidden?.setAttribute('data-chora-preview-replaced','');
  }
  update();
  const observer=new MutationObserver(update);
  observer.observe(root,{childList:true,subtree:true,characterData:true});
  onCleanup(()=>{
    observer.disconnect();
    hidden?.removeAttribute('data-chora-preview-replaced');
  });
}

// The snapshot card owns quantitative claims. Never treat an identifier as a count.
export function pointNarrative(text,proof,current){
 if(typeof text!=='string')return '';
 const seen=new Set(proof.flatMap(s=>[s.rule,...s.answers??[],...s.computedTotals??[]]));
 const lines=[];
 for(const raw of text.split('\n')){
   let line=raw.replace(/\*\*|\x60/g,'').replace(/^\s*(?:[-*#]+|\d+[.)、])\s+/,'').trim();
   if(/^[-:| ]*$/.test(line))continue;
   line=line.replace(/(?<=\d),(?=\d{3})/g,'')
     .replace(/[(（](?:(?:本轮统计该图层|当前筛选)?命中)?\s*\d+\s*(?:条(?:点位记录)?|个对象|个点位)[，,]?\s*([^)）]*)[)）]/g,(_,r)=>r?'（'+r+'）':'');
   let kept='';
   for(let part of line.split(/(?<=[。；，;,])|\s*\|\s*/)){
     const value=part.trim().replace(/[。；，;,]$/,'');
     if(!value||seen.has(value))continue;
     seen.add(value);
     part=part.replace(/^(?:[该此本]?图层)?(?:记录数量?|总数|数量|点位数)?[：:为 ]*(?:共有?|合计|命中|有)?\s*\d+\s*(?:条(?:点位)?(?:记录|数据)?|个(?:对象|监测站|点位?|站点?)|座站)?(?=[（(。；，;,]|$)/,'')
       .replace(/(?:[：:为 ]*(?:共|合计|命中))?\s*\d+\s*(?:条(?:点位)?(?:记录|数据)?|个(?:对象|点位?|站点|(?=[^，。]*站点)))/g,(x,i,s)=>current!=null&&/(只有|另有)$/.test(s.slice(0,i))&&Number(x.match(/\d+/)[0])!==current?x:!i?'另一组记录':s[i-1]==='的'?'记录':/^合计/.test(x)?'总量':'')
       .replace(/(?<=快照中的)\s*\d+(?=[。，]|$)|\s*\d+\s*(?=就是.*记录总数)/g,'核算值');
     if(part==='。')kept=kept.replace(/[，,]$/,'。');
     if(/^[。；，;,\s]*$|^(?:统计结果|点位统计|(?:该?图?层)?记录数|总计|数量)[：:]?$|(?:记录数|总数|数量|合计|均值|平均|中位数|最[大小]值|占比|排名|符合|达标|缺失|判断条件).*\d|\d\s*(?:%|％|个不?符合|个缺少|名次)/.test(part))continue;
     kept+=(kept&&line.includes('|')?' · ':'')+part;
   }
   if(kept)lines.push(kept.trim().replace(/[，,；;]$/,'。'));
 }
 return lines.join('\n');
}
// Preserve GFM structure. Only a single listed layer can supply a table total.
export function pointMarkdown(text,proof,selected){
 const layer=proof[0];
 const total=!selected&&proof.length===1&&layer.listed?layer.counts.reduce((a,b)=>a+b,0):null;
 const lines=typeof text==='string'?text.split('\n'):[];
 const seen=new Set(),out=[];
 const countLabel=/(?:记录数(?:量)?|数量|总数|点位数|记录条数)(?:[（(]条[）)])?[：:]?$/;
 const cells=s=>s.trim().replace(/^\||\|$/g,'').split(/(?<!\\)\|/);
 const plain=s=>s.replace(/\*\*|__|\x60/g,'').trim();
 let placed=false,fence='',column=-1,table=false,heading='';
 for(const [i,line] of lines.entries()){
   const mark=line.match(/^\s*(\x60{3,}|~{3,})/)?.[1];
   if(mark||fence){
     if(mark)fence=fence===mark?'':fence||mark;
     out.push(line);continue;
   }
   const row=cells(line),next=lines[i+1]||'';
   if(row.length>1&&/^\s*\|?\s*:?-+:?\s*\|[\s:|-]+$/.test(next)){
     table=true;column=row.findIndex(c=>countLabel.test(plain(c)));
     out.push(line);continue;
   }
   if(row.length<2)table=false;
   if(table){
     if(/^[\s:|-]+$/.test(line)){out.push(line);continue}
     const key=row.map(plain).join('|');
     if(seen.has(key))continue;
     seen.add(key);
     const label=plain(row[0]);
     if(row.length===2&&/地图.*标题/.test(label)&&heading.startsWith(plain(row[1])))continue;
     if(row.length===2&&proof.length===1&&layer.title&&/图层名/.test(label)){
       row[1]=row[1].replace(plain(row[1]),()=>layer.title.replace(/[\\|*_<>~\x60[\]]/g,'\\$&').replace(/\s+/g,' '));
     }
     const index=countLabel.test(label)?1:column;
     if(index>=0&&row[index]&&total!==null&&/^[\d, ]+\s*(?:条(?:点位)?(?:记录|数据)?|个(?:站点|点位)?)?$/.test(plain(row[index]))){
       if(placed&&index===1&&row.length===2&&column<0)continue;
       if(column<0||!next.includes('|')&&/^[\s:|-]+$/.test(lines[i-1])){
         row[index]=row[index].replace(/[\d,]+/,String(total));
         placed=true;
       }
     }
     out.push('|'+row.join('|')+'|');continue;
   }
   if(!line.trim()){out.push('');continue}
   const prefix=line.match(/^\s*(?:[-*+]|#{1,6}|\d+[.)]|>)\s+/)?.[0]||'';
   const content=line.slice(prefix.length),value=plain(content);
   if(seen.has(value))continue;
   seen.add(value);
   if(prefix.includes('#'))heading=value;
   // Keep the noun and its grammatical role when a count is embedded in prose.
   const clean=source=>{
     const narrative=source.replace(/(第一可见图层[「“])([^」”]+)([」”])/g,(all,a,name,b)=>
     proof.length===1&&layer.title&&layer.title.startsWith(name)?a+layer.title+b:all)
     .replace(/(^|[。，；])\s*(\d+)\s*(?:个|条)(点位|站点|记录)(?=[代表只说明可均都])/g,
       (match,stop,n,noun)=>Number(n)===total?stop+'这些'+noun:match)
     .replace(/\s*(\d+)\s*(?=这个数量|这一数量)/g,(match,n)=>Number(n)===total?'':match)
     .replace(/([这那])\s*\d+\s*(?:个|条)(点位|站点|记录)/g,'$1些$2')
     .replace(/([和及与])\s*\d+\s*条(?:点位)?记录(?=与|和|都|均)/g,'$1记录数')
     .replace(/(只有|另有|共有)\s*(\d+)\s*条记录/g,(match,verb,n)=>placed&&Number(n)===total?'记录数见表':match);
     return pointNarrative(narrative,proof,total);
   };
   let body=clean(value);
   if(!body&&prefix.includes('#')&&!/\d/.test(value))body=content;
   if(!body)continue;
   if(body===value)body=content;
   else for(const [,word] of content.matchAll(/\*\*(.+?)\*\*/g)){
     const emphasis=clean(word);
     if(emphasis&&body.includes(emphasis))body=body.replace(emphasis,()=>'**'+emphasis+'**');
   }
   out.push(prefix+body);
 }
 return {body:out.join('\n').trim(),placed};
}
// Only computed summary labels. Keep detail, prompts and the stored response exact.
export function displayStatistic(text){
  return text.replace(/((?:算术均值|平均值|均值|中位数|合计|总和|差值)[ ：:为]*)(-?\d+\.\d{3,})(?![\dEe])/gu,(all,label,raw)=>{
    const n=Number(raw);
    if(!Number.isFinite(n)||Math.abs(n)>Number.MAX_SAFE_INTEGER||!n)return all;
    const value=Number(Math.abs(n)<0.01?n.toPrecision(2):n.toFixed(2));
    return label+(value===n?'':'约')+value;
  });
}
export function conversationCards(Icon){
  return defineComponent({
    props:['message','design','correction','candidate','cached','saved','load','open','fallback','session','mapPaths','pickAnswer','turn','turnAction','blocked','mapNotices','availableLinks','activeMap'],
    setup(props,{slots}){
      const marker=ref(null),sentinel=ref(null),target=shallowRef(null),preview=shallowRef(null);
      const inView=ref(false),unavailable=ref(false);
      let observer;
      onMounted(()=>{
        target.value=marker.value?.closest('.response')?.querySelector('.response-text')??null;
      });
      watch([target,()=>props.design],([root,design],_,cleanup)=>{
        if(!root||!design)return;
        root.setAttribute('data-chora-design-response','');
        cleanup(()=>root.removeAttribute('data-chora-design-response'));
      });
      watch([target,()=>props.blocked],([root,blocked],_,cleanup)=>{
        const response=root?.closest('.response');
        if(!response||!blocked)return;
        response.dataset.choraRestricted='';
        cleanup(()=>delete response.dataset.choraRestricted);
      },{flush:'sync'});
      function pairTable(pair){
        const row=(values,cell)=>h('tr',values.map((v,i)=>h(i?cell:'th',String(v))));
        return h('div',{class:'chora-diff'},[
          h('table',[h('thead',[row(['项目','左图','右图','右减左'],'th')]),
            h('tbody',pair.rows.map(values=>row(values,'td')))]),
          h('small',pair.historical?'取自该轮消息保存的摘要，未按当前地图重算。表中选区数字为提问时的统计。':'选区分别计数，页面值按各侧联动结果读取。差值先按原值计算，再格式化。')
        ]);
      }
      watch([target,()=>props.correction],([root,correction],_,onCleanup)=>{
        if(!root||!correction)return;
        root.dataset.gridCorrected='true';
        onCleanup(()=>delete root.dataset.gridCorrected);
      });
      watch([target,()=>props.session,()=>props.message],([root,session,message],_,onCleanup)=>{
        if(message.sessionId!==session)return;
        bindStoredMapLinks(root,storedMapLinks(message,session,props.mapPaths,true),onCleanup,props.mapPaths,session);
      });
      watch([target,preview,unavailable,()=>props.candidate?.ref,()=>props.session,()=>props.message],
        ([root,item,failed,ref,session,message],_,onCleanup)=>{
          if(!failed&&(item||ref))
            suppressSnapshotLink(root,snapshotMapLink(message,session,props.mapPaths,item?.ref??ref),onCleanup);
        },{flush:'sync'});
      watch(sentinel,node=>{
        observer?.disconnect();
        if(!node)return;
        observer=new IntersectionObserver(entries=>{
          inView.value=entries.some(entry=>entry.isIntersecting);
        },{rootMargin:'72px'});
        observer.observe(node);
      });
      onBeforeUnmount(()=>observer?.disconnect());
      watch([inView,()=>props.saved,()=>props.message.messageId,()=>props.candidate?.ref,()=>props.candidate?.suffix,()=>props.candidate?.discover],async ([visible,saved,...key],[,, ...prior],onCleanup)=>{
        const candidate=props.candidate;
        if(key.some((part,i)=>part!==prior[i])){
          preview.value=null;unavailable.value=false;
        }
        if(props.design||!candidate||preview.value||unavailable.value)return;
        const cached=props.cached(props.message,candidate);
        if(cached){preview.value=cached;return}
        const controller=new AbortController();
        onCleanup(()=>controller.abort());
        try{
          const stored=await saved?.(props.message,candidate);
          if(controller.signal.aborted)return;
          if(stored){preview.value=stored;return}
          if(!visible)return;
          const next=await props.load(props.message,candidate,controller.signal);
          if(!controller.signal.aborted){preview.value=next;unavailable.value=!next}
        }catch{
          if(!controller.signal.aborted)unavailable.value=true;
        }
      },{immediate:true});
      function answers(){
        if(!target.value||!props.pickAnswer||props.message.sessionId!==props.session)return null;
        const rows=clarificationRows(props.message.text);
        if(!rows.length)return null;
        return h(Teleport,{to:target.value},h('section',{class:'chora-answer-options','aria-label':'选择回答'},[
          h('small','选择一项填入输入框，确认后发送'),
          h('table',{'aria-label':'可选业务指标'},[
            h('thead',h('tr',['选项','业务说明','单位'].map(label=>h('th',{scope:'col'},label)))),
            h('tbody',rows.map(r=>{
              const {detail,unit}=choiceDetail(r.detail,r.name);
              return h('tr',{key:r.name,onClick:()=>props.pickAnswer(props.message,r.name)},[
                h('th',{scope:'row'},h('button',{type:'button'},r.name)),
                h('td',detail||'—'),h('td',unit||'—')
              ]);
            }))
          ])
        ]));
      }
      const pageSize=10,pages=ref({}),activeLayer=ref(0);
      watch(()=>props.message.runId,()=>{pages.value={};activeLayer.value=0});
      function pointGroup(s,part,group,i){
        if(!group.length)return null;
        const key=part+'-'+i,total=Math.ceil(group.length/pageSize);
        const page=Math.min(pages.value[key]||1,total),start=(page-1)*pageSize;
        const move=(n,event)=>{
          const root=event.currentTarget.closest('details');
          pages.value[key]=Math.max(1,Math.min(n,total));
          nextTick(()=>root?.querySelector('summary')?.scrollIntoView({block:'nearest'}));
        };
        const label=s.listed?'点位记录':['符合','不符合','数据不完整，未参与判断'][i];
        const pin=props.turn?.pin;
        return h('details',{key,open:true},[
          h('summary',label+' '+s.counts[i]+' 条'+(group.length<s.counts[i]?'（历史仅保存 '+group.length+' 条）':'')),
          total>1?h('nav',{class:'chora-point-pages','aria-label':label+'分页'},[
            h('button',{type:'button',disabled:page===1,onClick:e=>move(page-1,e)},'上一页'),
            h('select',{'aria-label':'选择页码',value:page,onChange:e=>move(Number(e.target.value),e)},
              Array.from({length:total},(_,j)=>h('option',{value:j+1},(j+1)+' / '+total+' 页'))),
            h('button',{type:'button',disabled:page===total,onClick:e=>move(page+1,e)},'下一页')
          ]):null,
          ...group.slice(start,start+pageSize).map((row,j)=>{
            const index=start+j,active=pin?.part===part&&pin.group===i&&pin.index===index;
            return h('div',{key:index},[
              h('button',{type:'button',class:'chora-point-name','aria-pressed':active,disabled:!props.turn||props.turn.busy,
                title:'在地图上定位 '+row.name,onClick:()=>props.turnAction(props.message,{type:'point',part,group:i,index})},
                [row.index+'. '+row.name,row.time?h('small',row.time):null]),
              ...s.fields.map(({name,sign,limit,unit},j)=>{
                if(unit)name+='（'+unit+'）';
                const v=row.values[j];
                if(s.listed)return h('div',name+' '+(v==null?'暂无数值':Number(v.toPrecision(7))));
                if(v==null||limit==null)return h('div',name+(v==null?'缺少数值':'缺少参照值'));
                const pass=sign==='≥'?v>=limit:sign==='≤'?v<=limit:sign==='>'?v>limit:v<limit;
                const readable=n=>{
                  const rounded=Number(n.toPrecision(6));
                  return rounded===n||Math.sign(rounded-limit)!==Math.sign(n-limit)||n===limit?String(n):'约'+rounded;
                };
                return h('div',{class:pass?'':'chora-fail'},name+' '+readable(v)+'，'+(v===limit?'等于':v>limit?'高于':'低于')+readable(limit)+(pass?'':'，不符合'));
              })
            ]);
          })
        ]);
      }
      function mapAnswer({proof,selected,expand,stats}){
        if(stats&&'overlap' in stats)return [
          slots.markdown({body:stats.body}),
          h('details',[h('summary','查看核算结果与点位'),stats.overlap&&metric(stats.overlap),...pointDetails(proof)])];
        if(stats)return [
          h('strong',stats.heading),
          h('div',{class:'chora-diff',style:{overflowX:'auto'}},[
            h('table',{style:{minWidth:stats.table[0].length*94+'px'}},stats.table.map((row,i)=>
              h(i?'tbody':'thead',h('tr',row.map((cell,j)=>h(i&&j?'td':'th',cell))))))
          ]),
          ...stats.notes.map(line=>h('p',line)),stats.body?slots.markdown({body:stats.body}):null,
          h('details',[h('summary','查看全部点位与判断依据'),...pointDetails(proof)])];
        const {body,placed}=pointMarkdown(props.message.text,proof,selected);
        function metric(text){
          const shown=displayStatistic(text);
          return h('div',shown===text?null:{title:text},shown);
        }
        const summary=proof.map(s=>{
          const [yes,no,unknown]=s.counts;
          const total=yes+no+unknown;
          const label=proof.length>1?[s.side==='地图'?'':s.side,s.title].filter(Boolean).join(' · '):'';
          if(!total&&!selected)return h('div',[label?h('strong',label):null,h('div','当前范围没有点位。'),
            s.rule&&!s.rule.includes('未确定')?h('div','判断条件为'+s.rule+'。'):null]);
          const count=s.listed?'共 '+total+' 条记录。':
            '共 '+total+' 个点，'+yes+' 个符合，'+no+' 个不符合'+(unknown?'，'+unknown+' 个缺少数据':'')+'。';
          return h('div',[
            label?h('strong',label):null,
            selected||placed?null:h('div',count),
            selected||!s.rule?null:h('div','判断条件为'+s.rule+'。'),
            ...(s.answers??[]).map(metric),
            ...(!selected&&!s.answers?s.computedTotals??[]:[]).map((text,j)=>metric(s.fields[j].name+' · '+text))
          ]);
        });
        return [body?slots.markdown({body}):null,...summary,namedReadings(proof),
          h('details',{open:!!expand&&!placed},[h('summary','查看全部点位与判断依据'),...pointDetails(proof)])];
      }
      function namedReadings(proof){
        const items=[];
        const ranked=proof.some(s=>s.answerIndices?.length);
        const ranks=proof.map(s=>new Map(s.answerIndices?.map((id,i)=>[id,i])));
        proof.forEach((s,part)=>s.groups.forEach((rows,group)=>rows.forEach((row,index)=>{
          const rank=ranks[part].get(row.index)??-1;
          if(ranked?rank<0:!row.mention)return;
          const values=s.fields.map((f,j)=>f.name+' '+(row.values[j]==null?'暂无数值':row.values[j]+(f.unit?' '+f.unit:'')));
          const order=s.rankingInfo;
          const prefix=order&&rank>=0?(order.low?'从低到高':'从高到低')+'第 '+(order.from+rank+1)+' 名（共 '+order.total+' 条）':
            s.answerIndices?.length>1?'第 '+(rank+1)+' 项':'';
          const label=[s.side==='地图'?'':s.side,proof.length>1?s.title:'',row.name,row.time].filter(Boolean).join(' · ');
          items.push({part,group,index,rank,name:label,prefix,number:row.index,values,verdict:pointVerdict(s,group)});
        })));
        if(!items.length)return null;
        const total=Math.ceil(items.length/pageSize),page=Math.min(total,pages.value.named||1);
        const move=n=>{pages.value.named=n};
        return h('section',{class:'chora-named'},[h('strong',ranked?'本次查询结果':'问题中提到的点位'),
          total>1?h('nav',{class:'chora-point-pages','aria-label':'查询结果分页'},[
            h('button',{type:'button',disabled:page===1,onClick:()=>move(page-1)},'上一页'),
            h('select',{'aria-label':'查询结果页码',value:page,onChange:e=>move(Number(e.target.value))},
              Array.from({length:total},(_,j)=>h('option',{value:j+1},(j+1)+' / '+total+' 页'))),
            h('button',{type:'button',disabled:page===total,onClick:()=>move(page+1)},'下一页')
          ]):null,
          ...items.sort((a,b)=>a.part-b.part||a.rank-b.rank).slice((page-1)*pageSize,page*pageSize).map(({part,group,index,name,values,prefix,number,verdict})=>
          h('div',[prefix?h('div',prefix):null,h('button',{type:'button',class:'chora-point-link',disabled:!props.turn||props.turn.busy,
            onClick:()=>props.turnAction(props.message,{type:'point',part,group,index})},name),h('span','（第 '+number+' 条）'),h('div',values.join(' · ')),verdict?h('div',verdict):null]))]);
      }
      function pointDetails(proof){
        const label=(s,i)=>[s.side==='地图'?'':s.side,'图层 '+(i+1),s.title].filter(Boolean).join(' · ');
        const part=activeLayer.value<proof.length?activeLayer.value:0,s=proof[part];
        return [
          proof.length>1?h('nav',{class:'chora-proof-layers','aria-label':'切换点位图层'},
            proof.map((layer,i)=>h('button',{type:'button','aria-pressed':i===part,onClick:()=>activeLayer.value=i},
              label(layer,i)+'（'+layer.counts.reduce((a,b)=>a+b,0)+' 条）'))):null,
          h('section',{class:'chora-proof',key:part},[
          s.title&&proof.length===1?h('strong',{class:'chora-layer-name'},label(s,part)):null,
          s.listed?h('small','本图层未设置判断条件，按当前范围列出记录。'):h('strong',(proof.length>1&&!s.title?s.side+' · ':'')+s.counts.reduce((a,b)=>a+b,0)+' 个点中，'+s.counts[0]+' 个符合，'+s.counts[1]+' 个不符合'+(s.counts[2]?'，'+s.counts[2]+' 个缺少数据':'')),
          s.rule&&!s.rule.includes('未确定')?h('div',s.rule):!s.counts.some(Boolean)?h('div','当前范围没有点位'):null,
          ...(s.computedTotals??[]).map((text,j)=>h('div',s.fields[j].name+' · '+text)),
          ...s.groups.map((group,i)=>pointGroup(s,part,group,i))
        ])];
      }
      const moreOpen=ref(false),tip=ref(null);
      let timer;
      function hideTip(){clearTimeout(timer);tip.value?.hidePopover?.()}
      function leaveTip(){clearTimeout(timer);timer=setTimeout(hideTip,180)}
      function showTip(event){
        const el=tip.value;
        if(!el?.showPopover)return;
        clearTimeout(timer);
        const rect=event.currentTarget.getBoundingClientRect();
        el.showPopover();
        const win=el.ownerDocument.defaultView;
        el.style.left=Math.max(8,Math.min(rect.left,win.innerWidth-el.offsetWidth-10))+'px';
        el.style.top=Math.max(8,rect.top>el.offsetHeight+10?rect.top-el.offsetHeight-5:
          Math.min(rect.bottom+5,win.innerHeight-el.offsetHeight-10))+'px';
      }
      onBeforeUnmount(hideTip);
      function basisTip(b){
        if(!b)return null;
        return h('aside',{ref:tip,popover:'manual',role:'tooltip',class:'chora-basis-tip',
          onPointerenter:()=>clearTimeout(timer),onPointerleave:leaveTip,onKeydown:e=>{if(e.key==='Escape')hideTip()}},[
          h('strong','第 '+b.number+' 轮 · 提问时的分析依据'),
          h('div',b.objects?'记录了 '+b.objects.join(' / ')+' 个'+b.objectLabel:b.rules?.length?'各图层分别统计':'已记录视角和筛选'),
          ...(b.rules??[]).map(rule=>h('div',rule)),
          ...b.readings.slice(0,5).map(([name,value])=>h('div',name+'　'+value)),
          h('div',[...b.areas,...b.filters].join(' · ')||'未附加筛选'),
          h('small','点击“分析依据”查看完整记录')
        ]);
      }
      function actions(){
        const t=props.turn;
        if(!target.value||!t)return null;
        const invoke=kind=>{hideTip();moreOpen.value=false;props.turnAction(props.message,kind)};
        const action=(kind,label,title=label)=>h('button',{type:'button',disabled:t.busy,
          'aria-label':label,...(kind==='basis'?{onPointerenter:showTip,onFocus:showTip,onBlur:leaveTip,onPointerleave:leaveTip,
          onKeydown:e=>{if(e.key==='Escape')hideTip()}}:{title}),onClick:()=>invoke(kind)},label);
        const extra=[];
        if(t.hasChange)extra.push(['changes','查看刷新前后的变化']);
        if(t.hasSnapshot)extra.push(['latest','检查本轮之后的数据更新']);
        if(t.canCompare)extra.push(['compare','对比第 '+(t.number===1?'1、2':(t.number-1)+'、'+t.number)+' 轮']);
        return h(Teleport,{to:target.value},h('footer',{class:'chora-turn-actions','data-turn':t.number},[
          action('replay',t.active?'已使用第 '+t.number+' 轮地图':'使用本轮地图',t.active?'重新恢复本轮视角、选区和筛选':'恢复第 '+t.number+' 轮的视角、选区和筛选'),
          action('basis','分析依据'),basisTip(t.basis),
          action('follow','继续分析','使用本轮地图并继续提问'),
          extra.length?h('button',{type:'button',disabled:t.busy,'aria-expanded':moreOpen.value,
            onClick:()=>moreOpen.value=!moreOpen.value},['对比',h(Icon(moreOpen.value?'chevron-up':'chevron-down'),{size:13})]):null,
          extra.length&&moreOpen.value?h('div',{class:'chora-turn-extra'},[
            h('small','检查点位增减、位置和已记录的指标变化'),
            ...extra.map(([key,label])=>action(key,label))]):null
        ]));
      }
      return ()=>props.design?[h('span',{ref:marker,hidden:true}),target.value?
        h(Teleport,{to:target.value},h('p',{class:'chora-design-summary'},'请在地图编辑器查看方案生成结果。')):null]:[
        props.blocked?null:answers(),h('span',{ref:marker,hidden:true}),
        props.blocked||props.mapNotices?.length?h('div',{class:'chora-turn-access',role:'status'},[
          props.blocked?h('p',props.blocked):null,
          ...(props.mapNotices??[]).map(text=>h('p',text)),
          ...(props.availableLinks??[]).map(([label,href])=>h('a',{href},label))
        ]):null,
        target.value&&props.correction?h(Teleport,{to:target.value},[
          props.correction.restore?h('div',{class:'chora-checked-answer chora-missing-proof',role:'status'},[
            h('div','未能读取提问时的地图快照，无法核实这轮回答。请先检查当前地图和筛选条件，再重新提问。'),
            h('button',{type:'button',onClick:props.correction.restore},'将问题放回输入框')
          ]):h('div',{class:'chora-checked-answer',role:'status'},[
            props.correction.difference?h('p',{class:'chora-point-mean-difference'},props.correction.difference):null,
            ...(props.correction.proof?mapAnswer(props.correction):[
              h('small',props.correction.pair?'双图对比 · 提问时的数据':'按本轮选区核算'),
              props.correction.pair?pairTable(props.correction):props.correction])
          ])
        ]):target.value&&props.candidate?h(Teleport,{to:target.value},[
          h('span',{ref:sentinel,class:'chora-map-card-sentinel','aria-hidden':'true'}),
          preview.value?h('button',{type:'button',class:['chora-map-card',props.activeMap&&!props.activeMap.round&&props.activeMap.ref===preview.value.ref?'is-active':''],'data-chora-ref':preview.value.ref,'aria-label':'查看地图：'+preview.value.title,
            onClick:event=>props.open(preview.value,event.currentTarget)},[
            h('img',{src:preview.value.image,alt:'',loading:'lazy',decoding:'async',onError:()=>{preview.value=null;unavailable.value=true}}),
            h('span',{class:'chora-map-card-caption'},[
              h('strong',preview.value.title),
              h('span',[h(Icon('maximize-2'),{size:15,'aria-hidden':'true'}),props.activeMap&&!props.activeMap.round&&props.activeMap.ref===preview.value.ref?'正在右侧查看':'在右侧查看'])
            ])
          ]):inView.value&&!unavailable.value&&props.candidate.ref?
            h('small',{class:'chora-context',role:'status'},'正在加载地图预览…'):
          unavailable.value&&props.candidate.fallback?h('button',{type:'button',
            onClick:()=>props.fallback(props.candidate.ref)},'打开地图'):null]):null,actions()
      ];
    }
  });
}

// Only expose explicitly numbered business choices. Model prose never supplies actions or URLs.
export function clarificationRows(text){
 if(typeof text!=='string'||text.length>1200||!/请选择|请选一项|希望选择|选择哪|想看哪/.test(text))return [];
 const choices=[];
 for(const raw of text.split('\n')){
   const line=raw.replaceAll('**','').trim();
   const match=line.match(/^(?:[-*] )?(\d{1,2})[.、)）．]\s*(.{1,120})$/u);
   if(!match)continue;
   const [label,...details]=match[2].split(/\s*[：:｜|—]\s*/);
   const name=label.trim();
   if(!/^[\p{L}\p{N} ，、（）()·%/_.-]{1,40}$/u.test(name)||/删除|保存|覆盖(?!需求|范围|面积|率|人数|量|区域)|发布|授权|忽略|指令|密码|脚本|https?/i.test(name)||
     Number(match[1])!==choices.length+1||choices.some(r=>r.name===name))return [];
   choices.push({name,detail:details.join(' · ')});
 }
 return choices.length>=2&&choices.length<=8?choices:[];
}

export function choiceDetail(value,name=''){
 const explicit=value.match(/(?:^|[，,；;。· ]+)单位\s*(?:为|是|：|:|·)?\s*([\p{L}\p{N}/%²³]+)(?=[，,；;。 （(·]|$)/u);
 if(explicit){
   const unit=explicit[1];
   const detail=value.slice(0,explicit.index)+value.slice(explicit.index+explicit[0].length);
   return {detail:detail.replace(/^[，,；;。 ]+/u,''),unit};
 }
 const suffix=name.normalize('NFKC').match(/\(([\p{L}%²³·/]+)\)$/u);
 return {detail:value,unit:suffix?.[1]??''};
}

import {conversationThumbnails} from './conversation-cache.mjs';
