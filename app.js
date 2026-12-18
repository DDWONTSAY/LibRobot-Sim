'use strict';
const $ = id=>document.getElementById(id);
const icons={
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.4 2.7Q12 12.5 12 14m0 3h.01',
  network:'M9 3h6v6H9zM2 16h6v5H2zM16 16h6v5h-6zM12 9v3m-7 4v-4h14v4',
  person:'M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 15l2-5 3-1 2 1 2-1 3 1 2 5m-10-2v4l-1 5m7-9v4l1 5m-6-5h4',
  branch:'M14 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0M6 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0M22 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0M12 6v5m0 0-7 5m7-5 7 5',
  expand:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  shrink:'M9 4v5H4m11-5v5h5M4 15h5v5m6 0v-5h5',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',
  center:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 2v4m0 12v4M2 12h4m12 0h4M12 12h.01',
  sliders:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  back:'M15 6l-6 6 6 6',next:'M9 6l6 6-6 6',
  send:'M21 3 3 10l8 3 3 8zM11 13 21 3',
  reset:'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  chip:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  download:'M12 3v12m-5-4 5 5 5-5M4 16v5h16v-5',
  terminal:'M3 5l7 7-7 7m10-1h8',
  trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  activity:'M2 12h5l3-9 4 18 3-9h5',
  pause:'M9 5v14m6-14v14',play:'M7 4v16l12-8z',close:'M6 6l12 12M6 18 18 6'
};
for(const [name,limbs] of Object.entries({
  stand:'M5 14l3-6h8l3 6M12 8v6l-3 7m3-7 3 7',
  wave:'M3 5l2 5 4-2h7l3 6M12 8v6l-3 7m3-7 3 7M6 2l1 2',
  stretch:'M2 8h20M12 8v6l-3 7m3-7 3 7',
  squat:'M4 11l4-3h8l4 3M12 8v6l-7 1 3 6m4-7 7 1-3 6'
})) icons[name]='M14 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0'+limbs;
const icon = name=>'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(name==='pause'?3:1.75)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon));

