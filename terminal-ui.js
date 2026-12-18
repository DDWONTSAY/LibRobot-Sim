'use strict';
const examples=[document.getElementById('commandText').value,'腰部转向 25 度 + 颈部俯仰 15 度，双臂前举 65 度，保持 2 秒，站立','右膝 60 度，保持 2 秒，站立','下蹲，保持 1 秒，站立','前进 3 步每步 12 厘米，右手挥手'];
let drafted=[],draftError='',lastFrame='',lastPose='';
function foldLog(fold){
  document.querySelector('.log').classList.toggle('folded',fold);
  $('toggleLog').textContent=fold?'展开':'收起';
  $('toggleLog').setAttribute('aria-expanded',!fold);
  $('toggleLog').setAttribute('aria-label',(fold?'展开':'收起')+'反馈与日志');
}
function showFeedback(on){
  $('sensing').hidden=true;$('senseTab').setAttribute('aria-pressed',false);
  $('monitor').hidden=!on;$('history').hidden=on;$('clear').hidden=on;
  $('monitorTab').setAttribute('aria-pressed',on);$('historyTab').setAttribute('aria-pressed',!on);
  if(on)feedback();
}
function panel(on){
  $('commandPanel').hidden=!on;document.querySelector('.details').hidden=on;
  $('commandTab').setAttribute('aria-pressed',on);$('jointTab').setAttribute('aria-pressed',!on);
  showFeedback(on);
  if(on)previewCommands();
  render();
}
function previewCommands(){
  const text=$('commandText').value;
  try{
    drafted=terminal.active?terminal.steps:terminal.preview(text,$('compensate').checked);
    draftError='';
  }catch(e){drafted=[];draftError=e.message}
  const bad=drafted.findIndex(s=>s.balance.invalid||s.balance.minimum<=0);
  const adjusted=drafted.filter(s=>s.original).length;
  const risk=drafted[bad]?.balance;
  const warnings=[];
  if(risk?.minimum<0)warnings.push('投影越界');
  if(risk?.minimum===0)warnings.push('投影临界');
  if(risk?.invalid)warnings.push('接触不足');
  const walking=drafted.filter(s=>s.gait);
  const count=walking.filter(s=>s.gait.swing!=null&&!s.title.includes('收步')&&s.base.yaw===s.end.yaw).length;
  const distance=walking.reduce((d,s)=>d+(s.gait.last?Math.hypot(s.gait.to[0],s.gait.to[2]):0),0);
  const duration=walking.reduce((d,s)=>d+s.gait.duration,0);
  const interaction=drafted.find(s=>s.handling?.event);
  $('walkPlan').hidden=!walking.length&&!interaction;
  $('walkPlan').textContent=(distance?'移动 '+count+' 步　'+Math.round(distance*100)+' cm　':'原地转身　')+'约 '+duration.toFixed(1)+' s';
  if(interaction){
    const h=interaction.handling;
    $('walkPlan').textContent=Handling.hands[h.hand]+' · '+h.name+'　移动 '+Math.round(distance*100)+' cm　步行约 '+duration.toFixed(1)+' s';
  }
  const hint=$('forecast');
  hint.classList.toggle('warning',bad!==-1);
  hint.textContent=draftError?'等待有效指令':bad!==-1?
    '第 '+(bad+1)+(walking.length?' 段 · ':' 步 · ')+warnings.join(' / '):
    (adjusted?'已补偿 '+adjusted+' 步 · ':walking.length?'步态预检 · ':'预检 · ')+'最小余量 '+(1000*Math.min(...drafted.map(s=>s.balance.minimum))).toFixed(1)+' mm';
  $('compileHint').textContent=draftError||drafted.length+(walking.length?' 段 · ':' 步 · ')+new Set(drafted.flatMap(s=>s.commands.map(c=>c.id))).size+' 个轴　Ctrl + Enter';
  $('compileHint').classList.toggle('invalid',!!draftError);
  [...$('phrases').children].forEach((b,i)=>b.setAttribute('aria-pressed',examples[i]===text));
  $('steps').replaceChildren(...drafted.map((s,i)=>{
    const n=document.createElement('span');
    const num=document.createElement('b');
    num.textContent=String(i+1).padStart(2,'0');
    n.append(num,s.title+(s.original?' *':''));
    if(s.original)n.dataset.compensated='true';
    n.title=(s.gait?s.gait.duration.toFixed(2)+' s · 预计最小余量 '+(s.balance.minimum*1000).toFixed(1)+' mm · ':'')+s.commands.map(c=>Robot.axes[c.id].name+' '+format(c.value)+'°').join('、')||s.title;
    return n;
  }));
  lastFrame='';updateTerminal();if(terminal.world)render();
}
function feedback(){
  if($('monitor').hidden)return;
  const list=terminal.active?terminal.current.commands.map(c=>c.id):[];
  const order=[...list,...Robot.axes.slice(1).map(n=>n.id).filter(i=>!list.includes(i))];
  const body=$('telemetry');
  if(lastPose!==order.join()){
    lastPose=order.join();body.replaceChildren();
    for(const id of order){
      const row=body.insertRow();
      row.title=route(id).map(i=>nodes[i].name).join(' → ');
      const code=document.createElement('span');code.textContent=Robot.axes[id].code;
      row.insertCell().append(code,Robot.axes[id].name);
      for(let i=0;i<3;i++)row.insertCell();
    }
    $('monitor').scrollTop=0;
  }
  for(const [i,id] of order.entries()){
    const tr=body.rows[i],goal=center.target[id],actual=center.actual[id];
    tr.classList.toggle('live',Math.abs(goal-actual)>1e-8);
    [goal,actual,goal-actual].forEach((v,j)=>{
      const cell=tr.cells[j+1],text=format(v).toFixed(1);
      if(cell.textContent!==text)cell.textContent=text;
    });
  }
}
function updateTerminal(){
  MissionUI.refresh();
  const state=terminal.state,current=terminal.current,active=terminal.active;
  const same=$('commandText').value===terminal.text&&terminal.world===terminal.taskWorld&&
    (!terminal.world||terminal.taskScene===terminal.layout.layout);
  const key=state+'-'+terminal.index+'-'+same;
  if(key!==lastFrame){
    lastFrame=key;
    $('execute').disabled=active||!!draftError;$('halt').disabled=!active;
    $('saveTrace').disabled=!current;
    $('saveTrace').title=current?'导出最近一次执行记录':'执行后可导出记录';
    $('commandText').readOnly=active;
    $('compensate').disabled=active;
    for(const b of $('phrases').children)b.disabled=active;
    const labels={collision:'托架干涉，已停止',contact:'接触未通过，已停止',idle:'等待指令',running:'执行中',paused:'已暂停',done:'已完成',stopped:'已中断',fault:'反馈超时，已停止'};
    $('execState').textContent=same?labels[state]+(active?' · '+current.title:''):'等待指令';
    $('execState').classList.toggle('invalid',(state==='fault'||state==='contact'||state==='collision')&&same);
    const done=same?(state==='done'?terminal.steps.length:Math.max(0,terminal.index)):0;
    const progress=$('queueProgress');
    progress.hidden=!same||!terminal.steps.length;
    progress.max=terminal.steps.length||1;
    progress.value=done;
    $('queueCount').textContent=draftError?'待修改':progress.hidden?'预览 · '+drafted.length+' 步':'到位 '+done+' / '+terminal.steps.length;
    [...$('steps').children].forEach((n,i)=>{
      n.className=!same?'':i<terminal.index||state==='done'?'complete':i===terminal.index&&active?'current':'';
      if(n.className==='current'){
        n.setAttribute('aria-current','step');
        const list=$('steps'),y=n.offsetTop-list.offsetTop;
        if(y<list.scrollTop||y+n.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=y;
      }else n.removeAttribute('aria-current');
    });
  }
  $('execProgress').textContent=same?(terminal.index+1)+' / '+terminal.steps.length+' · '+terminal.time.toFixed(1)+' s':'';
  feedback();
}
function interrupt(message){
  const wasActive=terminal.active;
  MissionUI.interrupt(message);
  if(!wasActive)return;
  terminal.stop();pending=null;
  log(message+' · 第 '+(terminal.index+1)+' 步停止','中断');
  sync();
}
function announce(){
  const s=terminal.current;
  log((terminal.index+1)+'/'+terminal.steps.length+' '+s.title+' · '+(s.hold?'保持姿态':s.commands.length+' 个轴目标'),'指令');
}
function execute(text,action='',label='动作序列'){
  try{BodyControl.compile(text,terminal.position,terminal.world,terminal.layout,terminal.parts)}
  catch(e){log(e.message,'中断');previewCommands();return}
  interrupt('新任务接管');
  const teaching=TeachingUI.provenance(text);
  terminal.start(text,$('compensate').checked);terminal.teaching=teaching;center.action=action;
  pending=label+'完成';signal=null;
  $('commandText').value=text;previewCommands();announce();
  if(selected)setTarget(Math.round(center.target[axis]));
  sync();render();
}
function initCommands(){
  $('jointTab').onclick=()=>{
    const ids=detailJoints[detailView()];
    if(ids)select(ids[1]);
    else panel(false);
  };
  $('commandTab').onclick=()=>{select(0,false);panel(true)};
  $('toggleLog').onclick=()=>foldLog($('toggleLog').getAttribute('aria-expanded')==='true');
  $('historyTab').onclick=()=>{foldLog(false);showFeedback(false)};
  $('monitorTab').onclick=()=>{foldLog(false);showFeedback(true)};
  $('senseTab').addEventListener('click',()=>foldLog(false));
  $('syntax').onclick=openGuide;
  $('commandText').oninput=previewCommands;
  $('compensate').onchange=previewCommands;
  $('commandText').onkeydown=e=>{if(e.ctrlKey&&e.key==='Enter'){e.preventDefault();$('execute').click()}};
  [...$('phrases').children].forEach((b,i)=>b.onclick=()=>{$('commandText').value=examples[i];previewCommands()});
  $('execute').onclick=()=>execute($('commandText').value);
  $('halt').onclick=()=>{interrupt('用户停止');if(selected)setTarget(Math.round(center.target[axis]));render()};
  $('saveTrace').onclick=()=>exportState(true);
}
