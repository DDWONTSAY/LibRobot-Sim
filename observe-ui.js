'use strict';
const $=id=>document.getElementById(id),video=$('video'),view=$('view'),ctx=view.getContext('2d');
const tiny=document.createElement('canvas');tiny.width=240;tiny.height=135;
const sample=tiny.getContext('2d',{willReadFrequently:true});
const names=['左区','右区','出料区'],colors=['#63c6ff','#f7ae57','#59e0b3'];
let mode='demo',status='ready',boxes=Observe.regions(),selected=0,session=null,base=null,url='',stream=null,drag=null;
let reference=null;
let demoTime=0,started=0,prev=-1,stamp=0,serial=0,dirty=false,job='';
const active=()=>status==='run'||status==='pause';
const now=()=>mode==='demo'?demoTime:video.currentTime;
const sec=n=>n==null?'—':Number(n.toFixed(3))+' s';
function msg(s,error=false){$('message').textContent=s;$('message').classList.toggle('error',error)}
function standard(){
  const val=$('reference').valueAsNumber,mod=$('unit').value==='mod';
  if(!(val>0&&val<=1e7)||mod&&!Number.isInteger(val))return null;
  return Math.round(val*(mod?Mod.ms:1000))/1000;
}
function ref(){
  const v=standard();
  $('refNote').textContent=(job?job+' · ':'')+(v?'标准 '+sec(v)+' · 1 MOD = 0.129 秒':$('reference').value?'请输入正秒数或正整数 MOD':'可填总 MOD，或从工业作业带入标准。');
  renderStats();
}
try{
  const a=JSON.parse(sessionStorage.getItem('librobot-reference'));
  if(location.hash==='#plan'&&a){
    sessionStorage.removeItem('librobot-reference');
    for(const z of a.plan?.design?.zones||[])$('zoneOptions').append(new Option([z.name,z.code].filter(Boolean).join(' · '),z.id));
    reference=a;job=a.name;$('reference').value=a.mod||a.duration;$('unit').value=a.mod?'mod':'s'}
}catch{}
for(const id of ['reference','unit'])$(id).oninput=()=>{job='';$('toIE').hidden=true;ref()};
function drawDemo(t){
  const g=ctx;
  function box(x,y,w,h,c,r=8){
    g.fillStyle=c;g.beginPath();g.roundRect(x,y,w,h,r);g.fill();
  }
  function label(x,y,s,c='#a9c2d6',sz=13){g.fillStyle=c;g.font='bold '+sz+'px Segoe UI';g.fillText(s,x,y)}
  box(0,0,960,540,'#101825',0);
  for(let x=0;x<960;x+=40)for(let y=0;y<540;y+=40)box(x,y,39,39,'#182636',0);
  box(20,16,920,506,'#273a4b',20);box(25,21,910,496,'#1b2a38',17);
  for(const x of [45,901])for(const y of [41,481]){box(x,y,13,13,'#526777',8);box(x+3,y+5,7,3,'#132532')}
  label(81,69,'LR   /   ASSEMBLY CELL     01','#bfd4e6',17);label(751,69,'SYNTHETIC    10 Hz');
  box(70,88,820,13,'#526979');box(70,105,820,6,'#354757');
  for(const x of [82,677]){
    const color=x===82?'#338eda':'#ea8e31';
    box(x,142,201,245,'#455c6d');box(x+6,148,189,233,'#0f1c2c');
    for(let i=0;i<3;i++)for(let j=0;j<4;j++){
      const u=x+18+i*57,v=165+j*52;
      box(u,v,49,43,'#071420');box(u+2,v,45,38,color);box(u+12,v+9,25,20,'#233444');
      box(u+15,v+11,19,15,'#172837');
    }
  }
  box(372,120,216,390,'#52687a');box(384,120,192,390,'#0e1621');
  for(let j=0;j<13;j++){box(391,128+j*29,178,23,'#253746',3);box(391,128+j*29,178,2,'#364b5d',0)}
  label(148,426,'BIN    L');label(746,426,'BIN    R');label(420,156,'OUTFEED   ↓');
  const u=t%4;
  for(const i of [0,1]){
    const v=u-(i ? .88 : .42);
    if(v<0||v>1.56)continue;
    const x=i?703:105;
    box(x+36,94,77,168,'#8ca2af');box(x,193,154,130,'#ccd9e0',15);
    box(x+22,218,110,76,'#546c80');box(x+42,233,70,44,'#a8bdcf');
  }
  if(u>=2.5&&u<3.5){
    box(404,317,152,114,'#7de1bf');box(414,327,132,94,'#257b70');
    box(429,343,42,58,'#338eda');box(487,343,42,58,'#ea8e31');
  }
}
function resize(){
  const ratio=view.width/view.height;
  $('image').style.maxWidth=Math.max(120,Math.round(Math.min(560,innerHeight*.55)*ratio))+'px';
}
function draw(){
  if(mode==='demo')drawDemo(demoTime);
  else if(video.readyState>=2)ctx.drawImage(video,0,0,view.width,view.height);
  $('clock').textContent=sec(now());
  if(mode==='file'){
    if(!Number.isFinite(video.duration))$('seek').max=Math.max(1,now());
    $('seek').value=now();
  }
}
function pixels(){
  // A decoder may briefly supply a transparent frame. Never reuse the previous source.
  sample.clearRect(0,0,240,135);
  sample.drawImage(mode==='demo'?view:video,0,0,240,135);
  const data=sample.getImageData(0,0,240,135).data;
  return data[3]?data:null;
}
const slots=names.map((name,i)=>{
  const btn=document.createElement('button'),area=document.createElement('div');
  btn.style.setProperty('--color',colors[i]);area.style.setProperty('--color',colors[i]);
  area.className='region';area.innerHTML='<b>'+name+'</b>';btn.innerHTML=name+'<b></b>';
  btn.onclick=()=>{selected=i;paint()};$('areas').append(area);$('regions').append(btn);return {btn,area};
});
function paint(){
  slots.forEach(({btn,area},i)=>{
    const r=boxes[i],s=session;
    Object.assign(area.style,{left:r.x*100+'%',top:r.y*100+'%',width:r.w*100+'%',height:r.h*100+'%'});
    area.classList.toggle('on',!!(s?.mask&(1<<i)));
    btn.setAttribute('aria-pressed',i===selected);
    btn.lastChild.textContent=s?Math.round(s.scores[i]*100)+'% · '+s.events[i]+' 次':'待采样';
  });
}
function point(e){
  const r=$('areas').getBoundingClientRect(),clamp=n=>Math.max(0,Math.min(1,n));
  return [clamp((e.clientX-r.left)/r.width),clamp((e.clientY-r.top)/r.height)];
}
$('areas').onpointerdown=e=>{
  if(active()||status==='loading'||e.button!==0)return;
  drag={start:point(e),old:boxes[selected]};$('areas').setPointerCapture(e.pointerId);
};
$('areas').onpointermove=e=>{
  if(!drag)return;
  const [x,y]=point(e),[a,b]=drag.start;
  boxes[selected]={x:Math.min(a,x),y:Math.min(b,y),w:Math.abs(x-a),h:Math.abs(y-b)};paint();
};
$('areas').onlostpointercapture=()=>{
  if(!drag)return;
  try{Observe.validate(boxes);msg('区域已更新，下次分析生效。')}
  catch(e){boxes[selected]=drag.old;msg(e.message,true)}
  drag=null;paint();
};
$('restore').onclick=()=>{boxes=Observe.regions();paint()};
$('threshold').oninput=()=>{
  $('percent').textContent=$('threshold').value+'%';
  $('threshold').style.setProperty('--val',($('threshold').value-2)/78*100+'%');
};
function buttons(){
  const busy=active(),loading=status==='loading',waiting=loading||status==='opening'||status==='off';
  $('status').textContent=({ready:'预览',run:'分析中',pause:'暂停',done:'已结束',loading:'载入模型',opening:'连接中',off:'未连接'})[status];
  $('start').disabled=busy||waiting;$('start').textContent=session?'重新分析':'开始分析';
  $('pause').disabled=$('finish').disabled=!busy;$('pause').textContent=status==='pause'?'继续':'暂停';
  $('mark').disabled=!session||waiting||(!busy&&mode!=='file');
  for(const id of ['threshold','trigger','restore','loadConfig','demo','openFile','connect','devices','track'])$(id).disabled=busy||loading||status==='opening';
  PoseUI.fields.forEach(f=>f.disabled=busy||loading);
  $('toTeach').hidden=status!=='done'||$('interactions').hidden;
  $('toIE').hidden=status!=='done'||!job||!reference?.plan;
  $('seek').hidden=mode!=='file';$('seek').disabled=busy||waiting;
  $('disconnect').hidden=mode!=='camera'||(!stream&&status!=='opening');
  $('devices').hidden=!stream;
  $('json').disabled=$('csv').disabled=!session||loading;
}
function statsTable(){
  const markers=$('markers'),list=session?.markers||[];
  markers.replaceChildren();
  for(const m of list.slice(-300).reverse()){
    const row=document.createElement('label'),input=document.createElement('input');
    input.type='checkbox';input.checked=m.enabled;input.onchange=()=>{m.enabled=input.checked;dirty=true;renderStats()};
    row.append(input,m.source);
    const b=document.createElement('button');b.textContent=sec(m.time);b.disabled=mode!=='file'||active();
    b.onclick=e=>{e.preventDefault();video.currentTime=m.time};row.append(b);markers.append(row);
  }
}
function renderStats(){
  PoseUI.update();
  const s=session?.summary(standard());
  for(const [id,val] of Object.entries({elapsed:s?.total.seconds,mean:s?.mean,delta:s?.delta,overlap:s?.total.both,quiet:s?.total.quiet}))$(id).textContent=sec(val);
  $('count').textContent=s?.cycles.length||0;
  $('cycles').replaceChildren();
  for(const [i,c] of (s?.cycles||[]).entries()){
    if(i<s.cycles.length-150)continue;
    const row=$('cycles').insertRow();
    for(const val of [i+1,c.start+' – '+c.end,c.seconds,c.left,c.right,c.output,c.both,c.delta??'—'])row.insertCell().textContent=val;
  }
  $('hint').textContent='相邻有效标记组成候选周期。取消勾选可排除误触发。'+(session?.segment?'采样断点 '+session.segment+' 处，未跨断点计时。':'')+
    (session?.markers.length>150?'仅显示最近 150 个周期及 300 个标记，导出含全部数据。':'');
}
function capture(t){
  if(status!=='run'||!Number.isFinite(t)||t-prev<.095)return;
  const frame=pixels();if(!frame)return;
  prev=t;draw();base??=frame;
  const n=session.markers.length;
  session.sample(t,session.boxes.map(r=>Observe.difference(base,frame,240,r)));
  PoseUI.feed(t,session.segment);
  if(session.markers.length!==n)statsTable();
  paint();dirty=true;
  if(t-stamp>.3||n!==session.markers.length){renderStats();stamp=t}
}
// Use the presentation timestamp of the decoded video frame when available.
function decoded(_,meta){
  if(mode!=='demo'&&status==='run')capture(meta.mediaTime);
  video.requestVideoFrameCallback(decoded);
}
video.requestVideoFrameCallback?.(decoded);
function loop(){
  if(status==='run'){
    if(mode==='demo')demoTime=(performance.now()-started)/1000;
    if(mode==='demo'||(!video.requestVideoFrameCallback&&video.readyState>=2))capture(now());
  }else if(mode==='camera'&&stream&&status!=='opening')draw();
  requestAnimationFrame(loop);
}
function reset(){
  PoseUI.reset();
  session=null;dirty=false;base=null;status='ready';prev=stamp=-1;
  paint();renderStats();statsTable();buttons();
}
function discard(){return !dirty||confirm('当前分析记录尚未保存。继续会清空记录，是否继续？')}
function release(){
  serial++;
  if(stream)for(const track of stream.getTracks())track.stop();
  stream=null;sample.clearRect(0,0,240,135);ctx.clearRect(0,0,view.width,view.height);video.pause();video.srcObject=null;video.removeAttribute('src');video.load();
  if(url)URL.revokeObjectURL(url);url='';
}
function finish(reason){
  if(mode==='camera')release();else video.pause();
  status=session?'done':'off';base=null;PoseUI.finish();
  buttons();renderStats();statsTable();
  if(mode==='camera')$('start').disabled=true;
  msg(reason||'分析已结束，可复核标记并导出记录。');
}
$('start').onclick=async()=>{
  if(!discard()||drag||status==='loading')return;
  const token=serial;
  if(mode==='file'&&(video.ended||now()>=video.duration-.03)){video.currentTime=0;await new Promise(resolve=>video.addEventListener('seeked',resolve,{once:true}))}
  if(token!==serial||active())return;
  if(mode!=='demo'&&(video.readyState<2||video.seeking))return msg('请等画面加载完成。',true);
  reset();session=new Observe.Study(boxes,+$('threshold').value/100,+$('trigger').value);
  if($('track').checked){
    status='loading';buttons();msg('正在准备骨架与轨迹分析…');
    await PoseUI.enable(session.boxes);
    if(token!==serial||status!=='loading')return;
  }
  if(mode==='demo'){started=performance.now();demoTime=0}
  status='run';buttons();capture(now());msg('按区域变化采样中，可手动标记每轮的同一动作。');
  if(mode==='file')try{await video.play()}catch{finish('播放失败，请换用本机可解码的录像。')}
};
$('pause').onclick=async()=>{
  if(status==='run'){
    status='pause';if(mode==='file')video.pause();else if(mode==='camera')PoseUI.clear();
    msg(mode==='camera'?'采样暂停，设备仍在预览。继续时将分段。':'已暂停，继续后使用原时间轴。');
  }else{
    if(mode==='demo')started=performance.now()-demoTime*1000;
    if(mode==='camera')session.breakNext=true;
    status='run';msg('继续分析。');
    if(mode==='file')try{await video.play()}catch{finish('播放失败。')}
  }
  buttons();
};
$('finish').onclick=()=>finish();
$('disconnect').onclick=()=>finish('已断开设备，当前记录保留。');
$('mark').onclick=()=>{
  if(session?.mark(status==='done'?now():session.last)){dirty=true;statsTable();renderStats();msg('已添加人工标记。')}
  else msg('标记过近或超出采样范围。',true);
};
$('demo').onclick=()=>{
  if(!discard())return;release();mode='demo';demoTime=0;view.width=960;view.height=540;resize();draw();reset();
  $('source').textContent='示例工位';msg('示例每 4 秒运行一轮。');
};
$('openFile').onclick=()=>$('file').click();
$('file').onchange=e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file||!discard())return;
  release();mode='file';reset();status='opening';buttons();
  $('source').textContent='本地录像 · '+file.name;url=URL.createObjectURL(file);video.src=url;
};
video.onloadeddata=()=>{
  if(status!=='opening'||mode==='demo'||!video.videoWidth)return;
  view.width=Math.min(1280,video.videoWidth);view.height=Math.round(view.width*video.videoHeight/video.videoWidth);
  if(mode==='file')$('seek').max=Number.isFinite(video.duration)?video.duration:1;
  sample.clearRect(0,0,240,135);
  status='ready';resize();draw();buttons();
  msg(mode==='file'?'拖动时间轴选择基准帧，再开始分析。':'设备预览中。请固定机位，在工位处于基准状态时开始分析。');
};
video.ondurationchange=()=>{if(mode==='file'&&Number.isFinite(video.duration))$('seek').max=video.duration};
video.onseeked=()=>{if(mode==='file'){draw();PoseUI.seek(now())}};
video.onended=()=>{if(mode==='file'&&active()){capture(now());finish('录像分析完成。点击标记时间可回看，拖动时间轴可补标。')}};
video.onerror=()=>{if(mode==='file'&&url){PoseUI.finish();status='off';buttons();msg('录像无法解码，请使用本机支持的 MP4 或 WebM。',true)}};
$('seek').oninput=e=>{if(!active())video.currentTime=+e.target.value};
async function connect(id){
  if(!discard()){
    if(stream)$('devices').value=stream.getVideoTracks()[0].getSettings().deviceId;
    return;
  }
  release();mode='camera';reset();status='opening';buttons();
  const token=serial;
  $('source').textContent='本机采集设备';msg('请在系统提示中选择是否允许视频访问。');
  try{
    const media=await navigator.mediaDevices.getUserMedia({video:id?{deviceId:{exact:id}}:true,audio:false});
    if(token!==serial){media.getTracks().forEach(t=>t.stop());return}
    stream=media;const track=media.getVideoTracks()[0];
    track.onended=()=>{if(token===serial)finish('设备已离线，采样停止。')};
    video.srcObject=stream;await video.play();
    if(token!==serial)return;
    $('source').textContent=track.label||'本机采集设备';
    const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
    if(token!==serial)return;
    $('devices').replaceChildren(...devices.map((d,i)=>new Option(d.label||'视频设备 '+(i+1),d.deviceId)));
    $('devices').value=track.getSettings().deviceId;buttons();
  }catch(e){
    if(token!==serial)return;
    release();status='off';buttons();msg('未能连接视频设备，请检查设备、系统授权或改用录像。'+e.name,true);
  }
}
$('connect').onclick=()=>connect();$('devices').onchange=e=>connect(e.target.value);
window.addEventListener('pagehide',()=>{PoseUI.halt();if(mode==='camera')finish('设备已断开。');else release()});
window.addEventListener('pageshow',e=>{if(e.persisted&&mode==='file'){status='off';buttons();msg('请重新打开录像。')}});
window.addEventListener('resize',resize);
function save(name,text,type='application/json'){
  const a=document.createElement('a');a.download='librobot-'+name;a.href=URL.createObjectURL(new Blob([text],{type}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
$('saveConfig').onclick=()=>save('regions.json',JSON.stringify({regions:boxes,labels:PoseUI.labels(),threshold:+$('threshold').value,trigger:+$('trigger').value},null,2));
$('loadConfig').onclick=()=>$('configFile').click();
$('configFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    if(file.size>16384)throw Error();
    const cfg=JSON.parse(await file.text());if(active()||status==='loading')return;
    const check=new Observe.Study(cfg.regions,cfg.threshold/100,cfg.trigger);
    if(!Number.isInteger(cfg.threshold)||cfg.threshold>80||!Number.isInteger(cfg.trigger))throw Error();
    if(cfg.labels&&(!Array.isArray(cfg.labels)||cfg.labels.length!==3||!cfg.labels.every(s=>typeof s==='string'&&s.length<=32)))throw Error();
    PoseUI.fields.forEach((f,i)=>f.value=cfg.labels?.[i]||'');
    boxes=check.boxes;$('threshold').value=cfg.threshold;$('trigger').value=cfg.trigger;$('threshold').oninput();paint();msg('区域方案已载入。');
  }catch{msg('区域方案无效，请选择本页导出的区域 JSON。',true)}
};
$('csv').onclick=()=>save('cycles.csv',Observe.csv(session.report(standard())),'text/csv;charset=utf-8');
function observationReport(){
  return {...session.report(standard()),source:mode,referenceJob:job,referenceRevision:job?reference?.revision:null,
    referenceMod:$('unit').value==='mod'&&standard()?+$('reference').value:null,pose:PoseUI.report()};
}
$('json').onclick=()=>{save('observation.json',JSON.stringify(observationReport(),null,2));dirty=false};
$('toTeach').onclick=()=>{
  if(status!=='done')return;
  const {format,unit,source,referenceJob,referenceRevision,regions,cycles,pose}=observationReport();
  if(!pose?.visits.some(v=>v.enabled!==false))return msg('没有已计入的进区记录，请检查复核结果。',true);
  if(!confirm('将切换到微型世界，带入进区事件'+(pose.wrists?'和已勾选的双腕坐标':'')+'。如需保留完整现场数据，请先导出记录。继续吗？'))return;
  try{
    sessionStorage.setItem('librobot-teach',JSON.stringify({format,unit,source,referenceJob,referenceRevision,regions,cycles,pose}));
    location.href='index.html#teach';
  }catch{msg('记录太大或会话存储不可用。请导出记录，从微型世界的视觉示教导入。',true)}
};
$('toIE').onclick=()=>{
  if(!job||!reference?.plan||status!=='done')return;
  try{
    const summary=Wrist.compare(observationReport(),reference);
    if(!confirm('送回原作业的 IE 分析页，只带入统计摘要。需要保留明细时请先导出记录。继续吗？'))return;
    sessionStorage.setItem('librobot-field',JSON.stringify({summary,plan:reference.plan}));
    location.href='workcell.html#field';
  }catch(e){msg(e.message,true)}
};
for(const link of document.querySelectorAll('header a'))link.onclick=discard;
$('threshold').oninput();resize();draw();reset();ref();loop();
