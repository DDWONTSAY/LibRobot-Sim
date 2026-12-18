'use strict';
(function(){
  const workspace=$('workspace');
  const groupButtons=[...$('bodyParts').children];
  const labels=['拇','食','中','环','小'];
  const locked=()=>preview!==null||!run.plan.hasHands||['rejected','done','shortage'].includes(run.status);
  const unit=key=>key==='sink'?' mm':Motion.digits.includes(key)?' 个百分点':'°';
  const signed=(value,key)=>(value>0?'+':'')+Number(value.toFixed(1))+unit(key);
  function rangeSet(group){return group==='body'?Motion.ranges.body:Motion.ranges.hand}
  function controls(group){
    tuning.group=group;
    groupButtons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.group===group));
    const holder=$('trimControls');holder.replaceChildren();
    for(const [key,[label,max]] of Object.entries(rangeSet(group))){
      const wrap=el('div','','trimLine'),header=el('div','','row');
      const name=el('label',label),input=el('input',''),amount=el('output','');
      input.id='trim-'+key;input.type='range';input.min=-max;input.max=max;input.step=1;
      name.htmlFor=input.id;
      const original=tuning.delta[group][key];
      input.value=Math.round(original);
      const show=v=>{
        amount.textContent=signed(v,key);
        input.style.setProperty('--fill',(v/max+1)*50+'%');
      };
      input.oninput=()=>{
        const v=input.valueAsNumber;
        tuning.delta[group][key]=v;show(v);
        if(scene.is3d&&group!=='body'){
          if(key==='swivel'&&view.hand)$('closeup').click();
          else if(key!=='swivel'&&view.hand!==group)$(group==='left'?'camLeft':'camRight').click();
        }
        draw();
      };
      show(original);
      header.append(name,el('span','','spacer'),amount);
      wrap.append(header,input);holder.append(wrap);
    }
    $('tuneHelp').textContent=group==='body'
      ?'数值相对中枢姿态。腕部目标优先，必要时自动缩小身体偏移。'
      :'手指按自动弯曲比例增减。持件时会限制张开幅度。';
    if(scene.is3d)$(group==='body'?'full':group==='left'?'camLeft':'camRight').click();
    else draw();
  }
  function lock(value){
    for(const id of ['load','layoutTab','ieTab','studioTab'])$(id).disabled=value;
    for(const node of document.querySelectorAll('header a, #cellTab, .timeline, .plan'))node.inert=value;
    workspace.classList.toggle('tuning',value);
    $('tuner').hidden=!value;
  }
  function finish(commit){
    if(!tuning)return;
    if(commit) Motion.apply(run,tuning.delta,$('duration').value);
    Object.assign(view,tuning.view);
    if(scene.is3d){
      for(const b of $('views').children)b.setAttribute('aria-pressed',b.id===tuning.camera);
    }
    tuning=null;
    lock(false);sync();
    if(window.innerWidth<=900)$('workspace').scrollIntoView({block:'start'});
    $('intervene').focus({preventScroll:true});
  }
  $('intervene').onclick=()=>{
    if(locked()||tuning)return;
    run.pause();
    const delta=Motion.offsets(run);
    tuning={delta,view:{...view,hand:view.hand??null},camera:document.querySelector('#views [aria-pressed=true]')?.id};
    $('duration').value=Motion.active(delta)?run.correction.mode:'fade';
    $('tuneInfo').textContent=pad(run.index+1)+' · '+run.current.step.title+'  /  '+seconds(run.time)+' · '+
      (run.status==='check'?'仍需人工确认':'应用后由你继续播放');
    $('measure').hidden=true;$('kinematics').setAttribute('aria-expanded',false);
    lock(true);sync();controls(view.hand||'body');
    if(window.innerWidth<=900)$('workspace').scrollIntoView({block:'start'});
  };
  groupButtons.forEach(b=>b.onclick=()=>controls(b.dataset.group));
  $('clearGroup').onclick=()=>{
    tuning.delta[tuning.group]=Motion.zero()[tuning.group];controls(tuning.group);
  };
  $('cancelTune').onclick=()=>finish(false);
  $('commitTune').onclick=()=>finish(true);
  document.addEventListener('keydown',e=>{
    if(tuning&&!$('cellAudit').open&&e.key==='Escape'){e.preventDefault();finish(false)}
  });
  $('release').onclick=()=>{
    if(locked()||tuning)return;
    run.pause();Motion.apply(run,Motion.zero(),'fade');sync();
  };
  window.refreshMotion=pose=>{
    const delta=Motion.offsets(run),adjusted=Motion.active(delta);
    $('controlMode').textContent=tuning?'微调预览':preview!==null?'步末预览':!run.plan.hasHands?'仅提示':
      adjusted?(run.correction.mode==='hold'?'本轮修整中':'平滑交回中'):'中枢自动';
    $('controlMode').className=tuning||preview!==null||adjusted?'adjusted':'';
    $('intervene').disabled=!!tuning||locked();
    $('intervene').textContent=run.status==='running'?'暂停微调':'姿态微调';
    $('intervene').title=locked()?'请先返回双手作业执行位置或复位':'暂停作业，人工修整自动姿态';
    $('release').hidden=!!tuning||!adjusted||locked();
    $('liveMargin').textContent='当前随动余量 '+(Math.min(...pose.arms.map(a=>a.extensionMargin))*1000).toFixed(1)+' mm';
    $('limitMessage').hidden=pose.postureScale===1;
    if(pose.postureScale<1)$('limitMessage').textContent='已收小身体偏移，保留 '+(pose.postureScale*100).toFixed(0)+'%';
    const box=$('handFocus');
    box.hidden=!view.hand||!$('measure').hidden;
    if(!box.hidden){
      const arm=pose.arms[view.hand==='left'?0:1];
      if(!box.children.length){
        box.append(el('b',''));
        labels.forEach(l=>{
          const row=el('div','');
          row.append(el('span',l),el('i',''),el('small',''));box.append(row);
        });
      }
      box.firstChild.textContent=Work.titles[view.hand]+' · '+arm.fingers.gesture;
      box.style.setProperty('--side',view.hand==='left'?'#71c7ff':'#ff935b');
      arm.fingers.digits.forEach((d,i)=>{
        const row=box.children[i+1];
        row.children[1].style.setProperty('--bend',d.closure+'%');
        row.lastChild.textContent=Math.round(d.closure)+'%';
      });
    }
  };
  draw();
})();
