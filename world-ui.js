'use strict';
let labMode='',priorView,priorCommand,labCommand='前往 B 区',labCamera,labPointer,mapScale;
function labView(mode){
  labMode=mode;
  for(const id of ['overview','map','follow'])$(id).setAttribute('aria-pressed',mode===id);
  if(viewer)Object.assign(viewer.cameraState,mode==='overview'?{yaw:.46,pitch:.64}:{yaw:.51,pitch:.32});
  zoom=1;render();
}
function initLab(){
  for(const id of ['overview','map','follow']){
    $(id).disabled=!viewer&&id!=='map';$(id).onclick=()=>labView(id);
  }
  $('worldButton').onclick=()=>{
    if(terminal.active||terminal.carried)return;
    if(terminal.world)MissionUI.interrupt('离开微型世界');
    terminal.world=!terminal.world;
    $('viewport').classList.toggle('lab',terminal.world);
    $('worldButton').setAttribute('aria-pressed',terminal.world);
    $('worldButton').textContent=terminal.world?'返回本体':'微型世界';
    if(terminal.world){
      priorView=spatial?'spatial':body?'body':'bones';
      priorCommand=$('commandText').value;
      labCamera=viewer&&{...viewer.cameraState};
      $('commandText').value=labCommand;
      setView(viewer?'spatial':'body');
      labView(viewer?'overview':'map');
    }else{
      labCommand=$('commandText').value;
      $('commandText').value=priorCommand;
      labMode='';setView(priorView);
      if(viewer)Object.assign(viewer.cameraState,labCamera);
    }
    $('senseTab').hidden=!terminal.world;
    $('commandTab').click();
    if(terminal.world)$('senseTab').click();
  };
  function choose(text){
    if(terminal.active)return;
    $('commandText').value=text;
    if($('commandPanel').hidden)$('commandTab').click();else previewCommands();
  }
  initSceneEditor(choose);
  initTransfer(choose);
  TeachingUI.init(choose);
  $('returnZero').onclick=()=>choose('前往 (0, 0)');
  $('resetLab').onclick=()=>{
    if(terminal.active)return;
    MissionUI.reset();
    center.send({});Object.assign(center.actual,Robot.neutral);Object.assign(center.target,Robot.neutral);
    Object.assign(terminal,new BodyControl.Terminal(center),{world:true,layout:terminal.layout});
    signal=null;pending=null;center.action='stand';lastFrame='';
    $('commandText').value='前往 B 区';$('commandTab').click();
    sync();render();log('实训场回到初始位置');
  };
  scene.addEventListener('pointerdown',e=>{
    labPointer=terminal.world&&!terminal.active&&e.button===0?[e.clientX,e.clientY]:null;
  });
  scene.addEventListener('pointerup',e=>{
    if(!labPointer||!terminal.world||Math.hypot(e.clientX-labPointer[0],e.clientY-labPointer[1])>5)return;
    const rect=scene.getBoundingClientRect(),x=e.clientX-rect.left,z=e.clientY-rect.top;
    const point=labMode==='map'?[(x-rect.width/2)/mapScale,(z-rect.height/2+8)/mapScale]:
      viewer.ground(x,z,rect.width,rect.height);
    if(!point||Math.abs(point[0])>3||Math.abs(point[1])>2.5)return;
    const stop=Object.entries(terminal.layout.stops).find(([name,p])=>Math.hypot(p[0]-point[0],p[1]-point[1])<terminal.layout.radii[name]);
    choose(stop?'前往 '+stop[0]+' 区':'前往 ('+point.map(v=>v.toFixed(2)).join(', ')+')');
  });
}
function drawLab(state,w,h){
  const map=labMode==='map',pose=state.pose;
  $('viewport').classList.toggle('following',labMode==='follow');
  $('machine').hidden=map;
  if(!map)viewer.draw(state,w,h,zoom,labMode,terminal.layout);
  mapScale=Math.min((w-40)/6,(h-172)/5);
  const project=map?(x,z)=>[w/2+x*mapScale,h/2-8+z*mapScale]:(x,z)=>viewer.project(x,.025,z,w,h);
  const line=(points,attrs)=>'<polyline points="'+points.map(p=>project(...p)).join(' ')+'" '+attrs+'/>';
  function rect(x,z,a,b,attrs){
    return line([[x,z],[x+a,z],[x+a,z+b],[x,z+b],[x,z]],attrs);
  }
  function label(x,z,text){
    const [a,b]=project(x,z);
    return '<text x="'+a+'" y="'+(b+4)+'" text-anchor="middle" fill="#dbedf7" font-size="12">'+text+'</text>';
  }
  let svg='';
  if(map){
    svg+=rect(-3,-2.5,6,5,'fill="#233346" stroke="#6687a8"');
    for(let i=-5;i<=5;i++)svg+=line([[i*.5,-2.5],[i*.5,2.5]],'stroke="#32495c"');
    for(let i=-4;i<=4;i++)svg+=line([[-3,i*.5],[3,i*.5]],'stroke="#32495c"');
    const c=terminal.layout.clearance;
    svg+=rect(-3+c,-2.5+c,6-c*2,5-c*2,'fill="none" stroke="#74a5a7" stroke-dasharray="4 4"');
    const [left,top]=project(-3,-2.5);
    svg+='<defs><clipPath id="labBounds"><rect x="'+left+'" y="'+top+'" width="'+(6*mapScale)+'" height="'+(5*mapScale)+'"/></clipPath></defs><g clip-path="url(#labBounds)">';
    for(const {x,z,w,d,name} of terminal.layout.obstacles){
      svg+=rect(x-w/2-c,z-d/2-c,w+2*c,d+2*c,'fill="#ffb94616" stroke="#cb965b" stroke-dasharray="4 3"');
      svg+=rect(x-w/2,z-d/2,w,d,'fill="#795439" stroke="#ffbc70"');
      svg+=label(x,z,name);
    }
    svg+='</g>';
    for(const [name,[x,z]] of Object.entries(terminal.layout.stops)){
      const [a,b]=project(x,z);
      svg+='<circle cx="'+a+'" cy="'+b+'" r="'+(terminal.layout.radii[name]*mapScale)+'" fill="#175960" stroke="#55e6cb"/>'+label(x,z,name);
    }
  }
  const near=($('commandText').value.replace(/\s/g,'').match(/^靠近(.+)$/)||[])[1];
  const target=terminal.layout.obstacles.find(o=>o.name===near);
  if(target&&!draftError){
    const {x,z,w:width,d}=target;
    svg+=rect(x-width/2,z-d/2,width,d,'fill="none" stroke="#80fff0" stroke-width="2.5"');
    const [a,b]=project(x,z);
    const value=terminal.layout.measure(target,pose).distance.toFixed(2);
    svg+='<g transform="translate('+Math.max(68,Math.min(w-68,a))+' '+(b-44)+')"><rect x="-60" y="-14" width="120" height="25" rx="6" fill="#0b232a" stroke="#327b7c"/><text text-anchor="middle" y="3" fill="#8cf2e2" font-size="12">'+near+' · '+value+' m</text></g>';
  }
  const legs=drafted.filter(s=>s.gait?.last);
  const path=legs.length?[legs[0].base,...legs.map(s=>s.end)].map(p=>[p.x,p.z]):[];
  if(path.length){
    svg+=line(path,'fill="none" stroke="#142434" stroke-width="5" stroke-linejoin="round" opacity=".62"');
    svg+=line(path,'fill="none" stroke="#ffb85c" stroke-width="3" stroke-linejoin="round" stroke-dasharray="8 5"');
    const [a,b]=project(...path.at(-1));
    svg+='<circle cx="'+a+'" cy="'+b+'" r="18" fill="none" stroke="#ffb85c" stroke-width="2"/>';
  }
  const [x,z]=project(pose.x,pose.z);
  if(map){
    svg+='<g transform="translate('+x+' '+z+') rotate('+(-pose.yaw)+')"><circle r="12" fill="#0e2834" stroke="#70e9ed" stroke-width="2"/><path d="M0 10L-7 -6L0 -3L7 -6Z" fill="#70e9ed"/></g>';
  }
  $('links').innerHTML=svg+partMarkers(state,project,map,w,h);
  const fmt=n=>Math.abs(n)<.005?'0.00':n.toFixed(2);
  $('coords').textContent='X '+fmt(pose.x)+' m　Z '+fmt(pose.z)+' m　航向 '+Math.round(pose.yaw)+'°';
  const same=$('commandText').value===terminal.text&&terminal.taskScene===terminal.layout.layout;
  $('labHint').textContent=draftError||(terminal.active?(center.paused?'暂停 · ':'执行 · ')+terminal.current.title:
    same&&terminal.status==='done'?'任务完成 · 可重新选点':map?'点击选点 · 虚线框标出预留间距':'点地面规划路线 · 拖动旋转视角');
  $('labHint').classList.toggle('warn',!!draftError);
  for(const el of $('destinations').querySelectorAll('button'))el.disabled=terminal.active;
  if(terminal.carried&&!terminal.active)$('labHint').textContent=Handling.hands[terminal.carried.hand]+'持有'+terminal.carried.name+' · 选「搬运工件」放置';
  if(terminal.carried&&state.loadKg)$('labHint').textContent+=' · 右 / 左 '+state.loadKg.map(v=>Math.round(v*1000)).join(' / ')+' g';
  $('movePart').disabled=terminal.active||center.moving;
  $('teachOpen').disabled=terminal.active||center.moving||!!terminal.carried;
  $('editScene').disabled=terminal.active||center.moving||!!terminal.carried;
  updateSense(pose);
}