const {nodes,route,Center,pose} = Robot;
const center=new Center();
const terminal=new BodyControl.Terminal(center);
const presets=[...document.querySelectorAll('[data-action]')];
const rig=new Kinematics.Rig();
const viewer=BodyView($('machine'),rig);
let spatial=!!viewer,axis=6,stability;
let selected=6, body=true, zoom=1, panX=0, panY=0, drag=null, signal=null, pending=null;
let elapsed=0;
const scene=$('scene');
let cameraMove=null,adjustPart=false;
const tags={}, dots=[];
const pad = n=>String(n).padStart(2,'0');
const clockText = s=>[Math.floor(s/3600),Math.floor(s/60)%60,Math.floor(s%60)].map(pad).join(':');
const format = n=>Math.round(n*10)/10;
function log(text,type='系统') {
  const list=$('history');
  list.querySelector('.empty')?.remove();
  const now = new Date();
  const item = document.createElement('li');
  item.className=['反馈','连接'].includes(type)?'success':['指令','选中'].includes(type)?'command':'';
  item.innerHTML='<time>'+[now.getHours(),now.getMinutes(),now.getSeconds()].map(pad).join(':')+'</time><b>'+type+'</b>';
  item.append(document.createTextNode(text));
  list.prepend(item);list.scrollTop=0;
  if (list.children.length>100) list.lastChild.remove();
}
for (const n of nodes) {
  function make(cls) {
    const btn=document.createElement('button');
    btn.className=cls;
    btn.title=n.name+' · '+n.code;
    btn.setAttribute('aria-label',n.name);
    btn.onclick=()=>select(n.id);
    $('joints').append(btn);
    return btn;
  }
  if(n.id===0 || n.id>=5) {
    const tag=make('tag'+(!n.id?' head':''));
    tag.tabIndex=-1;
    tag.setAttribute('aria-hidden','true');
    tags[n.id]=tag;
  }
  const btn=make(n.id?'joint':'core');
  if(!n.id) btn.innerHTML=icon('chip');
  dots.push(btn);
}
function gaugeSetup(n) {
  const point=(v,r)=>[140-Math.cos(v*Math.PI)*r,125-Math.sin(v*Math.PI)*r].join(',');
  let marks='';
  for(let i=0;i<=50;i++)
    marks+='<path d="M'+point(i/50,96)+' L'+point(i/50,i%5?91:85)+'" stroke="'+(i%5?'#525b68':'#8994a3')+'" stroke-width="1.4"/>';
  const arc='d="M30 125A110 110 0 0 1 250 125" fill="none" stroke-width="10" stroke-linecap="round"';
  $('meter').innerHTML='<path '+arc+' stroke="var(--line)"/><path '+arc+' stroke="#ff773e" pathLength="100" id="level"/>'+marks+
    '<g font-family="Consolas, monospace" font-size="13" text-anchor="middle" fill="var(--muted)"><text x="32" y="147">'+n.min+'°</text><text x="250" y="147">'+n.max+'°</text></g>';
}
function readout() {
  if(!selected) {
    $('motion').textContent=center.paused?'暂停':(center.moving||terminal.active&&terminal.current.gait)?'运动中':'静止';
    return;
  }
  const n=Robot.axes[axis], v=center.actual[axis];
  $('angle').textContent=v.toFixed(1);
  const value=100*(v-n.min)/(n.max-n.min);
  $('level').setAttribute('stroke-dasharray',value+' 101');
  $('level').style.opacity=value>0?1:0;
}
function setTarget(v) {
  $('target').value=v;
  $('number').value=$('target').value;
  updateTrack();
}
function updateTrack() {
  const n=Robot.axes[axis];
  $('target').style.setProperty('--val',100*($('target').valueAsNumber-n.min)/(n.max-n.min)+'%');
  $('partRange').min=n.min;$('partRange').max=n.max;
  $('partRange').value=$('target').value;
  $('partRange').style.setProperty('--val',$('target').style.getPropertyValue('--val'));
  $('partAngle').textContent=$('target').value+'°';
  $('partAxis').textContent=n.name;
}
function setupAxis(id){
  axis=id;
  const n=Robot.axes[id];
  $('code').textContent=n.code;
  for(const input of [$('target'),$('number')]){
    input.min=n.min;input.max=n.max;
  }
  gaugeSetup(n);setTarget(Math.round(center.target[id]));readout();
}
$('axis').onchange=()=>{setupAxis(+$('axis').value);render()};
function select(id, record=true) {
  adjustPart=false;
  selected=id;axis=id;
  if(record)panel(false);
  const n=nodes[id];
  $('name').textContent=n.name+(id>=5?'关节':'');
  $('code').textContent=n.code;
  $('cpu').hidden=!!id;
  $('joint-info').hidden=!id;
  if(id){
    const options=Robot.axes.filter(a=>a.joint===id);
    $('axis').replaceChildren(...options.map(a=>new Option(a.code+'　'+a.name+(a.id===id?' · 主轴':''),a.id)));
    $('axis').hidden=options.length===1;
    setupAxis(id);
  }
  dots.forEach((dot,i)=>{
    dot.classList.toggle('active',i===id);
    dot.setAttribute('aria-pressed',i===id);
  });
  if(record) log(n.name+' · '+n.code,'选中');
  readout();render();
}
const detailJoints=[null,[5,6,7],[8,9,10],[2,3,4],[11,12,13,14,15,16],[0,1]];
const neckAxes=[...$('neckAxes').querySelectorAll('button')];
for(const button of neckAxes)button.onclick=()=>{
  select(1);
  $('axis').value=button.dataset.neck;
  $('axis').dispatchEvent(new Event('change'));
  $('axis').focus({preventScroll:true});
};
const detailView=()=>spatial&&!terminal.world?Number($('armView').value):0;
function legOverlay(state,w,h){
  let marks='';
  for(const [i,name] of ['right','left'].entries()){
    const support=$(name+'Support'),corners=state.corners[i],count=state.support[i];
    $(name+'Knee').textContent=center.actual[12+3*i].toFixed(1)+'°';
    support.dataset.contact=count>0;
    const height=Math.min(...corners.map(c=>c[1]))*1000;
    support.textContent=count?'接触 '+count+' / 4':'离地 '+height.toFixed(1)+' mm';
    for(const corner of corners){
      const [x,y]=viewer.project(...corner,w,h);
      const on=corner[1]<=Kinematics.contactHeight;
      marks+='<circle cx="'+x+'" cy="'+y+'" r="4" fill="'+(on?'#66edcc':'#14202b')+'" stroke="'+(on?'#103e35':'#ffc18f')+'" stroke-width="1.5"/>';
    }
  }
  return marks;
}
let markers=false;
$('annotations').onclick=()=>{
  markers=!markers;
  render();
};
function render() {
  const armFocus=detailView(),visibleJoints=detailJoints[armFocus];
  $('partAdjust').hidden=true;
  if(!spatial||terminal.world||terminal.active||center.moving||cameraMove)clearHover();
  if(!$('commandPanel').hidden||!spatial||terminal.world||terminal.active)adjustPart=false;
  $('viewport').classList.toggle('separated',!armFocus&&$('shellMode').value==='split'&&spatial&&!terminal.world);
  if(!spatial||terminal.world)$('chestWarning').hidden=true;
  const legs=armFocus===4,head=armFocus===5;
  $('neckAxes').hidden=!head;
  if(head)for(const button of neckAxes){
    const id=+button.dataset.neck;
    button.querySelector('b').textContent=center.actual[id].toFixed(1)+'°';
    button.setAttribute('aria-pressed',axis===id&&$('commandPanel').hidden);
  }
  $('legReadout').hidden=!legs;
  $('armReadout').hidden=!armFocus||legs||head;
  $('viewport').classList.toggle('arm-detail',!!armFocus);
  if(armFocus&&!legs&&!head){
    $('armName').textContent=['','右臂','左臂','躯干'][armFocus];
    $('detailAxis').textContent=armFocus===3?'腰部转向':'屈肘';
    $('armAngle').textContent=center.actual[armFocus===3?19:visibleJoints[1]].toFixed(1)+'°';
  }
  const inspecting=markers||$('commandPanel').hidden;
  $('viewport').classList.toggle('clean',spatial&&!inspecting);
  $('annotations').setAttribute('aria-pressed',inspecting);
  $('annotations').disabled=$('commandPanel').hidden;
  $('annotations').title=$('commandPanel').hidden?'节点控制中始终显示标注':inspecting?'隐藏关节和指令路径':'显示关节和指令路径';
  const w=scene.clientWidth,h=scene.clientHeight;
  const compact=w<565;
  const p=pose(center.actual);
  const tips=[7,10].map(i=>Robot.offset(p[i],p[i].angle,65));
  const bounds=[...p,...tips];
  const span=Math.max(185,...bounds.map(a=>Math.abs(a.x)+18));
  const top=Math.min(0,...tips.map(a=>a.y-10));
  const scale=Math.min((h-(compact?97:60))/(660-top),(w-28)/(2*span))*zoom;
  const x=w/2+panX,y=(h-(650+top)*scale)/2+panY+(compact?16:0);
  if(!w||!h)return;
  stability=terminal.solve(rig);
  $('worldButton').disabled=terminal.active||!!terminal.carried;
  $('worldButton').title=terminal.carried?'放下工件或重置场景后再切换':terminal.active?'完成或停止任务后切换场景':'切换微型世界';
  if(terminal.world){drawLab(stability,w,h);return}
  const overlay=$('viewport').classList.contains('separated')?()=>'':balanceView(stability,w,h);
  if(!spatial)drawFigure($('mesh'),p,x,y,scale,body);
  const pts=spatial?viewer.draw(stability,w,h,zoom,null,null,armFocus):p.map(a=>[x+a.x*scale,y+a.y*scale]);
  if(adjustPart&&selected&&!cameraMove&&!drag&&!center.moving&&h>400&&w>620){
    const [px,py]=pts[selected],box=$('partAdjust');
    if(px>=0&&px<=w&&py>=0&&py<=h){
      const top=Math.max(113,Math.min(h-140,py-30));
      const nearby=pts.filter(([,y],i)=>(!visibleJoints||visibleJoints.includes(i))&&y>top-38&&y<top+106);
      const left=Math.min(px,...nearby.map(p=>p[0]))-226,right=Math.max(px,...nearby.map(p=>p[0]))+40;
      const x=(px<w/2&&left>=12)||right>w-200?left:right;
      if(x>=12&&x<=w-200){
        box.style.left=x+'px';box.style.top=top+'px';box.hidden=false;
      }
    }
  }
  if(spatial){
    const warning=$('chestWarning');
    const hit=['右','左'].filter((_,i)=>viewer.probes[i]());
    const message=hit.length?(hit.length===2?'双侧':hit[0])+'上臂与胸壳干涉':'';
    if(warning.textContent!==message)warning.textContent=message;
    warning.hidden=!message;
  }
  const marks=legs?legOverlay(stability,w,h):'';
  if(spatial&&!inspecting){
    $('links').innerHTML=armFocus||$('inset').hidden?marks:overlay();
    return;
  }
  const visiblePath=ids=>armFocus?ids.filter(i=>visibleJoints.includes(i)):ids;
  const path=visiblePath(route(selected));
  const handTips=tips.map(p=>[x+p.x*scale,y+p.y*scale]);
  const orange='#ff8149';
  let lines='',leaders='';
  const labels=[];
  const poly=(xy,color,width=1,opacity=1)=>'<polyline points="'+xy.join(' ')+'" stroke="'+color+'" stroke-width="'+width+'" stroke-opacity="'+opacity+'" stroke-linejoin="round" fill="none"/>';
  const place=(el,x,y)=>{el.style.left=x+'px';el.style.top=y+'px'};
  for(const n of nodes) {
    const id=n.id, [px,py]=pts[id];
    const outside=armFocus&&!visibleJoints.includes(id);
    dots[id].hidden=!!outside;
    if(outside){if(tags[id])tags[id].hidden=true;continue}
    place(dots[id],px,py);
    if(id&&!spatial) lines+=poly([pts[n.parent],pts[id]],'#c6dbef',2,.86);
    if(!tags[id]) continue;
    const tag=tags[id], focus=id===selected;
    const s=(id>=5&&id<=7)||(id>=11&&id<=13)?-1:1;
    const shift=(id===0?0:[5,8,7,10,13,16].includes(id)?-1:1)*Math.min(19,scale*19);
    const limit=compact && (id===16||id===13)?76:compact?45:90;
    const end=x+s*Math.min(w*.5-limit,scale*(id>=11?183:id?237:130));
    const labelWidth=focus&&!compact?84:!id?75:40;
    const tx=end+s*(labelWidth/2+4);
    const dy=[shift,-shift,0,-36,36,-54,54].map(d=>py+d).find(candidate=>
      candidate>22 && candidate<h-26 &&
      !labels.some(([lx,ly])=>Math.abs(lx-tx)<78 && Math.abs(ly-candidate)<29) &&
      !handTips.some(([hx,hy],i)=>{
        const [wx,wy]=pts[i?10:7];
        return tx+labelWidth/2+14>Math.min(hx,wx)&&tx-labelWidth/2-14<Math.max(hx,wx)&&
          candidate+22>Math.min(hy,wy)&&candidate-22<Math.max(hy,wy);
      })&&
      !pts.some(([bx,by],j)=>j!==id && Math.abs(by-candidate)<20 && Math.abs(bx-tx)<labelWidth/2+12)
    );
    const hidden=spatial||s*(end-px)<15 || dy===undefined;
    tag.hidden=hidden;
    tag.style.display=hidden?'none':'';
    if(hidden) continue;
    labels.push([tx,dy]);
    place(tag,tx,dy);
    tag.classList.toggle('active',focus);
    tag.innerHTML=n.name+(focus&&id?' <span>'+format(center.actual[id])+'°</span>':'');
    const c=focus||!id?orange:'#8293a7';
    const elbow=px+s*Math.min(Math.abs(end-px)*.65,Math.abs(dy-py));
    leaders+=poly([[px,py],[elbow,dy],[end,dy]],c,1,(focus||!id) ? .95 : .54);
    leaders+='<circle cx="'+end+'" cy="'+dy+'" r="2" fill="'+c+'"/>';
  }
  const active=terminal.active?terminal.current.commands:[];
  const destinations=new Set(active.map(c=>c.joint));
  for(const n of nodes)dots[n.id].classList.toggle('receiving',destinations.has(n.id));
  if(!$('commandPanel').hidden&&active.length){
    const segments=new Set(active.flatMap(c=>c.path.slice(1)));
    for(const i of segments){
      if(armFocus&&visiblePath([nodes[i].parent,i]).length<2)continue;
      const segment=[pts[nodes[i].parent],pts[i]];
      lines+=poly(segment,orange,3);
      lines+=poly(segment,'#ffe1ac',3).replace('<polyline','<polyline class="packet"');
    }
  }else if(path.length>1)lines+=poly(path.map(i=>pts[i]),orange,3);
  if(signal && visiblePath(signal.path).length>1) {
    lines+='<polyline id="pulse" points="'+visiblePath(signal.path).map(i=>pts[i]).join(' ')+'" pathLength="100" fill="none" stroke="#fff0c0" stroke-width="4" stroke-dasharray="5 110" stroke-linecap="round"/>';
  }
  $('links').innerHTML=leaders+lines+marks+(spatial&&!armFocus?overlay():'');
}
function sync() {
  presets.forEach(b=>b.setAttribute('aria-pressed',center.action===b.dataset.action));
  $('pause').innerHTML=icon(center.paused?'play':'pause');
  $('pause').title=center.paused?'继续仿真':'暂停仿真';
  $('pause').setAttribute('aria-label',$('pause').title);
  $('status').lastElementChild.textContent=center.paused?'仿真已暂停':'仿真运行中';
  $('status').classList.toggle('paused',center.paused);
  updateTerminal();
  $('status').style.color=center.paused?'var(--accent)':'';
  readout();
}
function send(value) {
  if(terminal.carried?.hand===2){log('双手托架已锁定，请先放下工件','中枢');return}
  const n=Robot.axes[axis];
  if(!Number.isInteger(value)||value<n.min||value>n.max) {
    $('number').reportValidity();return;
  }
  interrupt('手动指令接管');
  const [command]=center.send({[axis]:value});
  signal={path:command.path,start:elapsed,reply:null};
  pending=n.name+'已到达 '+value+'°';
  log('中枢 → '+n.name+' · '+value+'°','指令');
  setTarget(value);sync();render();
}
function run(action,reset=false) {
  const label=reset?'全身复位':presets.find(b=>b.dataset.action===action).textContent;
  execute({stand:'站立',wave:'挥手',stretch:'双臂平举',squat:'下蹲'}[action],action,label);
}
function adjacentJoint(step){
  const ids=detailJoints[detailView()];
  if(!ids)return select((selected+step+nodes.length)%nodes.length);
  const index=ids.indexOf(selected);
  select(ids[index<0?(step>0?0:ids.length-1):(index+step+ids.length)%ids.length]);
}
$('previous').onclick=()=>adjacentJoint(-1);
$('next').onclick=()=>adjacentJoint(1);
$('target').oninput=e=>setTarget(e.target.value);
$('partRange').oninput=e=>setTarget(e.target.value);
$('partSend').onclick=()=>$('send').click();
$('number').oninput=e=>{
  if(e.target.validity.valid && e.target.value!==''){
    $('target').value=e.target.value;updateTrack();
  }
};
$('number').required=true;
$('number').onkeydown=e=>{if(e.key==='Enter') $('send').click()};
$('less').onclick=()=>setTarget($('target').valueAsNumber-1);
$('more').onclick=()=>setTarget($('target').valueAsNumber+1);
$('send').onclick=()=>send($('number').valueAsNumber);
$('reset').onclick=()=>send(Robot.axes[axis].home);
$('home').onclick=()=>run('stand',true);
presets.forEach(b=>b.onclick=()=>run(b.dataset.action));
$('pause').onclick=()=>{
  center.paused=!center.paused;
  log(center.paused?'仿真已暂停':'仿真已恢复');sync();
};
$('clear').onclick=()=>{$('history').innerHTML='<li class="empty">暂无日志</li>'};
function openGuide(){
  $('guide').showModal();
  $('guide').querySelector('article').scrollTop=0;
  for(const button of $('starter').children)button.disabled=terminal.active;
}
$('help').onclick=openGuide;
for(const button of $('starter').children)button.onclick=()=>{
  if(terminal.active)return;
  $('guide').close();
  $('commandText').value=button.dataset.text;
  $('commandTab').click();
  $('commandText').focus();
};
$('close').onclick=()=>$('guide').close();
$('download').onclick=()=>exportState(false);
function exportState(includeTrace){
  const snapshot=terminal.solve(rig);
  const state={version:'0.34.0',simulated:true,unit:'deg',timestamp:new Date().toISOString(),
    axes:Robot.axes.slice(1).map(a=>({...a,angle:center.actual[a.id],target:center.target[a.id],path:route(a.id)})),
    balance:{...snapshot,unit:'m',simulation:snapshot.walk?'planned-gait':'static'},
    joints:nodes.slice(1).map(n=>({...n,angle:center.actual[n.id],target:center.target[n.id],path:route(n.id)}))};
  if(terminal.world){
    state.scene=terminal.layout.layout;
    state.observations=terminal.navigation.inspect(snapshot.pose);
  }
  if(includeTrace&&terminal.taskScene)state.taskScene=terminal.taskScene;
  if(includeTrace){
    state.terminal=terminal.report();
    if(terminal.world&&MissionUI.runner.steps===terminal.steps&&MissionUI.runner.history.length)state.mission=MissionUI.runner.report();
  }
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}));
  a.download=includeTrace?'librobot-terminal.json':'librobot-state.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  log(includeTrace?'已导出中枢执行记录':'已生成关节快照');
};
function setView(view){
  cameraMove=null;clearHover();
  spatial=view==='spatial'&&!!viewer;
  $('mesh').hidden=spatial;$('machine').hidden=!spatial;
  $('viewport').classList.toggle('spatial',spatial);
  $('spatial').setAttribute('aria-pressed',spatial);
  $('body').setAttribute('aria-pressed',view==='body');
  $('bones').setAttribute('aria-pressed',view==='bones');
  zoom=1;panX=panY=0;
  body=view==='body';
}
for(const view of ['spatial','body','bones'])$(view).onclick=()=>{setView(view);render()};
$('spatial').disabled=!viewer;
if(!viewer)$('spatial').title='WebGL 不可用，使用二维显示';
setView(spatial?'spatial':'body');
const cameraChoices=['front','side','rear','orbit'];
function indicateCamera(id){
  for(const name of cameraChoices)$(name).setAttribute('aria-pressed',name===id);
}
indicateCamera('orbit');
$('armView').onchange=()=>{
  cameraMove=null;adjustPart=false;clearHover();
  indicateCamera('orbit');
  const side=Number($('armView').value);
  Object.assign(viewer.cameraState,{yaw:side===1?-.86:side===2?.86:side===4?.64:.38,pitch:.14});
  zoom=1;
  if(side&&$('commandPanel').hidden)select(detailJoints[side][1],false);
  else render();
};
for(const [id,yaw,pitch] of [['front',0,.03],['side',Math.PI/2,.05],['rear',Math.PI,.05],['orbit',.38,.14]]){
  $(id).onclick=()=>{
    const focus=+$('armView').value;
    const angle=id==='orbit'?([1,2].includes(focus) ? .86 : focus===4 ? .64 : yaw):yaw;
    const start=viewer.cameraState,delta=(focus===1?-angle:angle)-start.yaw;
    cameraMove={...start,zoom,dx:Math.atan2(Math.sin(delta),Math.cos(delta)),dy:pitch-start.pitch,time:performance.now()};
    indicateCamera(id);
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)moveCamera(1);
    else render();
  };
}
function moveCamera(t){
  const c=cameraMove,k=t*t*(3-2*t);
  viewer.cameraState.yaw=c.yaw+c.dx*k;viewer.cameraState.pitch=c.pitch+c.dy*k;
  zoom=c.zoom+(1-c.zoom)*k;
  if(t===1)cameraMove=null;
  render();
}
$('shellMode').onchange=()=>{
  if(!viewer)return;
  clearHover();adjustPart=false;
  viewer.inspect.mode=$('shellMode').value;
  zoom=1;render();
};
$('inset').hidden=true;
$('foldBalance').setAttribute('aria-expanded','false');
$('foldBalance').onclick=()=>{
  $('inset').hidden=!$('inset').hidden;
  $('foldBalance').setAttribute('aria-expanded',!$('inset').hidden);
  render();
};
scene.onwheel=e=>{
  if(!spatial||labMode==='map')return;
  cameraMove=null;clearHover();
  e.preventDefault();zoom=Math.max(.6,Math.min(2.5,zoom*Math.exp(-e.deltaY*.001)));render();
};
function balanceView(state,w,h){
  const {com,support,corners,walk}=state;
  const {polygon,margin}=walk||state;
  const {x:x0,z:z0,yaw}=state.pose;
  $('balanceTitle').textContent=walk?'动态估算':'静态重心';
  $('walkInfo').hidden=!walk;
  $('walkSupport').textContent=walk?.stance||'';
  const moved=Math.abs(x0)>1e-6||Math.abs(yaw)>1e-6;
  $('positionInfo').hidden=!walk&&!moved&&Math.abs(z0)<1e-6;
  $('positionInfo').firstElementChild.textContent=moved?'X/Z cm':'前向位置';
  $('walkPosition').textContent=moved?Math.round(x0*100)+' / '+Math.round(z0*100):(z0*100).toFixed(1)+' cm';
  const color=margin===null?'#ffc785':margin<0?'#ff826b':'#61dfc4';
  $('balanceFlag').textContent=margin===null?'接触不足':margin<0?'投影在外':margin<.0005?'边界':walk?'估算在内':'投影在内';
  $('balanceFlag').style.color=margin===null||margin<0?'var(--warm)':'var(--green)';
  $('balanceMargin').textContent=margin===null?'—':(margin*1000).toFixed(1)+' mm';
  $('balanceMargin').style.color=color;
  $('comHeight').textContent=Math.round(com[1]*1000)+' mm';
  $('contactCount').textContent='左 '+support[1]+' / 右 '+support[0];
  const local=(x,z)=>Gait.rotate(x-x0,z-z0,-yaw);
  const box=[[-.069,-.095],[.069,-.095],[.069,.175],[-.069,.175]];
  const goal=walk?.landing?box.map(([a,b])=>{
    const [dx,dz]=Gait.rotate(a,b,walk.landingYaw);
    return [walk.landing[0]+dx,walk.landing[1]+dz];
  }):[];
  const bounds=[...corners.flat(),com].map(([x,,z])=>[x,z]).concat(goal);
  const k=Math.min(295,...bounds.flatMap(p=>{
    const [x,z]=local(...p);return [72/Math.abs(x),49/Math.abs(z)];
  }));
  const plot=(x,z)=>{const [a,b]=local(x,z);return [80+a*k,58-b*k]};
  const [cx,cy]=plot(com[0],com[2]);
  const [px,py]=walk?plot(...walk.point):[0,0];
  function landing(project){
    if(!walk?.landing)return '';
    return '<polygon points="'+goal.map(([x,z])=>project(x,z)).join(' ')+'" fill="#69bfff" fill-opacity=".1" stroke="#69bfff" stroke-dasharray="4 3" stroke-width="1.5"/>';
  }
  $('supportPlot').innerHTML='<path d="M0 58H160 M80 0V116" stroke="#435063" stroke-dasharray="3 4"/>'+
    corners.map(side=>'<polygon points="'+side.map(([x,,z])=>plot(x,z)).join(' ')+'" fill="#273b4f" stroke="#668199"/>').join('')+
    '<polygon points="'+polygon.map(([x,z])=>plot(x,z)).join(' ')+'" fill="'+color+'" fill-opacity=".14" stroke="'+color+'"/>'+
    landing(plot)+'<circle cx="'+cx+'" cy="'+cy+'" r="4.5" fill="'+color+'" stroke="#111d29" stroke-width="2"/>'+
    (walk?'<path transform="translate('+px+' '+py+')" d="M-6 0h12M0 -6v12" stroke="#ffcf72" stroke-width="2"/>':'');
  return ()=>{
    const project=(x,z)=>viewer.project(x,0,z,w,h);
    const [x,y]=project(com[0],com[2]),[u,v]=viewer.project(...com,w,h);
    return landing(project)+'<polygon points="'+polygon.map(([x,z])=>project(x,z)).join(' ')+'" fill="'+color+'" fill-opacity=".15" stroke="'+color+'" stroke-width="1.5"/>'+
      '<line x1="'+u+'" y1="'+v+'" x2="'+x+'" y2="'+y+'" stroke="'+color+'" stroke-width="1.6" stroke-dasharray="5 5"/>'+
      '<circle cx="'+u+'" cy="'+v+'" r="6" fill="'+color+'" stroke="#12242b" stroke-width="2"/>'+
      '<ellipse cx="'+x+'" cy="'+y+'" rx="7" ry="4" fill="'+color+'"/>';
  };
}

