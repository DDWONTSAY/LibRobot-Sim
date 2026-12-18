/* A separate viewport keeps camera, step preview and manual offsets intact. */
(()=>{
  'use strict';
  const dialog=$('cellAudit'),status=$('auditStatus'),steps=$('auditSteps'),select=$('auditPairs');
  let generation=0,stage,check,report,pose,row,hit,drag;
  const camera={yaw:.32,pitch:.45,zoom:1};
  function draw(){
    if(!dialog.open||!row||$('auditResults').hidden)return;
    const frame=run.plan.steps[row.step-1],t=hit?.t??row.t??1;
    stage.draw(frame,t,camera,layout,pose??Motion.coordinate(Cell3D,frame,t,layout));
    const pin=$('auditPin');
    pin.hidden=!hit;
    if(hit){
      const [x,y]=stage.project(...hit.pointMm);
      pin.style.left=x+'px';pin.style.top=y+'px';
    }
    $('auditZoom').hidden=!stage.is3d||!hit;
    $('auditZoom').textContent=camera.focus?'全景':'定位';
  }
  function choose(){
    hit=row.hits[select.selectedIndex];
    camera.focus=hit?.pointMm;
    const frame=run.plan.steps[row.step-1],t=hit?.t??row.t??1;
    $('auditTime').textContent=pad(row.step)+' · '+row.title+'　'+seconds(frame.step.seconds*t)+' / '+seconds(frame.step.seconds);
    $('auditLocation').textContent=hit?
      (hit.kind==='vertex'?'顶点侵入 ':'包围区域重叠 ')+hit.depthMm.toFixed(2)+' mm　估计位置 XYZ ('+
      hit.pointMm.map(n=>n.toFixed(1)).join(', ')+') mm':
      (pose?'当前姿态':'显示步末姿态')+' · '+row.samples+' 个采样点未发现干涉';
    draw();
  }
  function show(item){
    row=item;
    for(const b of steps.children)b.setAttribute('aria-pressed',+b.value===row.step);
    select.hidden=!row.hits.length;
    select.replaceChildren(...row.hits.map((h,i)=>new Option((i+1)+' / '+row.hits.length+'　'+h.a+' × '+h.b+'　'+h.depthMm.toFixed(2)+' mm',i)));
    choose();
  }
  select.onchange=choose;
  $('auditZoom').onclick=()=>{camera.focus=camera.focus?null:hit.pointMm;draw()};
  function setup(){
    stage=Cell3D.station($('auditCanvas'));
    const canvas=$('auditCanvas');
    $('auditMode').textContent=stage.is3d?'3D · 拖动旋转':'2D · 俯视';
    if(stage.is3d){
      canvas.style.cursor='grab';
      canvas.onpointerdown=e=>{
        canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,...camera};
      };
      canvas.onlostpointercapture=()=>{drag=null};
      canvas.onpointermove=e=>{
        if(!drag)return;
        camera.yaw=drag.yaw-(e.clientX-drag.x)*.009;
        camera.pitch=Math.max(-.25,Math.min(1.52,drag.pitch+(e.clientY-drag.y)*.009));
        draw();
      };
    }
    new ResizeObserver(draw).observe(canvas);
  }
  function finish(){
    const rows=report.steps,flagged=rows.filter(r=>r.hits.length);
    report.samples=rows.reduce((sum,r)=>sum+r.samples,0);
    report.flaggedSteps=flagged.length;
    status.className=flagged.length?'flagged':'';
    status.textContent=(flagged.length?(pose?'当前姿态需复核':flagged.length+' / '+rows.length+' 步需复核'):'采样未发现干涉')+
      '　·　'+report.samples+' 个采样点';
    for(const item of rows){
      const b=el('button','');
      b.value=item.step;
      b.append(el('small',pad(item.step)),el('span',item.title),el('b',item.hits.length?item.hits.length+' 对':'—'));
      b.onclick=()=>show(item);steps.append(b);
    }
    $('auditResults').hidden=false;
    const first=flagged[0]||rows[0];
    show(first);
    steps.children[rows.indexOf(first)].scrollIntoView({block:'nearest',inline:'nearest'});
    $('auditSave').disabled=false;
  }
  async function start(current){
    const token=++generation;
    row=hit=pose=drag=null;camera.yaw=.32;camera.pitch=.45;
    $('auditPlan').setAttribute('aria-pressed',!current);
    $('auditNow').setAttribute('aria-pressed',current);
    $('auditResults').hidden=$('auditSave').disabled=true;
    steps.replaceChildren();
    status.className='';status.textContent='正在准备工位模型…';
    const source=current?(tuning?'微调预览':preview!==null?'步末预览':'仿真现场'):'标准轨迹 · 不含手动微调';
    $('auditSource').textContent=source;
    const {plan}=run;
    report={simulation:true,version:'0.34.0',name:plan.name,revision:plan.revision,
      mode:current?'pose':'plan',source,thresholdMm:CellCheck.threshold,layout,steps:[],
      zones:plan.design?.zones,parts:plan.design?.parts,fits:plan.design?.fits,
      axes:'mm, +X robot left, +Y up, +Z toward operator',
      method:'sampled vertices and primitive overlaps',scope:$('auditMain').querySelector('p').textContent};
    try{
      await new Promise(resolve=>setTimeout(resolve,20));
      if(!dialog.open||token!==generation)return;
      if(!stage)setup();
      check??=CellCheck.checker();
      if(current){
        const index=preview??run.index,frame=plan.steps[index],t=preview===null?run.offset/frame.step.seconds:1;
        pose=currentPose();
        report.stock=pose.stock;
        report.correction=tuning?.delta??(preview===null?Motion.offsets(run):Motion.zero());
        report.steps.push({step:index+1,title:frame.step.title,t,samples:1,hits:check(frame,t,layout,pose).map(h=>({...h,t}))});
      }else{
        for(const item of CellCheck.scan(plan,layout,check)){
          report.steps.push(item);
          status.textContent='正在检查　'+item.step+' / '+plan.steps.length+' 步';
          await new Promise(resolve=>setTimeout(resolve,0));
          if(!dialog.open||token!==generation)return;
        }
      }
      for(const r of report.steps){
        const frame=plan.steps[r.step-1];
        r.durationSeconds=frame.step.seconds;
        for(const h of r.hits)h.stepSeconds=h.t*r.durationSeconds;
      }
      finish();
    }catch(error){
      status.className='flagged';status.textContent='检查未完成 · '+error.message;
      $('auditResults').hidden=true;
    }
  }
  $('checkCell').onclick=()=>{
    const running=run.status==='running';
    if(running){run.pause();sync()}
    $('auditPause').textContent=running?'已暂停，关闭后可继续':'仅仿真 · 不推进作业';
    dialog.showModal();start(!!tuning||preview!==null);
  };
  $('auditPlan').onclick=()=>start(false);
  $('auditNow').onclick=()=>start(true);
  $('auditSave').onclick=()=>json(report,'workcell-'+report.mode+'-check.json');
  $('auditClose').onclick=()=>dialog.close();
  dialog.onclose=()=>{generation++;row=hit=pose=drag=report=null};
})();
