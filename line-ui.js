'use strict';
(()=>{
  const dialog=$('lineLab'),L=RobotLine,form=$('lineForm');
  const fields={},tools={},names={work:'执行',starved:'等料',blocked:'堵塞',check:'确认',refill:'补料',drain:'排空',done:'完成',response:'应对'};
  const colors={work:'#3382b6',starved:'#dab849',blocked:'#de6653',check:'#9173c7',refill:'#df8b40',drain:'#95a3ad',response:'#c54671'};
  const fmt=n=>Number(n.toFixed(3)).toLocaleString('zh-CN',{maximumFractionDigits:3});
  const percent=r=>+(100*r).toFixed(1)+'%';
  let source,sim,base,renderer,playing=false,time=0,animation,last,drag,close=false;
  const view={yaw:.22,pitch:.32,zoom:1,wide:false};
  const modes=[...$('pickModes').children];
  const presets=new Map();
  let policy='single',lastPick=null;
  function addPreset(key,doc){
    presets.set(key,doc);
    const option=new Option(doc.name,key);
    const existing=[...$('pickB').options].find(o=>o.value===key);
    if(existing)existing.replaceWith(option);else $('pickB').add(option);
  }
  function selectPolicy(value){
    policy=value;
    for(const b of modes)b.setAttribute('aria-pressed',b.dataset.policy===value);
    $('pickConfig').hidden=value==='single';
    $('pickCount').disabled=value==='single';
  }
  function resetPair(count){
    presets.clear();$('pickB').replaceChildren();
    for(const k of ['assembly','example','chest','multistage']){
      const doc=Work.documentOf(Sheets.compile(Sheets[k]()));
      addPreset(k,doc);
    }
    if($('pickB').selectedOptions[0].textContent===source.name)$('pickB').value='example';
    $('pickPriority').value='B';$('pickCount').value=Math.max(1,Math.floor(count/3));
    $('pickA').textContent='任务 A · '+source.name;
  }
  function selectedMix(){
    return {policy,priority:$('pickPriority').value,countB:$('pickCount').valueAsNumber,document:presets.get($('pickB').value)};
  }
  function field(parent,key,label,min,max,step='any'){
    const box=el('label',label),n=el('input','');
    Object.assign(n,{type:'number',id:'line-'+key,min,max,step,required:true});
    box.append(n);$(parent).append(box);fields[key]=n;
  }
  for(const args of [['count','批量 · 托',1,100,1],['rate','动作速率 · %',10,300],
    ['feed','上料间隔 · 秒',.01,1e6],['down','下游用时 · 秒',.01,1e6],
    ['incoming','前缓存 · 托',0,20,1],['outgoing','后缓存 · 托',0,20,1],
    ['check','每次确认 · 秒',0,3600],['refill','每件补料 · 秒',0,3600]])field('lineFields',...args);
  field('lineSizes','upper','上臂 · mm',260,420,1);field('lineSizes','fore','前臂 · mm',250,400,1);
  for(const [key,label] of [['left','左臂'],['right','右臂'],['grip','抓握'],['press','按压']]){
    const box=el('label',''),n=el('input','');n.type='checkbox';n.id='line-'+key;tools[key]=n;
    box.append(n,label);$('lineTools').append(box);
  }
  function populate(p){
    selectPolicy(p.mix?.policy||'single');
    if(p.mix){
      $('pickCount').value=p.mix.countB;$('pickPriority').value=p.mix.priority;
      const doc=p.mix.document;
      const match=[...presets].find(([,v])=>JSON.stringify(v)===JSON.stringify(doc));
      if(!match)addPreset('loaded',doc);
      $('pickB').value=match?.[0]||'loaded';
    }
    for(const [k,n] of Object.entries(fields))n.value=p[k];
    for(const [k,n] of Object.entries(tools))n.checked=p.profile[k];
    $('lineModel').value=p.profile.name;$('linePayload').value=p.profile.payload??'';
    $('lineProfile').textContent=p.profile.name;
  }
  function read(){
    const p={profile:{name:$('lineModel').value.trim()}};
    for(const [k,n] of Object.entries(fields))p[k]=n.valueAsNumber;
    for(const [k,n] of Object.entries(tools))p.profile[k]=n.checked;
    if($('linePayload').value)p.profile.payload=$('linePayload').valueAsNumber;
    if(policy!=='single')p.mix=selectedMix();
    return p;
  }
  function pause(){
    playing=false;cancelAnimationFrame(animation);
    $('linePlay').textContent=sim&&time>=sim.duration?'↺ 重播':'▶ 播放';
  }
  const drillButtons=[...$('drillActions').children],confirmed=new Set();
  let pending=null,handling=null;
  function history(){
    const decisions=sim.decisions||[];
    pending=decisions.find(f=>f.manual&&!confirmed.has(f.id));
    $('drillCount').textContent=decisions.length?decisions.length+' 次事件':'可在播放中触发';
    $('drillHistory').hidden=!decisions.length;
    $('drillNotice').textContent='';
    if(decisions.length)$('drill').open=true;
    const diff=x=>(x>0?'+':'')+fmt(x)+' s';
    $('drillLog').replaceChildren(...decisions.slice().reverse().map(f=>{
      const b=el('button',''),job=sim.jobs[f.cycle-1];
      const label=job.key?job.key+pad(job.id):'第 '+f.cycle+' 托';
      b.append(el('b',fmt(f.start)+' s · '+label+' · '+f.label),f.action,
        el('span',(f.manual?(confirmed.has(f.id)?'已确认 · ':'待人工确认 · '):'')+
          '整批 '+diff(f.extra)+' · 堵塞 '+diff(f.blocked)+(f.reordered?' · '+f.reordered+' 托换序':'')));
      b.onclick=()=>seek(f.start);
      return b;
    }));
    $('drillLog').scrollTop=0;
  }
  function gate(){
    const held=pending&&time>=pending.start;
    handling=sim.decisions?.find(f=>time>=f.start&&time<f.end);
    $('drillFinish').disabled=!handling||!!held;
    if(!held&&!$('responseAck').hidden)$('drillNotice').textContent='';
    $('responseAck').hidden=!held;
    $('linePlay').disabled=!!held;
    $('lineNext').disabled=!!held||time>=sim.duration;
    if(held){
      $('responseAck').textContent=pending.kind==='empty'?'确认已补料':'确认已移除障碍';
      $('drillNotice').textContent=pending.action+'。请在播放栏确认后继续。';
      $('lineStatus').textContent='等待人工';
      $('lineStep').textContent=pending.action;
      $('lfRobot').textContent='待处理';
    }
    for(const b of drillButtons)b.disabled=!!held||$('lineExport').disabled;
    const log=$('drillLog').children;
    for(const f of sim.decisions||[]){
      const b=log[log.length-1-f.id],active=String(time>=f.start&&time<f.end);
      if(b.getAttribute('aria-current')!==active)b.setAttribute('aria-current',active);
    }
  }
  $('drillFinish').onclick=()=>{
    if(handling){$('drillNotice').textContent='';seek(handling.end)}
  };
  $('responseAck').onclick=()=>{
    if(!pending||time<pending.start)return;
    confirmed.add(pending.id);history();draw();
    $('drillNotice').textContent='人工处理已确认，点播放继续。';
    $('linePlay').focus();
  };
  for(const b of drillButtons)b.onclick=()=>{
    const resume=playing;
    pause();
    try{
      const next=L.inject(sim,b.dataset.fault,time);
      const f=next.decisions.at(-1);
      apply(next,true);seek(f.start);
      if(resume&&!f.manual)$('linePlay').click();
    }catch(err){$('drillNotice').textContent=err.message}
  };
  $('drillClear').onclick=()=>{
    const {incidents,...params}=sim.settings;
    apply(L.simulate(source,params));
  };
  function show(s){
    const p=sim.settings;
    const label=p.mix?s.job.key+pad(s.job.id):'第 '+s.cycle+' 托';
    $('lineStatus').textContent=s.state==='done'?'整批完成':label+' · '+names[s.state];
    if(p.mix)showPick(s);
    $('lineStep').textContent=({done:'全部通过下游',starved:'等待上料',blocked:'等待下游腾出位置',drain:'等待末托完成',
      refill:'等待补料 · '+s.zone,check:'等待确认 · '+s.frame.step.check})[s.state]||s.frame.step.title;
    $('lfFeed').textContent=s.upstreamBlocked?'已满':s.feeder?'上料中':'结束';
    $('lfIn').textContent=s.incoming+' / '+p.incoming;
    $('lfRobot').textContent=names[s.state];
    $('lfOut').textContent=s.outgoing+' / '+p.outgoing;
    $('lfDown').textContent=s.jam?'堵塞':s.downstream?'处理中':s.state==='done'?'结束':'空闲';
    if(s.response){
      $('lineStatus').textContent=label+' · '+s.response.label;
      $('lineStep').textContent=s.response.action;
    }
    $('lfDone').textContent=s.completed+' / '+p.count;
    $('lineTime').textContent=fmt(time)+' / '+fmt(sim.duration)+' s';
    $('lineSeek').value=time;$('lineCursor').style.left=(time/sim.duration*100)+'%';
    gate();
  }
  function draw(){
    if(!dialog.open||!sim||!renderer||$('lineBody').hidden)return;
    const s=L.at(sim,time),cfg=s.frame.design.station;
    show(s);
    const cell=LineResponse.pose(Cell3D,s.response);
    const pose=Motion.coordinate(cell,s.frame,s.fraction,cfg);
    pose.stock=s.stock;
    renderer.draw(s.frame,s.fraction,{...view,line:{state:s,time,close},zoom:view.zoom*(close?1.50:1)},cfg,pose);
  }
  function seek(t){
    time=Math.max(0,Math.min(pending?.start??sim.duration,t));pause();draw();
  }
  function showPick(s){
    const j=s.job,waiting=s.state==='starved';
    const marker=waiting?-j.cycle:j.cycle;
    if(marker===lastPick)return;
    lastPick=marker;
    const list=$('pickQueue');
    for(const [i,b] of [...list.children].entries())b.setAttribute('aria-pressed',!waiting&&i===j.cycle-1);
    const b=list.children[j.cycle-1];
    if(b.offsetLeft<list.scrollLeft||b.offsetLeft+b.offsetWidth>list.scrollLeft+list.clientWidth)
      list.scrollLeft=b.offsetLeft-list.clientWidth*.3;
    $('pickReason').textContent=waiting?'等待来料，尚未选单':
      '第 '+j.cycle+' 次选单 · '+j.key+pad(j.id)+' · '+j.reason;
    const rows=$('pickOptions');rows.replaceChildren();
    if(waiting)return;
    for(const o of j.options){
      const row=el('div','');
      row.classList.toggle('picked',o.id===j.id);
      row.append(el('b',(o.id===j.id?'✓ ':'')+o.key+pad(o.id)),el('span','补 '+o.manual+' 件'),
        el('span','堵 '+fmt(o.block)+' s'),el('span','闲 '+fmt(o.idle)+' s'));
      rows.append(row);
    }
    const selected=rows.querySelector('.picked');
    rows.scrollTop=selected?selected.offsetTop-rows.offsetTop-25:0;
  }
  function dispatchSummary(){
    const mix=sim.settings.mix;
    lastPick=null;
    for(const id of ['pickWhy','pickRow','pickResult'])$(id).hidden=!mix;
    if(!mix)return;
    const jobs=sim.jobs,swaps=jobs.filter(j=>j.advanced);
    const diff=n=>Math.abs(n)<.0005?'不变':(n<0?'提前 ':'延后 ')+fmt(Math.abs(n))+' s';
    const result=$('pickResult');
    if(sim.decisions){
      result.textContent='含突发事件 · '+swaps.length+' 次调序 · 清除事件后可对照顺序混排。';
    }else if(mix.policy==='fifo'){
      result.textContent='按到达顺序执行 · 切换到自主调度可对照相同来料。';
    }else{
      result.textContent='对比顺序混排 · '+swaps.length+' 次调序 · 整批'+diff(sim.duration-sim.fifo.duration);
      const pair=el('div','','pickPair');
      for(const key of ['A','B']){
        const change=sim.delivered[key]-sim.fifo.delivered[key];
        const text=el('span',key+' 交付'+diff(change));
        if(change>0)text.className='later';
        text.title='顺序混排 '+fmt(sim.fifo.delivered[key])+' s → 自主调度 '+fmt(sim.delivered[key])+' s';
        pair.append(text);
      }
      result.append(pair);
    }
    if(mix.policy==='auto'&&sim.settings.incoming<2)$('pickResult').append('前缓存至少需要 2 个位置才有选择。');
    $('pickQueue').replaceChildren(...jobs.map(j=>{
      const b=el('button',j.key+pad(j.id));b.dataset.job=j.key;
      b.title=sim.tasks[j.key].plan.name+' · '+j.reason;
      b.classList.toggle('advanced',j.advanced);b.onclick=()=>seek(j.start);
      return b;
    }));
    $('pickJump').disabled=!swaps.length;
    $('pickJump').onclick=()=>seek((swaps.find(j=>j.start>time+.000001)||swaps[0]).start);
  }
  function tick(now){
    if(!playing||!dialog.open)return;
    const stop=pending?.start??sim.duration;
    // A frame timestamp can precede the click that started playback.
    time=Math.min(stop,time+Math.max(0,now-last)/1000*+$('lineSpeed').value);
    last=Math.max(now,last);draw();
    if(time>=stop)pause();else animation=requestAnimationFrame(tick);
  }
  $('linePlay').onclick=()=>{
    if(playing)return pause();
    $('drillNotice').textContent='';
    if(time>=sim.duration)time=0;
    playing=true;last=performance.now();$('linePlay').textContent='Ⅱ 暂停';animation=requestAnimationFrame(tick);
  };
  $('lineSeek').oninput=e=>seek(+e.target.value);
  $('lineNext').onclick=()=>seek(sim.events[L.at(sim,time).index].end);
  $('lineReset').onclick=()=>seek(0);
  const canvas=$('lineCanvas');
  canvas.onpointerdown=e=>{
    if(!e.isPrimary)return;
    canvas.setPointerCapture(e.pointerId);drag={...view,x:e.clientX,y:e.clientY};
  };
  canvas.onlostpointercapture=()=>drag=null;
  canvas.onpointermove=e=>{
    if(!drag||!e.isPrimary)return;
    view.yaw=drag.yaw+(drag.x-e.clientX)*.007;
    view.pitch=Math.max(.05,Math.min(1.4,drag.pitch+(e.clientY-drag.y)*.007));draw();
  };
  canvas.onwheel=e=>{
    e.preventDefault();view.zoom=Math.max(.55,Math.min(2.8,view.zoom*Math.exp(-e.deltaY*.001)));draw();
  };
  function camera(near){
    close=near;Object.assign(view,{yaw:.22,pitch:.32,zoom:1});
    $('lineView').textContent=near?'产线全景':'机器人近景';draw();
  }
  $('lineView').onclick=()=>camera(!close);
  function timeline(){
    if(!sim||!dialog.open||$('lineBody').hidden)return;
    const c=$('lineBands'),ctx=c.getContext('2d'),ratio=devicePixelRatio||1;
    c.width=Math.round(c.clientWidth*ratio);c.height=Math.round(c.clientHeight*ratio);
    const w=c.width/sim.duration,h=c.height/3;
    function bar(row,a,b,color){
      if(a>=b)return;
      ctx.fillStyle=color;
      ctx.fillRect(a*w,h*row+3*ratio,Math.max(.5,(b-a)*w-ratio),h-6*ratio);
    }
    for(const j of sim.arrivals||sim.jobs){
      bar(0,j.feedStart,j.ready,j.key==='B'?'#9982c1':'#71a9c7');bar(0,j.ready,j.admitted,colors.blocked);
    }
    for(const j of sim.jobs){
      bar(2,j.downStart,j.end,'#3b9b82');
    }
    for(const e of sim.events)bar(1,e.start,e.end,colors[e.state]);
    for(const f of sim.decisions||[]){
      if(f.kind==='jam')bar(2,f.start,f.end,colors.blocked);
      ctx.fillStyle=colors.response;
      ctx.fillRect(f.start*w,0,2*ratio,c.height);
    }
  }
  new ResizeObserver(()=>{timeline();draw()}).observe($('lineStage'));
  function compare(){
    const {settings:p,totals:t}=sim;
    const placeholder=!$('linePlaceholder').hidden;
    const values=[['整批用时',fmt(sim.duration)+' s'],['机器人利用率',percent(sim.utilization)],
      placeholder?['演示托数',p.count]:['折算托 / 小时',fmt(+sim.hourly.toFixed(1))]];
    $('lineMetrics').replaceChildren(...values.map(([label,value])=>{
      const div=el('div',label);div.append(el('strong',value));return div;
    }));
    const delta=(n,digits=2)=>(n>0?'+':'')+fmt(+n.toFixed(digits));
    const comparable=base.settings.mix?.countB===p.mix?.countB&&JSON.stringify(base.settings.mix?.document)===JSON.stringify(p.mix?.document);
    $('lineCompare').textContent=!comparable?'任务组合与基准不同，可将当前方案设为新基准。':base===sim?'当前为基准 · '+p.profile.name:
      '对比基准「'+base.settings.profile.name+'」 · '+(base.settings.count===p.count?'用时 '+delta(sim.duration-base.duration)+' s':'批量不同')+
      ' · 利用率 '+delta(100*(sim.utilization-base.utilization),1)+' 个百分点'+(placeholder?'':' · '+delta(sim.hourly-base.hourly,1)+' 托/小时');
    const lost={starved:Math.max(0,t.starved-sim.jobs[0].start),blocked:t.blocked,check:t.check,refill:t.refill};
    const reason=Object.keys(lost).sort((a,b)=>lost[b]-lost[a])[0];
    $('lineAdvice').textContent=(lost[reason]>.000001?({starved:'首托后等料',blocked:'下游堵塞',check:'等待确认',refill:'等待补料'})[reason]+'最多，累计 '+fmt(lost[reason])+' s。':'首托后无额外等待。')+
      '最小伸展余量 '+fmt(+sim.margin.toFixed(1))+' mm。';
    if(sim.trial){
      const saved=sim.duration-sim.trial.duration;
      $('lineAdvice').append(el('div','仅将机器人速率调到 '+fmt(sim.trial.rate)+'%，整批'+
        (saved>=.001?'可缩短 '+fmt(saved)+' s（'+percent(saved/sim.duration)+'）。':'用时基本不变。')));
    }
    $('lineLegend').replaceChildren();
    for(const [key,color] of Object.entries(colors)){
      if(key==='response'&&!t[key])continue;
      const b=el('button',names[key]+' '+fmt(t[key])+' s');
      b.style.setProperty('--band',color);b.disabled=!t[key];
      b.title='跳到下一段'+names[key];
      b.onclick=()=>{
        const e=sim.events.find(e=>e.state===key&&e.start>time)||sim.events.find(e=>e.state===key);
        if(e)seek(e.start);
      };
      $('lineLegend').append(b);
    }
    $('linePin').disabled=sim===base;
  }
  function dirty(message){
    $('lineMessage').textContent=message;
    $('lineExport').disabled=!!message;
    $('linePin').disabled=!!message||sim===base;
    $('lineRun').disabled=!message;
    if(sim)gate();
  }
  function apply(next,keep=false){
    sim=next;time=0;pause();
    if(!keep)confirmed.clear();
    history();
    const demo=/占位|仅供回放|时长仅供|时间仅供/;
    $('linePlaceholder').hidden=!(sim.tasks?Object.values(sim.tasks):[sim]).some(({plan})=>
      demo.test(JSON.stringify(plan.design.meta))||plan.steps.some(f=>demo.test(f.step.note)));
    $('lineSeek').max=sim.duration;
    populate(sim.settings);compare();dispatchSummary();dirty('');timeline();draw();
    $('lineScroll').scrollTop=0;
  }
  form.oninput=()=>{pause();dirty('参数已改，预览仍为上次结果')};
  for(const button of modes)button.onclick=()=>{
    selectPolicy(button.dataset.policy);pause();
    if(form.reportValidity())form.requestSubmit();
    else dirty('请检查输入，预览仍为上次结果');
  };
  $('pickLoad').onclick=()=>$('pickFile').click();
  $('pickFile').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file)return;
    pause();const token=++fileToken;
    try{
      if(file.size>512000)throw Error('作业 JSON 不能超过 500 KB');
      const text=await file.text();
      if(token!==fileToken||!dialog.open)return;
      const plan=Work.parse(text);
      Batch.validate(plan,2);
      const doc=Work.documentOf(plan);doc.design.pictures=[];
      addPreset('custom',doc);$('pickB').value='custom';
      form.oninput();
    }catch(err){
      if(token===fileToken)$('lineMessage').textContent='任务 B 读取失败 · '+err.message;
    }
  };
  $('lineOriginal').onclick=()=>{
    const {upper,fore,profile,rate}=L.defaults(source);
    fields.upper.value=upper;fields.fore.value=fore;fields.rate.value=rate;
    $('lineModel').value=profile.name;$('linePayload').value=profile.payload??'';
    for(const [k,n] of Object.entries(tools))n.checked=profile[k];
    form.oninput();
  };
  form.onsubmit=e=>{
    e.preventDefault();
    try{apply(L.simulate(source,read()))}
    catch(err){dirty(err.message+' · 保留上次结果')}
  };
  $('linePin').onclick=()=>{base=sim;compare()};
  $('lineRestore').onclick=()=>apply(base);
  $('lineExport').onclick=()=>json({format:'librobot.line/1',simulation:true,version:'0.34.0',unit:'seconds',output:'pallet',
    placeholder:!$('linePlaceholder').hidden,baseline:L.report(base),scenario:L.report(sim),
    acknowledgedIncidents:[...confirmed]},'robot-line.json');
  $('lineImport').onclick=()=>$('lineFile').click();
  let fileToken=0;
  $('lineFile').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file)return;
    pause();
    const token=++fileToken;
    try{
      if(file.size>32*1024*1024)throw Error('文件超过 32 MB');
      const report=JSON.parse(await file.text());
      if(token!==fileToken||!dialog.open)return;
      if(report.format!=='librobot.line/1'||!report.scenario?.settings)throw Error('请选择产线模拟导出的方案 JSON');
      const p=report.scenario.settings;
      const next=L.simulate(source,p);
      apply(next);
    }catch(err){
      if(token===fileToken)$('lineMessage').textContent='读取失败 · '+(err instanceof SyntaxError?'JSON 格式错误':err.message);
    }
  };
  let initialCount;
  $('lineOpen').onclick=()=>{
    run.pause();sync();dialog.showModal();
    $('lineBody').hidden=false;$('lineUnavailable').hidden=true;$('lineExport').hidden=$('lineImport').hidden=false;
    $('lineName').textContent=run.plan.name;
    try{
      if(source!==run.plan||initialCount!==run.target){
        const p=L.defaults(run.plan);
        if(run.target>1)p.count=Math.min(run.target,100);
        const next=L.simulate(run.plan,p);
        source=run.plan;base=next;sim=next;initialCount=run.target;
        $('lineArm').open=false;
        resetPair(p.count);
      }
      if(!renderer)renderer=Cell3D.station(canvas,LineStage);
      $('lineView').hidden=!renderer.is3d;
      $('lineHint').textContent=renderer.is3d?'拖动旋转 · 滚轮缩放':'二维工位 · 输送状态见下方';
      apply(sim);camera(false);
    }catch(err){
      $('lineBody').hidden=true;$('lineExport').hidden=$('lineImport').hidden=true;
      $('lineUnavailable').hidden=false;$('lineUnavailable').textContent=err.message;
    }
  };
  $('lineClose').onclick=()=>dialog.close();
  dialog.onclose=()=>{fileToken++;pause();drag=null};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
})();