$('plus').onclick=()=>{cameraMove=null;zoom=Math.min(2.5,zoom*1.16);render()};
$('minus').onclick=()=>{cameraMove=null;zoom=Math.max(.6,zoom/1.16);render()};
$('center').onclick=()=>{cameraMove=null;panX=panY=0;zoom=1;render()};
$('expand').onclick=()=>{
  const expanded=$('viewport').classList.toggle('expanded');
  $('expand').title=expanded?'收起视图':'展开视图';
  $('expand').setAttribute('aria-label',$('expand').title);
  $('expand').innerHTML=icon(expanded?'shrink':'expand');
  $('center').click();
};
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&$('viewport').classList.contains('expanded')) $('expand').click();
});
function clearHover(){
  if(viewer)viewer.inspect.hover=null;
  $('partLabel').hidden=true;
  scene.style.cursor='';
}
function partAt(e){
  const r=scene.getBoundingClientRect();
  const id=viewer.pick(e.clientX-r.left,e.clientY-r.top,r.width,r.height);
  const visible=detailJoints[detailView()];
  return visible&&!visible.includes(id)?null:id;
}
function hoverPart(e){
  if(!spatial||terminal.world||terminal.active||center.moving||cameraMove||drag||e.pointerType==='touch')return;
  const id=e.target.closest('button')?null:partAt(e),before=viewer.inspect.hover;
  if(id===null)clearHover();
  else{
    scene.style.cursor='pointer';viewer.inspect.hover=id;
    const label=$('partLabel'),r=scene.getBoundingClientRect();
    label.textContent=nodes[id].name+(id?' · '+format(center.actual[id])+'°':'');
    label.hidden=false;
    label.style.left=Math.max(4,Math.min(r.width-label.offsetWidth-6,e.clientX-r.left+16))+'px';
    label.style.top=Math.max(4,e.clientY-r.top-40)+'px';
  }
  if(before!==id)render();
}
scene.onpointerleave=()=>{if(viewer&&viewer.inspect.hover!==null){clearHover();render()}};
let pickPointer=null;
scene.onpointerdown=e=>{
  cameraMove=null;
  if(viewer&&viewer.inspect.hover!==null){clearHover();render()}
  pickPointer=null;
  if(e.target.closest('button')||labMode==='map') return;
  if(spatial&&e.button===0&&e.isPrimary&&!terminal.world&&!terminal.active)pickPointer=e.pointerId;
  scene.setPointerCapture(e.pointerId);
  drag=spatial?[e.clientX,e.clientY,viewer.cameraState.yaw,viewer.cameraState.pitch]:[e.clientX-panX,e.clientY-panY];
};
scene.onpointermove=e=>{
  if(!drag)return hoverPart(e);
  if(spatial){
    if(Math.hypot(drag[0]-e.clientX,drag[1]-e.clientY)>5)pickPointer=null;
    indicateCamera(null);
    viewer.cameraState.yaw=drag[2]+(drag[0]-e.clientX)*.009;
    viewer.cameraState.pitch=Math.min(1.35,Math.max(terminal.world ? .18:-.12,drag[3]+(e.clientY-drag[1])*.007));
    render();return;
  }
  panX=e.clientX-drag[0];panY=e.clientY-drag[1];render();
};
scene.addEventListener('pointerup',e=>{
  if(pickPointer!==e.pointerId||!drag||!spatial||terminal.world||terminal.active)return;
  const id=partAt(e);
  if(id!==null){select(id);adjustPart=!!id}
  else adjustPart=false;
});
scene.onlostpointercapture=()=>{drag=null;pickPointer=null;if(spatial&&!terminal.world)render()};
new ResizeObserver(render).observe(scene);
initLab();MissionUI.init();initCommands();select(0,false);panel(true);sync();
log('头部中枢初始化完成');
log('16 个关节节点已连接','连接');
log('站立姿态就绪','反馈');
log('头部中枢 · CPU','选中');
let last=performance.now();
function tick(now) {
  const speed=terminal.world&&terminal.active?+$('rate').value:1;
  const dt=Math.max(0,Math.min(.08,(now-last)/1000))*speed;
  last=now;
  if($('modelBrowser').open){requestAnimationFrame(tick);return}
  if(cameraMove)moveCamera(Math.max(0,Math.min(1,(now-cameraMove.time)/240)));
  if(!center.paused){
    elapsed+=dt;
    const text=clockText(elapsed);
    if($('clock').textContent!==text) $('clock').textContent=text;
    if(terminal.active||center.moving) {
      const old=center.target;
      if(terminal.active){
        for(let n=0;n<speed&&terminal.active;n++){
          const i=terminal.index;
          terminal.tick(dt/speed);
          if(terminal.status==='contact'){pending=null;log('手掌与工件位置不匹配，操作已中断','中断')}
          else if(terminal.status==='collision'){pending=null;log('双手托架与场景干涉，已停止','中断')}
          else if(terminal.status==='fault'){pending=null;log('反馈超时，已停止','中断')}
          else if(terminal.index!==i||!terminal.active){
            log('第 '+(i+1)+' 段 · '+(terminal.steps[i].hold?'保持结束':'目标已到位'),'反馈');
            if(terminal.active)announce();
          }
        }
        if(!terminal.active)MissionUI.settle();
      }else center.step(dt);
      if(selected&&center.target!==old)setTarget(Math.round(center.target[axis]));
      render();readout();updateTerminal();
    }
    if(signal) {
      const outward=Math.min(1,(elapsed-signal.start)/.38);
      if(outward===1 && !center.moving && signal.reply===null) signal.reply=elapsed;
      const inward=signal.reply===null ? 0 : (elapsed-signal.reply)/.38;
      $('pulse')?.setAttribute('stroke-dashoffset',-100*(outward-inward));
      if(inward>=1){signal=null;$('pulse')?.remove()}
    }
    if(pending&&!terminal.active&&!center.moving&&!signal) {
      log(pending,'反馈');pending=null;
      if(center.action==='wave'){center.action='stand';sync()}
    }
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
