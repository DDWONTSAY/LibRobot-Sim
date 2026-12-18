'use strict';
const planKey='librobot.workshop.1';
let lastSense='',senseTime=0;
function updateSense(pose){
  if($('sensing').hidden)return;
  const now=performance.now();
  const key=[pose.x,pose.z,pose.yaw,terminal.state].join();
  if(key===lastSense||terminal.state==='running'&&now-senseTime<200&&lastSense.endsWith('running'))return;
  lastSense=key;senseTime=now;
  const rows=terminal.navigation.inspect(pose);
  $('senseRows').replaceChildren(...rows.map(({name,distance,bearing,approach})=>{
    const row=document.createElement('div'),btn=document.createElement('button');
    const a=Math.round(bearing);
    for(const text of [name,distance.toFixed(2)+' m',a===0?'正前':(a>0?'左':'右')+Math.abs(a)+'°']){
      const cell=document.createElement('span');cell.textContent=text;row.append(cell);
    }
    btn.textContent=!approach?'无站位':approach.detour?'绕行':'直达';
    btn.title=approach?'预览靠近'+name+' · 路程 '+approach.length.toFixed(2)+' m':'未找到可通行的候选站位';
    btn.disabled=terminal.active||!approach;
    btn.dataset.target=name;row.append(btn);return row;
  }));
  if(!rows.length)$('senseRows').textContent='场地暂无物体';
}
function initSceneEditor(choose){
  const S=SceneModel,dialog=$('sceneEditor'),board=$('planBoard'),select=$('planSelect');
  const fields=['X','Z','W','D','R'].map(k=>$('plan'+k));
  let data,selected,undo,redo,dragging,verified,loadId=0;
  const clone=structuredClone;
  const round=n=>Math.round(n*100)/100;
  function install(plan){
    terminal.layout=plan;
    lastSense='';
    $('zoneButtons').replaceChildren(...Object.keys(plan.stops).map(id=>{
      const b=document.createElement('button');b.textContent=id+' 区';
      b.onclick=()=>choose('前往 '+id+' 区');return b;
    }));
  }
  try{
    const saved=localStorage.getItem(planKey);
    install(saved?MiniWorld.create(JSON.parse(saved)):MiniWorld);
  }catch{install(MiniWorld);log('未能读取场景，使用默认布局')}
  $('senseTab').onclick=()=>{
    for(const id of ['monitor','history','clear'])$(id).hidden=true;
    for(const id of ['historyTab','monitorTab'])$(id).setAttribute('aria-pressed',false);
    $('senseTab').setAttribute('aria-pressed',true);$('sensing').hidden=false;
    lastSense='';updateSense(terminal.solve(rig).pose);
  };
  $('senseRows').onclick=e=>{
    const name=e.target.dataset.target;
    if(name&&!terminal.active){choose('靠近'+name);$('senseTab').click()}
  };
  const snapshot=()=>({data:clone(data),selected});
  function checkpoint(){
    undo.push(snapshot());if(undo.length>60)undo.shift();redo=[];
  }
  function restore(from,to){
    if(!from.length)return;
    to.push(snapshot());({data,selected}=from.pop());refresh();
  }
  function current(){
    if(typeof selected==='number')return data.obstacles[selected];
    const [x,z]=data.stops[selected];
    return {x,z,r:data.radii[selected]};
  }
  function assign(key,value){
    if(typeof selected==='number')data.obstacles[selected][key]=value;
    else if(key==='r')data.radii[selected]=value;
    else data.stops[selected][key==='x'?0:1]=value;
  }
  function draw(){
    let svg='<defs><pattern id="floorGrid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" stroke="#435972" fill="none"/></pattern></defs>';
    svg+='<rect x="-300" y="-250" width="600" height="500" fill="url(#floorGrid)" stroke="#7696ad"/>';
    svg+='<rect x="-257" y="-207" width="514" height="414" fill="none" stroke="#7896a3" stroke-dasharray="5 5"/>';
    for(let i=-2;i<=2;i++){
      svg+='<text x="'+(i*100)+'" y="-263">'+i+'</text><text x="-315" y="'+(i*100+5)+'">'+i+'</text>';
    }
    svg+='<text x="280" y="-263">+X</text><text x="-315" y="251">+Z</text>';
    for(const [i,o] of data.obstacles.entries()){
      const color=['#476787','#237671','#aa6537','#8e734f','#437554'][o.kind];
      const on=selected===i;
      svg+='<g data-index="'+i+'" transform="translate('+o.x*100+' '+o.z*100+')">';
      if(on)svg+='<rect x="'+(-o.w*50-43)+'" y="'+(-o.d*50-43)+'" width="'+(o.w*100+86)+'" height="'+(o.d*100+86)+'" fill="#ffbf5312" stroke="#ffc265" stroke-dasharray="5 4" pointer-events="none"/>';
      svg+='<rect rx="5" x="'+(-o.w*50)+'" y="'+(-o.d*50)+'" width="'+Math.max(0,o.w*100)+'" height="'+Math.max(0,o.d*100)+'" fill="'+color+'" stroke="'+(on?'#ffcb7b':'#a2bccc')+'" stroke-width="'+(on?3:1)+'"/>';
      svg+='<text y="5">'+o.name+'</text></g>';
    }
    for(const [id,[x,z]] of Object.entries(data.stops)){
      svg+='<g data-index="'+id+'" transform="translate('+x*100+' '+z*100+')"><circle r="'+Math.max(0,data.radii[id]*100)+'" fill="#174753" stroke="'+(selected===id?'#ffbf61':'#5ae4d5')+'" stroke-width="2.5"/><text y="6">'+id+'</text></g>';
    }
    const p=terminal.solve(rig).pose;
    svg+='<g pointer-events="none"><circle r="10" fill="none" stroke="#9aaeba"/><g transform="translate('+p.x*100+' '+p.z*100+') rotate('+(-p.yaw)+')"><circle r="15" fill="#112330" stroke="#80fff7" stroke-width="2"/><path d="M0 11L-8 -7L0 -4L8 -7Z" fill="#80fff7"/></g></g>';
    board.innerHTML=svg;
  }
  function message(text,error=false){
    $('planInfo').textContent=text;$('planInfo').classList.toggle('error',error);
  }
  function check(){
    verified=null;
    try{
      if(fields.some(f=>!f.parentElement.hidden&&(f.value===''||!f.validity.valid)))throw Error('请检查坐标、尺寸及小数位数');
      verified=MiniWorld.create(data,[terminal.solve(rig).pose,terminal.position]);
      const unreachable=Object.keys(verified.stops).filter(id=>{
        try{verified.route([terminal.position.x,terminal.position.z],verified.stops[id]);return false}
        catch{return true}
      });
      if(unreachable.length)message('从当前站位无法到达 '+unreachable.join('、')+' 区，可继续调整或保留隔离区',true);
      else message(data.obstacles.length+' 件物体 · '+Object.keys(data.stops).length+' 个目标区均可到达');
    }catch(e){message(e.message,true)}
    $('applyPlan').disabled=$('exportPlan').disabled=!verified;
    $('undoPlan').disabled=!undo.length;$('redoPlan').disabled=!redo.length;
  }
  function refresh(){
    const choices=data.obstacles.map((o,i)=>new Option(o.name,i));
    for(const id of Object.keys(data.stops))choices.push(new Option(id+' 区',id));
    select.replaceChildren(...choices);select.value=String(selected);
    $('removePlan').disabled=typeof selected==='string'&&'ABC'.includes(selected);
    const item=current();
    fields.forEach(f=>{
      const n=item[f.id.at(-1).toLowerCase()];f.parentElement.hidden=n===undefined;f.value=n??'';
    });
    draw();check();
  }
  function pick(key){
    selected=/^\d+$/.test(key)?+key:key;refresh();
  }
  select.onchange=()=>pick(select.value);
  for(const f of fields){
    f.oninput=()=>{
      if(f.value!==''&&Number.isFinite(f.valueAsNumber)&&Math.abs(f.valueAsNumber)<=10&&f.valueAsNumber>=+f.min&&f.valueAsNumber<=+f.max){
        const key=f.id.at(-1).toLowerCase();
        if(f.valueAsNumber!==current()[key]){checkpoint();assign(key,f.valueAsNumber)}
      }
      draw();check();
    };
  }
  const cursor=e=>{
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(board.getScreenCTM().inverse());
    return [p.x/100,p.y/100];
  };
  board.onpointerdown=e=>{
    if(e.button!==0||dragging)return;
    const index=e.target.closest('[data-index]')?.dataset.index;
    if(index===undefined)return;
    pick(index);
    const [a,b]=cursor(e),{x,z}=current();
    dragging={id:e.pointerId,dx:x-a,dz:z-b,moved:false};board.setPointerCapture(e.pointerId);
  };
  board.onpointermove=e=>{
    if(!dragging||e.pointerId!==dragging.id)return;
    const [a,b]=cursor(e);
    const snap=n=>round($('snapPlan').checked?Math.round(n*20)/20:n);
    const x=Math.min(3,Math.max(-3,snap(a+dragging.dx))),z=Math.min(2.5,Math.max(-2.5,snap(b+dragging.dz)));
    if(current().x===x&&current().z===z)return;
    if(!dragging.moved){checkpoint();dragging.moved=true}
    assign('x',x);assign('z',z);refresh();
  };
  board.onlostpointercapture=board.onpointercancel=board.onpointerup=()=>dragging=null;
  function add(kind){
    const zone=kind===S.kinds.length;
    const id=[...S.letters].find(k=>!data.stops[k]);
    if(zone&&!id)return message('目标区最多 8 个',true);
    if(!zone&&data.obstacles.length>=S.limit)return message('物体最多 20 件',true);
    let slot=1;
    while(data.obstacles.some(o=>o.kind===kind&&o.slot===slot))slot++;
    const next=clone(data);
    if(zone){next.stops[id]=[0,0];next.radii[id]=.32}
    else next.obstacles.push(S.item(kind,slot,0,0));
    const poses=[terminal.position,terminal.solve(rig).pose];
    for(let j=-23;j<=23;j+=2)for(let i=-28;i<=28;i+=2){
      const x=i/10,z=j/10;
      if(zone){
        if(Math.hypot(x,z)<.6)continue;
        next.stops[id]=[x,z];
      }else Object.assign(next.obstacles.at(-1),{x,z});
      try{S.validate(next,poses)}catch{continue}
      checkpoint();data=next;selected=zone?id:next.obstacles.length-1;refresh();return;
    }
    message('找不到空位，请先调整布局或腾出空间',true);
  }
  [...S.kinds.map(k=>k[0]),'目标区'].forEach((name,i)=>{
    const button=document.createElement('button');button.textContent='＋ '+name;button.onclick=()=>add(i);$('palette').append(button);
  });
  $('removePlan').onclick=()=>{
    checkpoint();
    if(typeof selected==='number')data.obstacles.splice(selected,1);
    else{delete data.stops[selected];delete data.radii[selected]}
    selected='A';refresh();
  };
  $('undoPlan').onclick=()=>restore(undo,redo);
  $('redoPlan').onclick=()=>restore(redo,undo);
  $('defaultPlan').onclick=()=>{checkpoint();data=S.initial();selected=2;refresh()};
  $('editScene').onclick=()=>{
    if(!terminal.world||terminal.active||center.moving||terminal.carried)return;
    data=clone(terminal.layout.layout);selected=data.obstacles.length?Math.min(2,data.obstacles.length-1):'A';
    undo=[];redo=[];refresh();dialog.showModal();
  };
  $('cancelPlan').onclick=()=>dialog.close();
  dialog.onclose=()=>{loadId++;dragging=null};
  $('applyPlan').onclick=()=>{
    check();if(!verified||terminal.active)return;
    MissionUI.reset();
    install(verified);
    try{localStorage.setItem(planKey,JSON.stringify(verified.layout));log('场景布局已保存到本机')}
    catch{log('本机保存失败，请导出 JSON 备份')}
    dialog.close();$('commandTab').click();$('senseTab').click();render();
  };
  $('exportPlan').onclick=()=>{
    if(!verified)return;
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(verified.layout,null,2)],{type:'application/json'}));
    a.download='librobot-scene.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  };
  $('importPlan').onclick=()=>$('planFile').click();
  $('planFile').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file)return;
    const id=++loadId;
    try{
      if(file.size>131072)throw Error('场景文件不得超过 128 KB');
      const text=await file.text();if(loadId!==id||!dialog.open)return;
      const imported=S.validate(JSON.parse(text));
      checkpoint();data=clone(imported);selected='A';refresh();
    }catch(err){message(err instanceof SyntaxError?'无法读取场景 JSON':err.message,true)}
  };
}
