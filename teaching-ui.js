'use strict';
const TeachingUI=(()=>{
  const T=Teaching,areas=['左区','右区','出料区'],tones=['#65c7ff','#ffb564'];
  let source,windows,draft,selected=0,trial,staged,dirty=false,working=false;
  const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
  const sec=n=>Number(n.toFixed(3))+' s';
  const stations=()=>Handling.stations(terminal.layout).map(s=>s.name);
  const label=i=>areas[i]+(draft.clip.labels[i]===areas[i]?'':' · '+draft.clip.labels[i]);
  function selectBox(list,value,title,change){
    const b=node('select');b.setAttribute('aria-label',title);
    for(const [k,v] of list)b.add(new Option(v,k));
    b.value=String(value);b.onchange=()=>change(b.value);return b;
  }
  function note(s,error=false){
    $('teachPlan').textContent=s;$('teachPlan').classList.toggle('warn',error);
  }
  function invalidate(){
    trial=null;staged=null;dirty=true;
    $('teachApprove').checked=false;$('teachApprove').disabled=true;$('teachStage').disabled=true;
    try{
      const {text}=T.commands(draft,terminal);
      note(text+'\n请先试跑，再核对并送入中枢。');$('teachTest').disabled=false;
    }catch(e){note(e.message,true);$('teachTest').disabled=true}
  }
  function populateMap(){
    const c=draft.clip,available=stations(),group=$('teachMapInputs');group.replaceChildren();
    c.labels.forEach((_,i)=>{
      const field=node('label'),name=node('span',label(i));name.title=name.textContent;
      const choices=[['','未指定'],...available.map(n=>[n,n])];
      const old=draft.mapping[i];
      if(old&&!available.includes(old))choices.push([old,'已失效 · '+old]);
      field.append(name,selectBox(choices,old,areas[i]+'操作点',v=>{
        draft.mapping[i]=v;invalidate();table();
      }));group.append(field);
    });
  }
  function map(refs){
    const canvas=$('teachMap'),g=canvas.getContext('2d'),c=draft.clip,w=canvas.width,h=canvas.height;
    g.clearRect(0,0,w,h);g.fillStyle='#253747';
    for(let x=10;x<w;x+=20)for(let y=10;y<h;y+=20)g.fillRect(x,y,2,2);
    c.regions.forEach((r,i)=>{
      const x=r.x*w,y=r.y*h,a=r.w*w,b=r.h*h,focus=refs.some(k=>c.visits[k].region===i);
      const color=['#73bdf7','#f4b769','#63e2bb'][i];
      g.lineWidth=focus?4:2;g.strokeStyle=color;g.fillStyle=color+(focus?'34':'12');g.fillRect(x,y,a,b);g.strokeRect(x,y,a,b);
      g.fillStyle=color;g.font='bold 18px Microsoft YaHei';g.fillText(areas[i],Math.min(w-64,x+7),Math.min(y+23,h-2));
    });
    for(const side of [0,1]){
      let prev=null;
      for(const f of c.wrists){
        const p=f[side+2];
        if(!p){prev=null;continue}
        const focus=refs.some(k=>{const v=c.visits[k];return v.hand===side&&f[0]>=v.start&&f[0]<=v.end});
        g.globalAlpha=focus?1:.52;g.fillStyle=g.strokeStyle=tones[side];g.lineWidth=focus?5:3;
        if(prev&&f[0]-prev[0]<=Wrist.gap){
          const q=prev[side+2];g.beginPath();g.moveTo(q[0]*w,q[1]*h);g.lineTo(p[0]*w,p[1]*h);g.stroke();
        }
        g.beginPath();g.arc(p[0]*w,p[1]*h,focus?6:3,0,Math.PI*2);g.fill();prev=f;
      }
      g.globalAlpha=1;
    }
    $('teachPoints').textContent=c.wrists.length?c.wrists.length+' 帧 · 归一化坐标':'未附坐标 · 仅显示观察框';
  }
  function highlight(index){
    selected=index;
    const refs=draft.rows[index]?.refs||[],c=draft.clip;
    [...$('teachRows').rows].forEach((tr,i)=>tr.setAttribute('aria-selected',i===index));
    for(const b of $('teachBands').querySelectorAll('button'))b.setAttribute('aria-pressed',refs.includes(+b.dataset.ref));
    $('teachDetail').textContent=refs.length?refs.map(k=>{
      const v=c.visits[k];return T.hands[v.hand]+' · '+areas[v.region]+'  '+v.start+' – '+v.end+' s';
    }).join('　/　'):'手工步骤，无对应进区事件';
    map(refs);
  }
  function evidence(){
    const c=draft.clip,holder=$('teachBands');holder.replaceChildren();
    $('teachTraceOption').hidden=!c.wrists.length;
    $('teachName').textContent=c.name||'未关联作业';
    $('teachMeta').textContent=[{demo:'合成示例',file:'本地录像',camera:'摄像头'}[c.source],c.revision,'进区 '+c.visits.length+' 次',
      c.excluded?'全段排除 '+c.excluded+' 次':'',c.interrupted?'骨架采样不完整':''].filter(Boolean).join(' · ');
    $('teachRange').textContent=c.start+' – '+c.end+' s';
    for(const hand of [0,1]){
      const lane=node('div',T.hands[hand]),strip=node('div');
      lane.className='teachLane';lane.style.color=tones[hand];lane.append(strip);holder.append(lane);
      c.visits.forEach((v,k)=>{
        if(v.hand!==hand)return;
        const b=node('button',areas[v.region]);b.dataset.ref=k;b.style.setProperty('--tone',tones[hand]);
        b.style.left=(v.start-c.start)*100/(c.end-c.start)+'%';b.style.width=(v.end-v.start)*100/(c.end-c.start)+'%';
        b.title=label(v.region)+' · '+v.start+' – '+v.end+' s';
        b.onclick=()=>{
          const i=draft.rows.findIndex(r=>r.refs.includes(k));
          if(i<0)return note('此进区对应的步骤已删除，可用重新推断恢复。',true);
          highlight(i);$('teachRows').rows[i].scrollIntoView({block:'nearest'});
        };
        strip.append(b);
      });
    }
  }
  function table(){
    const rows=draft.rows,holder=$('teachRows');holder.replaceChildren();
    $('teachAdd').disabled=rows.length>=32;
    $('teachCount').textContent=rows.length+' 步 · '+rows.filter(r=>r.action==='review').length+' 待判断';
    rows.forEach((r,i)=>{
      const tr=holder.insertRow();tr.dataset.action=r.action;tr.onclick=()=>highlight(i);
      const step='第 '+(i+1)+' 步';
      tr.insertCell().textContent=String(i+1).padStart(2,'0');
      const events=r.refs.map(k=>draft.clip.visits[k]);
      const refs=tr.insertCell();
      refs.textContent=events.length?Math.min(...events.map(v=>v.start))+' – '+Math.max(...events.map(v=>v.end))+' · '+
        (events.length===2?'双腕':T.hands[events[0].hand]):'手工补充';
      function change(key,v){selected=i;r[key]=v;invalidate();table()}
      tr.insertCell().append(selectBox(Object.entries(T.actions),r.action,step+'动作',v=>change('action',v)));
      const arm=selectBox(T.hands.map((v,k)=>[k,v]),r.hand,step+'手别',v=>change('hand',+v));
      arm.disabled=['skip','hold'].includes(r.action);tr.insertCell().append(arm);
      const target=tr.insertCell();
      if(r.action==='hold'){
        const value=node('input');value.type='number';value.step='.01';value.min='.1';value.max='30';value.value=r.seconds;
        value.setAttribute('aria-label',step+'保持秒数');
        value.oninput=()=>{r.seconds=Number.isFinite(value.valueAsNumber)&&value.valueAsNumber>=0?value.valueAsNumber:0;invalidate();
          for(const row of holder.rows)row.cells[5].textContent='—'};
        target.append(value);
      }else if(['skip','pass'].includes(r.action))target.textContent=r.action==='pass'?'胸前交接':'—';
      else target.append(selectBox(areas.map((a,k)=>[k,a+' → '+(draft.mapping[k]||'待关联')]),r.region,step+'目标',v=>change('region',+v)));
      tr.insertCell().textContent=trial?.durations[i]?sec(trial.durations[i]):'—';
      const ops=node('div');ops.className='teachOps';tr.insertCell().append(ops);
      for(const [symbol,delta,title] of [['↑',-1,'上移'],['↓',1,'下移'],['×',0,'删除']]){
        const b=node('button',symbol);b.title=title;b.setAttribute('aria-label',step+title);
        const j=i+delta;b.disabled=j<0||j>=rows.length;
        b.onclick=e=>{
          e.stopPropagation();rows.splice(i,1);if(delta)rows.splice(j,0,r);
          selected=Math.max(0,Math.min(rows.length-1,j));invalidate();table();
        };ops.append(b);
      }
    });
    highlight(selected);
  }
  function rebuild(){
    selected=0;evidence();populateMap();invalidate();table();dirty=false;
  }
  function load(doc){
    let next,options=[],initial;
    if(doc?.format==='librobot-teaching-1')initial=T.restore(doc);
    else{
      next=T.parse(doc);options=T.windows(next);
      initial=T.draft(T.clip(next,options[0]),stations());
    }
    source=next;windows=options;draft=initial;
    $('teachTrace').checked=false;
    $('teachWindow').replaceChildren(...windows.map((w,i)=>new Option(w.title+' · '+w.visits.length+' 次',i)));
    $('teachWindow').hidden=!windows.length;
    rebuild();
  }
  function discard(){return !dirty||confirm('将替换已编辑的示教草案，继续吗？')}
  function lock(on){
    working=on;$('teachBody').inert=on;
    for(const id of ['teachSample','teachLoad','teachSave','teachClose','teachTest'])$(id).disabled=on;
  }
  function init(choose){
    const modal=$('teachModal');
    $('teachOpen').onclick=()=>{
      if(terminal.active||center.moving||terminal.carried)return;
      if(!draft)load(T.sample());
      else if(trial?.key!==T.snapshot(terminal)){const old=dirty;invalidate();dirty=old;populateMap();table()}
      modal.showModal();
    };
    $('commandText').addEventListener('input',()=>{staged=null});
    $('teachClose').onclick=()=>modal.close();
    modal.oncancel=e=>{if(working)e.preventDefault()};
    $('teachSample').onclick=()=>{if(discard())load(T.sample())};
    $('teachLoad').onclick=()=>$('teachFile').click();
    $('teachFile').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';if(!file||!discard())return;
      try{
        if(file.size>32*1024*1024)throw Error('文件超过 32 MB，请缩短采样或取消坐标导出');
        const doc=JSON.parse(await file.text());
        if(modal.open&&!working)load(doc);
      }catch(err){
        const old=dirty;invalidate();dirty=old;table();
        note('导入失败，保留先前草案。'+(err instanceof SyntaxError?'请选择有效的 JSON 文件':err.message),true);
      }
    };
    $('teachWindow').onchange=e=>{
      const i=+e.target.value;
      if(!discard()){e.target.value=windows.findIndex(w=>w.title===draft.clip.title);return}
      draft=T.draft(T.clip(source,windows[i]),stations());rebuild();
    };
    $('teachRebuild').onclick=()=>{if(discard()){draft.rows=T.suggest(draft.clip);rebuild();dirty=true}};
    $('teachAdd').onclick=()=>{
      if(draft.rows.length>=32)return;
      selected=draft.rows.length;draft.rows.push({action:'hold',seconds:1,refs:[],region:2,hand:0});
      invalidate();table();$('teachRows').lastChild.scrollIntoView({block:'nearest'});
    };
    $('teachSave').onclick=()=>{
      const a=node('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(T.save(draft,$('teachTrace').checked),null,2)],{type:'application/json'}));
      a.download='librobot-teaching.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
    };
    $('teachTest').onclick=async()=>{
      trial=null;$('teachApprove').checked=false;$('teachApprove').disabled=$('teachStage').disabled=true;
      lock(true);
      try{
        trial=await T.simulate(draft,terminal,progress=>new Promise(resolve=>{
          note('场景副本试跑中 · '+Math.floor(progress*100)+'%');
          setTimeout(resolve,15);
        }));
        table();$('teachApprove').disabled=false;
        note(trial.text+'\n试跑通过 · '+trial.steps+' 段 · '+sec(trial.seconds)+' · '+trial.finalParts.map(p=>p.name+' → '+p.at).join('，'));
      }catch(e){note(e.message,true)}finally{lock(false)}
    };
    $('teachApprove').onchange=e=>{$('teachStage').disabled=!trial||!e.target.checked};
    $('teachStage').onclick=()=>{
      if(!trial||!$('teachApprove').checked||terminal.active||center.moving)return;
      if(trial.key!==T.snapshot(terminal)){invalidate();note('场景已变更，请重新试跑',true);return}
      staged={trial,document:T.save(draft)};modal.close();choose(trial.text);
    };
    if(location.hash==='#teach')window.addEventListener('load',()=>{
      $('worldButton').click();$('teachOpen').click();
      try{
        const doc=JSON.parse(sessionStorage.getItem('librobot-teach'));
        sessionStorage.removeItem('librobot-teach');
        if(!doc)throw Error('未找到传入记录，请手动导入。当前显示交接示例。');
        load(doc);
      }catch(e){note('导入失败 · '+e.message+' 当前显示示例。',true)}
    });
  }
  function provenance(text){
    if(!staged||!terminal.world||staged.trial.text!==text||staged.trial.key!==T.snapshot(terminal))return null;
    const {key,...run}=staged.trial,document=staged.document;
    staged=null;return {draft:document,trial:run};
  }
  return {init,provenance};
})();
