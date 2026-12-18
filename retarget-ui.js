'use strict';
(()=>{
  const dialog=$('binDialog'),stage=$('binStage'),select=$('binSelect');
  const x=$('binX'),z=$('binZ'),result=$('binResult'),apply=$('binApply');
  const camera={yaw:0,pitch:.72,zoom:1,bin:true};
  let viewport,bins,bin,proposal,resume,dragging,animation,owner;
  const point=(a,b)=>viewport.project(a,layout.height+18,b);
  const labels=()=>$('binHandles').children;
  const coords=()=>[x.valueAsNumber,z.valueAsNumber];
  function draw(phase=1){
    if(!dialog.open||!viewport||!bin)return;
    const frame=proposal?.frame||run.current,t=run.offset/frame.step.seconds;
    const pose=proposal?proposal.pose(phase):currentPose();
    pose.stock=run.stock;
    viewport.draw(frame,t,camera,frame.design.station,pose);
    const [a,b]=coords(),valid=Number.isFinite(a)&&Number.isFinite(b);
    const pos=valid?point(a,b):point(bin.x,bin.z);
    function rectangle(X,Z){
      return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>
        point(X+u*bin.w/2,Z+v*bin.d/2).join(',')).join(' ');
    }
    $('binOld').setAttribute('points',rectangle(bin.x,bin.z));
    $('binNew').setAttribute('points',valid?rectangle(a,b):'');
    const [ox,oy]=point(bin.x,bin.z);
    for(const [key,val] of Object.entries({x1:ox,y1:oy,x2:pos[0],y2:pos[1]}))$('binArrow').setAttribute(key,val);
    for(const [i,q] of bins.entries()){
      const button=labels()[i],active=q===bin;
      const [u,v]=active&&valid?point(a,b+q.d/2):point(q.x,q.z+q.d/2);
      button.style.left=Math.max(24,Math.min(stage.clientWidth-24,u))+'px';
      button.style.top=Math.max(17,Math.min(stage.clientHeight-17,v+16))+'px';
      button.setAttribute('aria-pressed',active);
    }
  }
  function update(){
    const [a,b]=coords(),same=a===bin.x&&b===bin.z;
    proposal=null;
    $('binUndo').disabled=same;
    result.className='';
    if(same)result.textContent='拖动标记或输入坐标，预览新的取料位置。';
    else try{
      if(Math.abs(a)>1100||b<148||b>1148)throw Error('坐标超出台面，请调整位置。');
      proposal=Retarget.prepare(run,bin.id,a,b);
      const distance=Math.hypot(a-bin.x,b-bin.z);
      result.className='pass';
      result.textContent='可达 · 移动 '+(+distance.toFixed(1))+' mm';
      result.append(el('span','采样最小伸展余量 '+proposal.info.marginMM+' mm'));
    }catch(e){
      result.className='fail';result.textContent=e.message+' · 原位置已保留';
    }
    stage.classList.toggle('invalid',!same&&!proposal);
    apply.disabled=!proposal;
    draw();
  }
  function choose(q){
    bin=q;select.value=q.id;
    x.value=q.x;z.value=q.z;
    $('binOrigin').textContent='原位 ('+q.x+', '+q.z+') mm';
    const next=Retarget.upcoming(run,q.id);
    $('binNext').textContent=next?'第 '+next.cycle+' 轮 · 第 '+next.step+' 步 · '+Work.titles[next.hand]+'取 '+q.code:
      '本批没有后续取料';
    update();
  }
  function handle(q){
    const b=el('button',q.id);
    b.title=q.name+' · 拖动或使用方向键移动 10 mm';
    b.setAttribute('aria-label','移动 '+q.id+' '+q.name);
    b.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||animation)return;
      if(q!==bin)choose(q);
      const [u,v]=point(0,0);
      dragging={id:e.pointerId,px:e.clientX,py:e.clientY,x:x.value===''?q.x:x.valueAsNumber,z:z.value===''?q.z:z.valueAsNumber,
        dx:point(1000,0)[0]-u,dz:point(0,1000)[1]-v};
      b.setPointerCapture(e.pointerId);
    };
    b.onpointermove=e=>{
      const g=dragging;
      if(!g||g.id!==e.pointerId||!b.hasPointerCapture(g.id))return;
      const snap=(start,v,min,max)=>Math.max(min,Math.min(max,start+Math.round(v/10)*10));
      const a=snap(g.x,(e.clientX-g.px)*1000/g.dx,-1100,1100);
      const c=snap(g.z,(e.clientY-g.py)*1000/g.dz,148,1148);
      if(x.valueAsNumber===a&&z.valueAsNumber===c)return;
      x.value=a;z.value=c;update();
    };
    b.onlostpointercapture=()=>dragging=null;
    b.onclick=()=>{if(q!==bin)choose(q)};
    b.onkeydown=e=>{
      const shift={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]}[e.key];
      if(!shift)return;
      e.preventDefault();
      if(q!==bin)choose(q);
      x.value=x.valueAsNumber+shift[0];z.value=z.valueAsNumber+shift[1];update();
    };
    return b;
  }
  function reason(){
    if(!run.stock||!run.plan.design.zones.some(q=>q.kind==='料位'))return '请加载带料位的双手作业';
    if(tuning||preview!==null||!$('trial').hidden)return '请先返回原作业执行位置';
    if(!Retarget.allowed(run)&&run.status!=='running')return '请先处理确认项或复位';
    return '';
  }
  window.refreshBin=()=>{
    const message=reason(),button=$('moveBin');
    button.disabled=!!message;button.title=message||'暂停并调整取料位置，保留执行进度';
  };
  $('moveBin').onclick=()=>{
    if(reason())return;
    owner=run;resume=run.status==='running';run.pause();sync();
    bins=run.plan.design.zones.filter(q=>q.kind==='料位');
    bins.sort((a,b)=>{
      const rank=q=>{const n=Retarget.upcoming(run,q.id);return n?n.cycle*1000+n.step:Infinity};
      return rank(a)-rank(b);
    });
    select.replaceChildren(...bins.map(q=>new Option(q.id+' · '+q.name+' · 库存 '+run.stock[q.id].qty,q.id)));
    $('binContext').textContent='第 '+run.cycle+' 轮 · '+run.current.step.title;
    $('binClock').textContent='工序暂停在 '+seconds(run.time);
    $('binHandles').replaceChildren(...bins.map(handle));
    apply.textContent=resume?'应用并继续':'应用位置';
    dialog.showModal();
    if(!viewport)viewport=Cell3D.station($('binCanvas'));
    choose(bins[0]);
  };
  $('binUndo').onclick=()=>choose(bin);
  x.oninput=z.oninput=update;
  select.onchange=()=>choose(bins[select.selectedIndex]);
  $('binCancel').onclick=()=>dialog.close();
  function unlock(){
    cancelAnimationFrame(animation);animation=null;
    $('binBody').inert=false;dragging=null;
  }
  dialog.onclose=()=>{unlock();proposal=bin=owner=null};
  apply.onclick=()=>{
    if(animation||!proposal||owner!==run)return;
    const action=proposal;
    const finish=()=>{
      unlock();
      if(!dialog.open||owner!==run)return;
      try{action.commit()}catch(e){result.className='fail';result.textContent=e.message;return}
      dialog.close();
      loadPlan(run.plan,run);
      if(resume&&!document.hidden){run.play(run.once);sync()}
    };
    if(action.shift<.0001||matchMedia('(prefers-reduced-motion: reduce)').matches)return finish();
    $('binBody').inert=true;apply.disabled=true;
    result.textContent='按新位置调整腕点…';
    const start=performance.now();
    function tick(now){
      if(!dialog.open)return;
      const phase=Math.max(0,Math.min(1,(now-start)/750));
      draw(phase);
      if(phase===1)finish();else animation=requestAnimationFrame(tick);
    }
    animation=requestAnimationFrame(tick);
  };
  new ResizeObserver(()=>{if(!animation)draw()}).observe(stage);
  refreshBin();
})();
