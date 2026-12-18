'use strict';
(function(){
  let study,trialSource=null,editing;
  const labels={E:'取消',C:'合并',R:'重排',S:'简化'};
  const categoryNames={operate:'操作',move:'移动',hold:'保持',wait:'等待'};
  const fmt=v=>Number(v.toFixed(3)).toLocaleString('zh-CN',{maximumFractionDigits:3});
  const pct=n=>Number((n*100).toFixed(1))+'%';
  const sec=n=>fmt(n)+' s';
  const btn=(name,fn,cls='')=>{
    const b=el('button',name,cls);b.onclick=fn;return b;
  };
  function showStudy(open){
    run.pause();
    if(trialSource){
      loadPlan(trialSource.plan,trialSource);
      trialSource=null;
    }
    $('trial').hidden=true;
    $('workspace').hidden=open;$('ie').hidden=!open;
    $('ieTab').setAttribute('aria-pressed',open);
    $('cellTab').setAttribute('aria-pressed',!open);
    $('load').hidden=open;
    $('edit').hidden=false;
    if(open){
      if(!study||study.source!==run.plan)study=new IE.Study(run.plan);
      render();
    }else{makeChart(run.plan);sync()}
    window.scrollTo(0,0);
  }
  $('ieTab').onclick=()=>showStudy(true);
  $('backToStudy').onclick=()=>showStudy(true);
  $('cellTab').onclick=()=>{if(!$('ie').hidden||trialSource)showStudy(false)};
  $('tryDraft').onclick=()=>{
    const draft=Work.compile(study.draft());
    Cell3D.validatePath(draft,layout);
    trialSource=run;
    $('workspace').hidden=false;$('ie').hidden=true;
    $('trial').hidden=false;$('edit').hidden=true;
    $('ieTab').setAttribute('aria-pressed',false);
    $('cellTab').setAttribute('aria-pressed',true);
    loadPlan(draft);window.scrollTo(0,0);
  };
  $('saveDraft').onclick=()=>json(study.draft(),'ie-draft.json');
  $('report').onclick=()=>json({...study.report(),layout},'ie-report.json');
  $('reportCSV').onclick=()=>download('\ufeff'+IE.reportCSV(study.report()),'ie-report.csv','text/csv;charset=utf-8');
  $('undo').onclick=()=>{study.history.pop();render()};
  $('original').onclick=()=>{study.history.length=0;render()};
  function setParameters(data){
    for(const key in IE.defaults)$(key).value=data[key];
  }
  $('parameters').onclick=()=>{setParameters(study.options);$('settings').showModal()};
  $('defaultParams').onclick=()=>setParameters(IE.defaults);
  $('params').onsubmit=e=>{
    e.preventDefault();
    const options={};
    for(const key in IE.defaults)options[key]=$(key).valueAsNumber;
    IE.analyze(study.plan,options);
    study.options=options;$('settings').close();render();
  };
  document.querySelectorAll('[data-dismiss]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
  function change(index,kind){
    editing={index,kind};
    const a=study.plan.steps[index].step,b=study.plan.steps[index+1]?.step;
    const pair=kind==='C'||kind==='R';
    $('editTitle').textContent=kind+' · '+labels[kind]+'工序';
    const caution={
      E:'将移除这段双手等待。请先核实是否存在设备加工、冷却或其他必要等待。',
      C:'将左右动作放在同一时间段，保留第二步的确认项。请核对先后依赖、工装空间和干涉风险。',
      R:'交换两步的顺序。软件校验抓放顺序，仍需人工核对工艺依赖。',
      S:'请输入改善后的预计时长。该数值仅用于试算，不能替代现场测时。'
    };
    $('editDescription').textContent=pad(index+1)+' '+a.title+(pair?' / '+b.title:'')+' · '+sec(a.seconds)+'。'+caution[kind];
    $('secondsField').hidden=kind!=='S';
    $('faster').disabled=kind!=='S';
    $('faster').max=(a.seconds-.01).toFixed(2);
    $('faster').value='';
    $('editError').textContent='';
    $('alter').showModal();
  }
  $('adjust').onsubmit=e=>{
    e.preventDefault();
    const {index,kind}=editing;
    try{
      study.apply(index,kind,$('faster').valueAsNumber);
      $('alter').close();render();
    }catch(err){$('editError').textContent=err.message}
  };
  function metrics(m){
    const {demand,units,minutes,allowance}=study.options;
    const cards=[
      ['作业周期',fmt(m.cycle),'秒',(m.mod?m.mod+' MOD · ':'')+m.steps+' 道工序 · '+m.checks+' 项确认'],
      ['标准工时',fmt(m.perUnit),'秒 / 件','宽放率 '+allowance+'% · '+units+' 件 / 周期'],
      ['需求节拍',fmt(m.takt),'秒 / 件',minutes+' 分钟 · 需求 '+fmt(demand)+' 件'],
      ['理论班产能',fmt(m.capacity),'件',m.gap<0?'距需求还差 '+fmt(-m.gap)+' 件':m.gap?'超出需求 '+fmt(m.gap)+' 件':'恰好满足需求']
    ];
    $('metrics').replaceChildren();
    cards.forEach(([label,value,unit,desc],i)=>{
      const card=el('div','','panel metric'),v=el('div',value);
      v.append(el('small',unit));
      card.append(el('span',label),v,el('small',desc,i===3?(m.gap<0?'loss':'gain'):''));
      $('metrics').append(card);
    });
    $('assumptions').textContent='按计划时长估算，未计人工确认耗时、异常停机或不良损失。草案仅供仿真，重新加载作业或关闭窗口前请下载保存。';
  }
  function balance(m){
    const holder=$('alloc'),keys=$('keys');
    holder.replaceChildren();keys.replaceChildren();
    if(!m.hands){
      holder.append(el('p','文字 SOP 未记录左右手动作，无法计算分手用时。请在作业表中补充左手和右手两列。'));return;
    }
    for(const [key,title] of Object.entries(categoryNames))keys.append(el('span',title,key));
    for(const side of Work.hands){
      const stats=m.hands[side],row=el('div','','handLine'),bar=el('div','','stack');
      row.append(el('strong',Work.titles[side]),bar,el('b',pct(stats.utilization)));
      for(const [key,title] of Object.entries(categoryNames)){
        const n=stats[key];if(!n)continue;
        const block=el('div',n/m.cycle>.11?sec(n):'',key);
        block.style.width=(n/m.cycle*100)+'%';block.title=title+' '+sec(n)+' · '+pct(n/m.cycle);
        bar.append(block);
      }
      holder.append(row);
    }
    const info=el('div','','balanceInfo');
    for(const [key,title] of [['bothMoving','双手同时动作'],['oneWaiting','单手等待'],['bothWaiting','双手等待']]){
      const label=el('span',title);label.append(el('b',sec(m.hands[key])));info.append(label);
    }
    holder.append(info,el('small','条末为占用率，保持计入占用。双手同时动作仅统计两手都在移动或操作的时间。'));
  }
  function comparison(before,after){
    const table=$('deltas');
    table.replaceChildren();
    const fields=[['cycle','周期 (s)'],['perUnit','工时 (s/件)'],['capacity','班产 (件)'],['steps','工序数']];
    if(before.hands)fields.push(['wait','合计等待 (手·秒)']);
    for(const [key,name] of fields) {
      const read=m=>key==='wait'?m.hands.left.wait+m.hands.right.wait:m[key];
      const a=read(before),b=read(after),diff=+(b-a).toFixed(6);
      const tr=el('tr','');
      tr.append(el('td',name),el('td',fmt(a)),el('td',fmt(b)),
        el('td',diff?(diff>0?'+':'')+fmt(diff):'—',diff?((key==='capacity'?diff:-diff)>0?'gain':'loss'):''));
      table.append(tr);
    }
    const diff=before.cycle-after.cycle;
    $('changeCount').textContent=diff>0?'周期缩短 '+pct(diff/before.cycle):'同一班次参数';
  }
  function breakdown(plan,ideas){
    const table=$('breakdown');
    table.replaceChildren();
    $('ieStepCount').textContent=plan.steps.length+' 步';
    const max=Math.max(...plan.steps.map(f=>f.step.seconds));
    plan.steps.forEach(({step:s},index)=>{
      const tr=el('tr',''),label=el('td',s.title);
      label.title=s.note||s.title;
      if(s.check){
        const gate=el('span','确认','gate');gate.title=s.check;label.append(gate);
      }
      tr.append(el('td',pad(index+1)),label);
      for(const key of Work.hands)tr.append(el('td',[s[key]||'—',s[key+'Target'],s[key+'Mod']].filter(Boolean).join(' · '),s[key]==='等待'?'loss':''));
      const time=el('td',fmt(s.seconds)),share=el('td',pct(s.seconds/plan.duration)),actions=el('td','');
      const rule=el('div','','share');rule.style.width=(s.seconds/max*100)+'%';share.prepend(rule);
      const options=el('select','');
      options.setAttribute('aria-label','第 '+(index+1)+' 步改善');
      options.add(new Option('调整',''));
      const next=plan.steps[index+1]?.step;
      for(const [kind,text] of Object.entries(labels)){
        const item=new Option(kind+' '+text,kind);
        item.disabled=kind==='R'?(!next||!!s.check||!!next.check):kind==='S'?!!plan.mod||s.seconds<=.1:!ideas.some(i=>i.index===index&&i.kind===kind);
        options.add(item);
      }
      options.onchange=()=>{if(options.value)change(index,options.value);options.value=''};
      actions.append(options);tr.append(time,share,actions);table.append(tr);
    });
  }
  function propose(ideas){
    const holder=$('proposals'),history=$('changes');
    holder.replaceChildren();history.replaceChildren();
    for(const {kind,index,saving} of ideas){
      const item=el('div','','idea'),name=el('strong',kind+' · '+labels[kind]+' '+pad(index+1)+(kind==='C'?' 与 '+pad(index+2):''));
      const header=el('div','','row');
      header.append(name,el('span','可试算 −'+sec(saving),'gain'));
      item.append(header,el('p',kind==='C'?'两步等时且左右手动作互补。若工艺允许，可改为同步执行。':'两手同时等待。请核对工艺是否确实需要这段时间。'),
        btn('查看建议 →',()=>change(index,kind)));
      holder.append(item);
    }
    if(!ideas.length)holder.append(el('p',study.plan.hasHands?'未发现可直接试算的等待或互补步骤。':'文字 SOP 只支持重排和简化试算。'));
    holder.append(el('small','可在工序明细中选择 E 取消、C 合并、R 重排或 S 简化。建议可能重叠，逐项试算后重新计算。'));
    for(const {change:c} of study.history.slice().reverse()){
      const line=el('div','', 'change');
      line.append(el('b',c.kind),el('span',labels[c.kind]+' · '+c.affected.join(' / ')),el('small',sec(c.before)+' → '+sec(c.after)));
      history.append(line);
    }
  }
  function fieldSummary(){
    const data=$('fieldData'),f=study.field;
    data.replaceChildren();$('fieldClear').hidden=!f;
    $('fieldSource').textContent=f?({demo:'合成示例',camera:'采集设备',file:'本地录像'}[f.source]+(f.linked?' · 已关联':' · 人工匹配')):'';
    if(!f)return;
    const values=el('div','','fieldValues');
    for(const [name,value] of [['候选周期',f.cycles],['均值',sec(f.mean)],['中位数',sec(f.median)],['范围',sec(f.min)+' – '+sec(f.max)],['均值 − 原作业',sec(f.delta)],['均值 − 草案',sec(f.mean-study.plan.duration)]]){
      const box=el('div','');box.append(el('small',name),el('strong',String(value)));values.append(box);
    }
    data.append(values);
    if(f.pose){
      if(f.pose.interrupted||!f.pose.frames)data.append(el('div','骨架采样不完整，请核查可见帧数。','loss'));
      const lines=el('div','','fieldAreas');
      f.pose.areas.forEach((a,i)=>{
        const line=el('div','');
        const name=['左区','右区','出料区'][i];
        line.append(el('b',[name,a.label===name?'':a.label,a.zone,a.code].filter(Boolean).join(' · ')));
        for(const h of [0,1])line.append(el('span',(h?'右腕 ':'左腕 ')+a.entries[h]+' 次 / '+sec(a.seconds[h])));
        lines.append(line);
      });
      data.append(lines,el('small','全段腕部可见帧数（左 / 右） '+f.pose.seen.join(' / ')+'，共分析 '+f.pose.frames+' 帧。已排除 '+f.pose.excluded+' 次进区。进区记录不代表实际取放。'));
    }
    data.append(el('small','候选周期与单轮计划对照。原作业、MOD 和草案产能保持原计算口径。'));
  }
  $('fieldLoad').onclick=()=>$('fieldFile').click();
  $('fieldClear').onclick=()=>{delete study.field;$('fieldError').textContent='';fieldSummary()};
  $('fieldFile').onchange=async e=>{
    const file=e.target.files[0],target=study;e.target.value='';if(!file)return;
    try{
      if(file.size>32*1024*1024)throw Error('记录超过 32 MB，请缩短采样或取消导出坐标');
      const report=JSON.parse(await file.text());
      if(study!==target)return;
      const f=Wrist.compare(report,target.source);
      if(!f.linked&&!confirm('记录没有完整的作业和版次信息。请核实工序与周期边界，确认与当前原作业对照吗？'))return;
      target.field=f;$('fieldError').textContent='';fieldSummary();
    }catch(err){$('fieldError').textContent=err instanceof SyntaxError?'请选择现场分析导出的 JSON 文件':err.message}
  };
  function render(){
    $('fieldError').textContent='';fieldSummary();
    const before=IE.analyze(study.source,study.options),after=IE.analyze(study.plan,study.options);
    $('ieName').textContent=study.plan.name;
    $('ieRevision').textContent='REV '+study.source.revision+' / '+(study.history.length?'草案 '+pad(study.history.length):'原作业');
    for(const key of ['tryDraft','undo','original','saveDraft'])$(key).disabled=!study.history.length;
    metrics(after);balance(after);comparison(before,after);
    const ideas=IE.suggestions(study.plan);
    breakdown(study.plan,ideas);propose(ideas);
  }
  if(location.hash==='#field')window.addEventListener('load',()=>{
    try{
      const saved=JSON.parse(sessionStorage.getItem('librobot-field'));
      sessionStorage.removeItem('librobot-field');
      if(!saved)return;
      const plan=Work.compile(saved.plan);
      if(plan.duration!==saved.summary.standard)throw Error('标准不一致');
      loadPlan(plan);showStudy(true);
      study.field=saved.summary;fieldSummary();
    }catch{
      showStudy(true);$('fieldError').textContent='现场摘要恢复失败，请重新打开原作业并导入记录。';
    }
  });
})();
