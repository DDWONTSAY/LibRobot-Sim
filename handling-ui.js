'use strict';
function initTransfer(choose){
  const modal=$('transfer'),name=$('partName'),hand=$('partHand'),dest=$('partDest');
  let command='';
  function preview(){
    const held=terminal.carried,part=terminal.parts.find(p=>p.name===name.value);
    $('partAt').textContent=part?part.name+' · '+(held?Handling.hands[held.hand]+'持有':part.at):'没有可用工件';
    const pass=dest.value.startsWith('交给');
    $('partHelp').textContent=part?hand.value==='双手'?'56 cm 托架 · 含件 1 kg · 每手 500 g':'提手高度 18 cm · 仿真质量 250 g':'请在场景中添加工作台或周转箱';
    const info=$('partPlan');
    try{
      if(!part||!dest.options.length)throw Error('请检查工件来源和放置位置');
      command=pass?dest.value:held?'放到'+dest.value:hand.value+(dest.value?'搬运'+name.value+'到'+dest.value:'抓取'+name.value);
      const steps=terminal.preview(command),events=steps.filter(s=>s.handling?.event);
      const length=steps.filter(s=>s.gait?.last).reduce((sum,s)=>sum+Math.hypot(s.end.x-s.base.x,s.end.z-s.base.z),0);
      const selected=Handling.hands[events[0].handling.hand];
      info.textContent=command+'\n'+selected+' · 行走 '+length.toFixed(2)+' m · '+(pass?'交接':held?'放置':dest.value?'抓取与放置':'仅抓取')+'可达';
      info.classList.remove('error');
    }catch(e){command='';info.textContent=e.message;info.classList.add('error')}
    $('runTransfer').disabled=$('stageTransfer').disabled=!command;
  }
  function options(){
    const held=terminal.carried,available=Handling.stations(terminal.layout)
      .filter(s=>!terminal.parts.some(p=>p.at===s.name));
    dest.replaceChildren(...available.map(s=>new Option(s.name,s.name)));
    if(held&&held.hand!==2){
      const pass='交给'+Handling.hands[1-held.hand];dest.add(new Option(pass,pass));
    }
    if(!held)dest.add(new Option('仅抓取 · 保持在手中',''));
    if(available.some(s=>s.name==='A区'))dest.value='A区';
    preview();
  }
  $('movePart').onclick=()=>{
    if(terminal.active||center.moving)return;
    const held=terminal.carried;
    name.replaceChildren(...terminal.parts.map(p=>new Option(p.name,p.name)));
    name.disabled=hand.disabled=!!held;
    hand.value=held?Handling.hands[held.hand]:'';
    if(held)name.value=held.name;
    options();modal.showModal();
  };
  name.onchange=options;hand.onchange=dest.onchange=preview;
  $('cancelTransfer').onclick=()=>modal.close();
  function submit(run){
    if(!command||terminal.active)return;
    modal.close();choose(command);
    if(run)$('execute').click();
  }
  $('stageTransfer').onclick=()=>submit(false);
  $('runTransfer').onclick=()=>submit(true);
}
function partMarkers(state,project,map,width,height){
  let svg='';
  for(const p of state.parts){
    const [x,y,z]=p.point;
    const [u,v]=map?project(x,z):viewer.project(x,y,z,width,height);
    if(u<0||u>width||v<0||v>height)continue;
    const held=p.hand!=null;
    if(map&&p.at?.endsWith('区')){
      svg+='<rect x="'+(u-.49*mapScale)+'" y="'+(v-.49*mapScale)+'" width="'+(.98*mapScale)+'" height="'+(.98*mapScale)+'" fill="#2089ed22" stroke="#3a9cdc" stroke-dasharray="4 4"/>';
    }
    const label=p.name+(held?' · '+Handling.hands[p.hand]:'');
    const w=held?88:60,dir=u<width/2?-1:1;
    const a=Math.max(w/2+3,Math.min(width-w/2-3,u+dir*(24+w/2))),b=Math.max(73,v-35);
    svg+='<path d="M'+u+' '+v+' L'+a+' '+b+'" stroke="#88cfff" fill="none" stroke-width="1.4"/>'+
      '<circle cx="'+u+'" cy="'+v+'" r="'+(map?6:4)+'" fill="#1484f9" stroke="#caf2ff"/>'+
      '<g transform="translate('+a+' '+b+')"><rect x="'+(-w/2)+'" y="-12" width="'+w+'" height="24" rx="6" fill="#102f50" stroke="#3b94da"/>'+
      '<text text-anchor="middle" y="4" font-size="12" fill="#d7f3ff">'+label+'</text></g>';
  }
  return svg;
}
