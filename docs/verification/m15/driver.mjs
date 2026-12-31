// Local scripted protocol fixture for the PI engine. No inference or outbound calls.
// The only command is a fixed invocation of the installed Skill with synthetic data.
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
const command=`node /skills/chora-spatial/tiles.cjs design '[{"type":"m15site","widgets":[]}]'`;
createServer(async(req,res)=>{
 try{
  if(req.method!=='POST'||req.url!=='/v1/chat/completions'){res.writeHead(404);res.end();return}
  let text='';
  for await(const chunk of req){text+=chunk;if(text.length>2000000)throw Error()}
  const {messages,model,tools}=JSON.parse(text);
  if(model!=='chora15-fixture'||!Array.isArray(messages))throw Error();
  const last=messages.findLastIndex(m=>m.role==='user');
  const accepted=last>=0&&JSON.stringify(messages[last].content).includes('M15验收');
  const replies=messages.slice(last+1).filter(m=>m.role==='tool');
  const enabled=tools?.some(tool=>tool.function?.name==='bash')===true;
  const preloaded=messages.some(m=>JSON.stringify(m.content).includes('/skills/chora-spatial'));
  const call=accepted&&enabled&&preloaded&&!replies.length;
  const done=replies.some(r=>JSON.stringify(r.content).includes('ExploreReady'));
  console.log(JSON.stringify({accepted,enabled,preloaded,call,done}));
  res.writeHead(200,{'Content-Type':'text/event-stream'});
  const id=randomUUID(),created=Math.floor(Date.now()/1000);
  const send=(delta,finish_reason=null)=>res.write('data: '+JSON.stringify({id,created,model,object:'chat.completion.chunk',
    choices:[{index:0,delta,finish_reason}]})+'\n\n');
  send({role:'assistant'});
  if(call)send({tool_calls:[{index:0,id:randomUUID(),type:'function',function:{name:'bash',arguments:JSON.stringify({command})}}]});
  else send({content:done?'M15验收 · 模拟监测站地图已生成。':'M15验收 · 未取得制图工具回执。'});
  send({},call?'tool_calls':'stop');
  res.end('data: [DONE]\n\n');
 }catch{res.writeHead(400);res.end()}
}).listen(8191,'0.0.0.0');
