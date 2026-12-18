'use strict';
const MissionUI=(()=>{
  const M=Mission;
  let runner,draft,checked,serial=0;
  const editable=()=>!runner.live&&runner.state!=='done';
  function reset(){
    runner=new M.Runner(terminal);draft=null;checked=null;serial++;
  }
  function sample(){
    const part=terminal.carried?.name||terminal.parts[0]?.name;
    if(!part)return [{kind:'go',to:'B区'},{kind:'go',to:'起点'}];
    const to=terminal.parts.some(p=>p.at==='A区')?'工作台':'A区';
    return [...(terminal.carried?[]:[{kind:'pick',part}]),{kind:'place',part,to},{kind:'go',to:'起点'}];
  }
  function refresh(){
    if(!runner)return;
    const active=runner.status==='running',open=$('missionOpen'),strip=$('missionStatus');
    open.hidden=!terminal.world;
    open.disabled=!active&&(terminal.active||center.moving);
    strip.hidden=!terminal.world||runner.state==='idle';
    if(strip.hidden)return;
    strip.disabled=open.disabled;
    const n=runner.index,g=runner.current;
    const state={running:'执行中',paused:'已暂停',blocked:'需处理',confirm:'待确认',interrupted:'已接管',done:'已完成'}[runner.state];
    const text=state+'　'+(g?(n+1)+' / '+runner.goals.length+' · '+M.title(g):n+' / '+n)+
      (active?'　'+(runner.retried?'重新规划 · ':'')+runner.plan.detail:runner.state==='blocked'?'　'+runner.message:'');
    if(strip.textContent!==text)strip.textContent=text;
    if(strip.dataset.state!==runner.state)strip.dataset.state=runner.state;
    strip.title=active?'打开任务编排并暂停':'查看任务编排';
  }
  function note(text,error=false){
    $('missionNote').textContent=text;
    $('missionNote').classList.toggle('bad',error);
  }
  function invalidate(){
    checked=null;
    $('missionStart').disabled=true;
    note('预检通过后可执行。预检不会移动机器人。');
    for(const el of $('missionRows').querySelectorAll('.planned,.invalid,.reason'))el.remove();
  }
  function make(kind){
    const options=M.choices(terminal),part=terminal.carried?.name||options.parts[0]||'';
    if(kind==='go')return {kind,to:options.zones[1]||'起点'};
    if(kind==='wait')return {kind,seconds:1};
    if(kind==='check')return {kind};
    if(kind==='pick')return {kind,part};
    return {kind,part,to:options.stations.includes('A区')?'A区':options.stations[0]};
  }
  function element(tag,text,cls){
    const el=document.createElement(tag);if(cls)el.className=cls;
    if(text!=null)el.textContent=text;return el;
  }
  function table(){
    const options=M.choices(terminal),start=runner.index,edit=editable();
    const rows=$('missionRows');rows.replaceChildren();
    $('missionCount').textContent=runner.state==='idle'?draft.length+' 项目标':start+' / '+draft.length+' 已完成';
    $('missionProgress').hidden=runner.state==='idle';
    $('missionProgress').max=Math.max(1,draft.length);
    $('missionProgress').value=start;
    $('missionAdd').disabled=draft.length>=M.limit;
    $('missionSave').disabled=!draft.length;
    $('missionPreview').disabled=draft.length===start;
    draft.forEach((g,i)=>{
      const locked=i<start||!edit;
      const row=element('div',null,'missionRow'),fields=element('div',null,'missionFields');
      const index=element('b',String(i+1).padStart(2,'0'));
      row.append(index,fields);
      if(i<start)row.classList.add('verified');
      else if(i===start&&runner.state!=='idle')row.classList.add('active');
      function selectFor(key,caption,items){
        const input=element('select');
        input.setAttribute('aria-label','第 '+(i+1)+' 项'+caption);
        for(const value of items)input.add(new Option(key==='kind'?M.types[value]:value,value));
        if(!items.length)input.add(new Option('无可用工件',''));
        input.value=g[key]||'';
        input.onchange=()=>{
          invalidate();
          if(key==='kind'){draft[i]=make(input.value);table()}
          else g[key]=input.value;
        };
        fields.append(input);
      }
      if(locked){
        fields.append(element('strong',M.title(g)));
        const receipt=i<start?runner.history.find(h=>h.number===i+1&&h.event==='verified'):null;
        row.append(element('small',i<start?(g.kind==='check'?'✓ 已放行':'✓ 已验收'):i===start?(runner.state==='confirm'?'待放行':'当前'):'待执行'));
        if(receipt)row.append(element('small',receipt.detail+' · '+receipt.seconds.toFixed(1)+' s','receipt'));
        else if(i===start&&runner.plan)row.append(element('small','执行方案　'+runner.plan.detail,'receipt'));
      }else{
        selectFor('kind','任务',Object.keys(M.types));
        if('part' in g)selectFor('part','工件',options.parts);
        if('to' in g)selectFor('to','目标',g.kind==='go'?options.zones:options.stations);
        if(g.kind==='wait'){
          const input=element('input');
          Object.assign(input,{type:'number',min:'.1',max:'30',step:'.1',value:g.seconds});
          input.setAttribute('aria-label','第 '+(i+1)+' 项保持秒数');
          input.oninput=()=>{g.seconds=input.valueAsNumber;invalidate()};
          fields.append(input,' 秒');
        }
        if(g.kind==='check')fields.append(element('small','人工放行后继续'));
        const actions=element('div',null,'missionOps');
        for(const [name,label,delta,disabled] of [['上移','↑',-1,i===start],['下移','↓',1,i===draft.length-1],['删除','×',0,false]]){
          const b=element('button',label);
          b.disabled=disabled;b.title=name;b.setAttribute('aria-label',name+'第 '+(i+1)+' 项');
          b.onclick=()=>{
            draft.splice(i,1);if(delta)draft.splice(i+delta,0,g);
            invalidate();table();
          };
          actions.append(b);
        }
        row.append(actions);
      }
      rows.append(row);
    });
    if(!draft.length)rows.append(element('p','添加一项任务，或载入取件、放置和返回起点的示例。'));
  }
  function show(){
    const edit=editable();
    checked=null;
    $('missionScene').textContent=terminal.parts.map(p=>p.name+' · '+(p.at||Handling.hands[p.hand]+'持有')).join('　')||'当前场景没有工件';
    for(const id of ['missionAdd','missionPreview'])$(id).hidden=!edit;
    for(const id of ['missionSample','missionLoad'])$(id).hidden=runner.state!=='idle';
    $('missionTake').hidden=!runner.live;
    $('missionReport').hidden=!runner.history.length;
    $('missionNew').hidden=runner.live||runner.state==='idle';
    const start=$('missionStart');
    start.hidden=runner.state==='done';start.disabled=edit;
    start.textContent=runner.status==='confirm'?'确认并继续':runner.live?'继续执行':runner.resumable?'接续执行':'开始执行';
    table();
    note(runner.state==='paused'?'已暂停。接管后可修改剩余任务，关闭窗口会保留暂停状态。':
      runner.message||'预检通过后可执行。预检不会移动机器人。',runner.state==='blocked');
  }
  function open(){
    if(!terminal.world||$('missionOpen').disabled)return;
    if(runner.state==='running')$('pause').click();
    draft??=sample();
    show();$('mission').showModal();
    const active=$('missionRows').querySelector('.active');
    if(active)active.scrollIntoView({block:'nearest'});
    else document.querySelector('.missionBody').scrollTop=0;
  }
  function markError(e){
    note(Number.isInteger(e.row)?e.message.replace(/^任务 [0-9]+/,'任务 '+(runner.index+e.row+1)):e.message,true);
    const row=$('missionRows').children[runner.index+e.row];
    if(row){row.append(element('small',e.message.replace(/^任务 [0-9]+ · /,''),'invalid'));row.scrollIntoView({block:'nearest'})}
  }
  function preview(){
    invalidate();
    try{
      const plans=M.preview(terminal,draft.slice(runner.index));
      let distance=0;
      plans.forEach((p,i)=>{
        distance+=p.distance||0;
        const text=p.text==='站立'?'目标已满足 · 恢复站姿':p.detail;
        const row=$('missionRows').children[runner.index+i];
        row.append(element('small',(p.distance?'本段预计　':'预检　')+text,'planned'));
        if(p.reason)row.append(element('small','左右手对比　'+p.reason,'reason'));
      });
      checked=plans.map(p=>p.goal);
      note('预检通过 · '+plans.length+' 项待执行 · 合计预计行走 '+distance.toFixed(2)+' m');
      $('missionStart').disabled=false;
    }catch(e){markError(e)}
  }
  function reflect(){
    const g=runner.current;
    if(runner.status==='running'){
      const text=runner.plan.text;
      center.action='';pending=null;signal=null;
      $('commandText').value=text;
      if($('commandPanel').hidden)previewCommands();else $('commandTab').click();
      if(runner.plan.reason)log(runner.plan.reason,'指令');
      log('任务 '+(runner.index+1)+' · '+M.title(g)+' · '+runner.plan.detail+(runner.retried?' · 重新规划':''),'指令');
      announce();
    }else{
      pending=null;
      log(runner.message,runner.state==='blocked'?'中断':'反馈');
    }
    sync();render();
    if(runner.state==='confirm'&&!$('mission').open)open();
  }
  function settle(){
    if(runner.status!=='running')return;
    const i=runner.index;
    runner.settle();
    if(runner.index!==i)log('任务 '+(i+1)+' 验收通过','反馈');
    reflect();
  }
  function interrupt(reason){
    if(!runner.live)return;
    runner.interrupt(reason);pending=null;refresh();
  }
  function init(){
    reset();
    $('missionOpen').onclick=$('missionStatus').onclick=open;
    $('missionClose').onclick=()=>$('mission').close();
    $('mission').onclose=()=>{serial++};
    $('missionAdd').onclick=()=>{
      draft.push(make('go'));invalidate();table();
      $('missionRows').lastElementChild.scrollIntoView({block:'nearest'});
    };
    $('missionSample').onclick=()=>{draft=sample();show()};
    $('missionNew').onclick=()=>{
      const previous=draft;
      reset();draft=previous.length?previous:sample();show();refresh();
    };
    $('missionTake').onclick=()=>{
      interrupt('人工接管');sync();render();show();
    };
    $('missionPreview').onclick=preview;
    $('missionStart').onclick=()=>{
      try{
        if(runner.state==='paused'){
          $('mission').close();$('pause').click();return;
        }
        if(runner.state==='confirm')runner.confirm();
        else{
          if(!checked)return;
          runner.start(checked,runner.resumable);
        }
        draft=runner.goals.map(g=>({...g}));
        if(runner.state==='confirm')show();else $('mission').close();
        reflect();
      }catch(e){markError(e)}
    };
    function save(file,data){
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
      a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
    }
    $('missionReport').onclick=()=>save('librobot-mission.json',runner.report());
    $('missionSave').onclick=()=>{
      try{
        const goals=draft.map(g=>M.goal(g,M.choices(terminal)));
        save('librobot-goals.json',{format:'librobot-goals-1',goals});
      }catch(e){note(e.message,true)}
    };
    $('missionLoad').onclick=()=>$('missionFile').click();
    $('missionFile').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';if(!file)return;
      const id=++serial;
      try{
        if(file.size>32768)throw Error('任务文件不能超过 32 KB');
        const doc=JSON.parse(await file.text());
        if(id!==serial||runner.state!=='idle'||!$('mission').open)return;
        if(doc?.format!=='librobot-goals-1'||!Array.isArray(doc.goals)||!doc.goals.length||doc.goals.length>M.limit)
          throw Error('请选择含 1 至 16 项任务的清单');
        draft=doc.goals.map(g=>M.goal(g,M.choices(terminal)));
        show();
      }catch(err){if(id===serial)note('导入失败 · '+err.message,true)}
    };
  }
  return {init,reset,refresh,settle,interrupt,get runner(){return runner}};
})();
