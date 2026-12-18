'use strict';
(function(){
  const dlg=$('batch'),count=$('batchCount'),tabs=[...$('batchTabs').children],box=$('batchDetails');
  const fixed=()=>!run.canConfigure;
  const num=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:4});
  const cell=v=>el('td',typeof v==='number'?num(v):v??'—');
  let tab=0,valid=false;
  function table(headers,rows,flags=[]){
    const t=el('table',''),head=t.createTHead().insertRow(),body=t.createTBody();
    for(const title of headers)head.append(el('th',title));
    rows.forEach((values,i)=>{
      const tr=body.insertRow();if(flags[i])tr.className='attention';
      for(const v of values)tr.append(cell(v));
    });
    box.replaceChildren(rows.length?t:el('p','暂无记录'));
  }
  function render(){
    const n=count.valueAsNumber;
    const message=$('batchMessage'),metrics=$('batchMetrics'),hint=$('batchHint');
    tabs.forEach((b,i)=>b.setAttribute('aria-pressed',i===tab));
    const lock=fixed();
    count.disabled=lock;
    for(const b of dlg.querySelectorAll('[data-count]'))b.disabled=lock;
    $('batchLock').textContent=lock?'修改轮数前请保存记录并复位':'可设置 1 至 999 轮';
    $('batchSet').textContent=lock?'返回作业':'应用批次';
    box.replaceChildren();metrics.replaceChildren();hint.textContent='';valid=false;
    try{
      const {plan:p,ledger,products,completed,elapsed,approved}=Batch.report(run,n);
      const mismatch=p.bom.filter(q=>q.difference).length;
      const notices=[];
      if(p.first)notices.push('第 '+p.first.cycle+' 轮第 '+p.first.step+' 步，'+p.first.zone+' 首次需人工补入 '+p.first.code);
      if(mismatch)notices.push(mismatch+' 项 BOM 用量与计划抓取不一致');
      message.className=notices.length?'attention':'';
      message.textContent=notices.join('　·　')||'按当前库存和补料规则，预计全批无需人工补料。';
      const values=[['完成轮次',completed+' / '+n],['计划用时',num(p.seconds)+' 秒'],['原料取件',num(p.demand)+' 件'],['需人工补料',num(p.manual)+' 件'],['已通过确认',approved+' / '+p.checks]];
      for(const [label,value] of values){
        const block=el('div',label);block.append(el('strong',value));metrics.append(block);
      }
      if(tab===0){
        table(['料位','零件','方式','初始','需取','备用调入','自动补入','人工补入','首缺轮次'],
          p.byZone.map(z=>[z.id+' · '+z.name,z.code,z.mode,z.initial,z.demand,z.reserve,z.auto,z.manual,z.first]),p.byZone.map(z=>z.manual>0));
        hint.textContent='按全批初始库存预计。'+(p.mod?'每轮 '+run.plan.mod+' MOD，全批 '+num(p.mod)+' MOD。':'')+'单轮周期 '+num(run.plan.duration)+' 秒，不计人工确认与补料等待。各轮沿用库存。';
      }else if(tab===1){
        table(['零件','名称','BOM 需求','计划抓取','抓取 − 需求'],p.bom.map(z=>[z.code,z.name,z.expected,z.planned,z.difference]),p.bom.map(z=>z.difference!==0));
        hint.textContent='按每轮一套 BOM 核对。差额只作提示，不自动更改用量或取放动作。';
      }else if(tab===2){
        table(['区域','名称','类型','零件','初始','当前','预计期末','待装底件'],ledger.map(z=>[z.id,z.name,z.kind,z.code,z.initial,z.current,z.expected,z.base]));
        hint.textContent='期末按所有确认通过、缺料均已补齐估算。区域库存含暂存队列，不含手持件。待装底件单列。';
      }else if(tab===3){
        table(['层级','区域','组合','计划产出','计划取用','实际产出','实际取用','当前结存'],
          products.map(q=>[q.stage,q.zone,q.code,q.made,q.taken,q.actualMade,q.actualTaken,q.current]));
        hint.textContent='产出含手中装配及待确认件，取用含直接补装。当前结存只计区域库存，含暂存队列。';
      }else{
        const events=run.events.slice(-200).reverse();
        table(['轮次','累计秒数','步骤','事件','代码','来源','去向','余量'],events.map(e=>[e.cycle,e.elapsed,e.step+' · '+e.title,e.event,e.code,e.from,e.to||e.zone,e.remaining]));
        hint.textContent='已执行 '+num(elapsed)+' 秒，显示最近 '+events.length+' 条事件。导出包含全部 '+run.events.length+' 条。';
      }
      valid=true;
    }catch(e){message.textContent=e.message;message.className='attention'}
    $('batchSet').disabled=!valid;$('batchXlsx').disabled=!valid;
  }
  window.refreshBatch=()=>{
    const b=$('batchOpen');b.hidden=!run.stock||!$('trial').hidden;
    if(b.hidden)return;
    const text='第 '+run.cycle+' / '+run.target+' 轮　·　完成 '+run.completed;
    if($('batchText').textContent!==text)$('batchText').textContent=text;
  };
  $('batchOpen').onclick=()=>{
    if(tuning||!run.stock)return;
    run.pause();sync();tab=0;count.value=run.target;
    $('batchJob').textContent=run.plan.name+'　/　'+run.plan.revision+'　·　离线仿真';
    render();dlg.showModal();
  };
  $('batchClose').onclick=()=>dlg.close();
  count.oninput=render;
  tabs.forEach((b,i)=>b.onclick=()=>{tab=i;render()});
  for(const b of dlg.querySelectorAll('[data-count]'))b.onclick=()=>{count.value=b.dataset.count;render()};
  $('batchSet').onclick=()=>{
    if(!valid)return;
    if(!fixed()){run.configure(count.valueAsNumber);preview=null}
    sync();dlg.close();
  };
  $('batchXlsx').onclick=async()=>{
    try{
      const buffer=await Batch.workbook(run,count.valueAsNumber);
      download(buffer,'LibRobot-批次与备料.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    }catch(e){$('batchMessage').textContent=e.message}
  };
  window.refreshBatch();
})();
