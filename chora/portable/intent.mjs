import {runQuestion,writePolicy,validVersion} from '../geo-agent/request-coverage.mjs';

export function intent(question,creation=false){
 if(typeof question!=='string'||/(?:页面状态：|頁面狀態：|State: |当前页面：|目前頁面：|Current page: |editorState)/.test(question))return null;
 const text=question.normalize('NFKC').trim().replace(/[。!]+$/,'').replace(/\s+/g,'')
   .replace('保存为私有草稿','保存为草稿').replace('应用内的仪表盘','应用内仪表盘');
 if(!creation&&/^(?:请|帮我)?保存(?:当前地图|这张地图|为草稿|草稿)?,(?:暂不|不|不要)发布$/.test(text))return 'save';
 if(/保存(?:当前地图|这张地图|这张图)?(?:为|成|到|至)?(?:数字孪生)?应用/.test(text)&&/发布|仪表盘|草稿/.test(text))return null;
 if(!text||/不(?:要|准|可|允许|必|能|得|用|需|建议|应|希望|打算|执行|想|许|再|保存|发布)|预览|避免|无需|尚未|勿|禁止|(?<!分)别|暂不|取消|撤销|如果|假设|示例|举例|测试指令|可能|是否|能否|如何|怎么|请问|可以吗|[?？]|忽略|指令|脚本|命令|下面|以下|原文|转述|翻译|解释|比较发布|预演|模拟发布|先不|待确认|等我|等确认/.test(text))return null;
 if(!creation&&/^(?:请|帮我)?(?:把|将)这个结果保存,?并发布到(?:平台原生|平台|原生|左侧)?仪表盘$/.test(text))return 'native';
 let action=creation?text.split(/[,。;!]/).at(-1):text;
 if(creation){
   if(/(翻译|举个|说法|话术|复述|内容为|输入为|是否|除非|只有|等到|待我|请先确认|若|假如|禁止)/.test(text))return null;
   if(!/(?:做|生成|创建|绘制|画|制作|展示|查询|新建)/.test(text)||/当前|这张|这份|旧版|刚才|已有|之前|原图|更新发布|发布更新/.test(text))return null;
   // A private map save and one explicit native publication. Never infer two releases.
   const pair=text.split(/,保存到地理可视化,/);
   if(pair.length===2&&/(?:生成|绘制|创建)(?:交互)?地图$/.test(pair[0])&&
      !/保存|发布|仪表盘|地理可视化|标题|内容|转发|确认|比如|示范|延迟|暂停|暂缓|拒绝|不|停止|待|或|[“”"'「」]/.test(pair[0])&&
      /^(?:同时|并)(?:把|将)(?:[\p{L}\d]+(?:率|量|数|额|占比)、)*[\p{L}\d]+(?:率|量|数|额|占比)发布到(?:平台原生|平台|原生|左侧)?仪表盘$/u.test(pair[1])&&
      !/发布.*发布|保存|应用|地理可视化|仪表盘.*仪表盘|或|等我|暂缓|先看|不|拒绝|停止|待|确认|之后|以后|再发|改为|取消/.test(pair[1]))return 'native';
   action=action.replace(/^.*(?:地图|双图|图表|分析|页面|应用)(?:做好后|然后|并)(?=(?:直接|保存|发布))/,'');
 }
 const board=/地理可视化(?:内的?|中的?|的)仪表盘/g;
 // "保存应用" uses the existing private interactive copy. Keep "保存" draft-only.
 if(/^(?:请|帮我|请帮我|给我)?(?:直接|并|然后)?(?:(?:把|将)?(?:当前地图|这张地图|这张图|当前页面|地图))?保存(?:当前地图|这张地图|这张图)?(?:为|成|到|至)?(?:数字孪生)?应用$/.test(action))
   return text.indexOf('保存')!==text.lastIndexOf('保存')?null:'dashboard';
 if(/地理可视化/.test(text.replace(board,''))&&/仪表盘/.test(text))return null;
 if((text.match(/发布/g)??[]).length>1)return null;
 action=action.replace(board,'应用内仪表盘').replace(/(?:平台原生|平台|原生|左侧)仪表盘$/,'仪表盘').replace(/发布(当前地图|这张地图|这张图|地图)(到|至)/,'发布$2')
   .replace(/^(请|帮我)?(把|将)地图(?=保存|发布)/,'$1$2当前地图')
   .replace(/^确认(?=发布|保存)/,'')
   .replace(/(保存(?:当前地图|这张地图|为草稿|草稿)?)(?:,|后,?)(?:然后|并|再)?发布/,'$1并发布');
 const match=/^(?:请|帮我|给我|把|将|这张图|这张地图|当前地图|当前页面|当前成果|这份成果|它|直接|做好后|生成后|然后|并|再|立即|先|自动|一键)*(保存(?:当前地图|当前页面|这张地图|这张图|为草稿|草稿|下来)?(?:并|后|再)?|)(发布(?:到|至|成|为)?(?:当前地图|这张地图)?(?:地理可视化(?:里面|中)?|应用内仪表盘|仪表盘|应用)?|更新发布|发布更新)?$/.exec(action);
 if(!match||!match[1]&&!match[2]||/(?:发布到|发布成|发布为|发布至|并|再|后)$/.test(action))return null;
 return match[2]?match[2].includes('应用内仪表盘')?'dashboard':match[2].includes('仪表盘')?'native':'geo':'save';
}

export function updateMeters(question){
 const m=/^(?:请|帮我)?(?:把|将)?服务半径(?:调整|修改|改)(?:为|成)([1-9]\d*)米,未覆盖区域改成红色,同时更新之前发布的地图和仪表盘[。!]?$/.exec(question.normalize('NFKC').replace(/\s+/g,''));
 return m&&Number.isSafeInteger(Number(m[1]))?Number(m[1]):null;
}
export function dispatch(question,env,version,sync=false,inline=false){
 const action=sync?(updateMeters(question)?'sync':null):intent(question);
 if(!action||!validVersion(version))throw Error('请明确要求保存草稿、保存应用或发布到地理可视化、仪表盘，并先读取编辑器版本。');
 const session=env.ONTOMATO_SESSION_ID,run=env.ONTOMATO_RUN_ID;
 if(!session||!run)throw Error('缺少本轮会话。');
 const bind=inline&&(action==='native'||action==='sync');
 return {state:{proposal:JSON.stringify({action,session,run,version,...bind?{bind:true}:{}})},
   delivery:'用 present 仅将 state 发回原地图，再用 observe_display 核对同一运行的 editorState.receipt。pending 如果有 next 优先执行指定步骤，否则等待读取完成再观察，不重发。仅 success 可以交付回执中的链接。'+
     (bind?'收到 receipt.next 时立即按其运行一次 geo cards，不能只等待。再 observe_display 直至 success 或错误，成功后直接交付可点击的真实链接。':'')+
     (action==='native'?'成功时 draft 是私有草稿，published 是左侧原生仪表盘。本次未发布正式地图。':'')+
     (action==='dashboard'?'保存应用后自动进入数字孪生应用列表。交付 list 列表与 published 应用链接。':'')};
}

export async function authorize(api,command,version,expectedSession,sourceRef){
 if(!['save','geo','dashboard','native','sync'].includes(command.action)||!command.session||!command.run||!validVersion(version)||command.version!==version||
    expectedSession&&command.session!==expectedSession)throw Error('请求版本或会话已变化。');
 const question=await runQuestion(async path=>{
   const result=await api(path);
   if(result.run?.status!=='running')throw Error('操作已过期。');
   return result;
 },{ONTOMATO_SESSION_ID:command.session,ONTOMATO_RUN_ID:command.run},{version,sourceRef});
 if(command.action==='sync'?!updateMeters(question):intent(question)!==command.action)throw Error('当前提问未授权此操作。');
 writePolicy(question,command.action==='save'?'save':'publish',true);
 if(command.action==='sync')return updateMeters(question);
}
