'use strict';
const $=id=>document.getElementById(id);
const view={yaw:.32,pitch:.32,zoom:1,wide:false};
const scene=Cell3D.station($('robot'));
const statuses={shortage:'等待补料',ready:'待开始',running:'执行中',paused:'已暂停',check:'等待人工确认',done:'已完成',rejected:'已驳回'};
const seconds=n=>Number(n.toFixed(3))+' s';
const pad=n=>String(n).padStart(2,'0');
const editor=$('editor');
const layoutKey='librobot.station.v1';
let layout=Layout.standard();
try {
  const stored=localStorage.getItem(layoutKey);
  if(stored){
    const config=Layout.parse(JSON.parse(stored));
    if(!Layout.inspect(config).issues.length){
      Cell3D.validatePath(Work.compile(Work.sample),config);
      layout=config;
    }
  }
}catch{ /* A missing or malformed local preference must not prevent startup. */ }
if(JSON.stringify(layout)!==JSON.stringify(Layout.standard()))
  $('space').textContent=(scene.is3d?'3D':'2D')+' 工位 · '+layout.width+' mm';
let run,preview=null,drag=null,minimumMargin,tuning=null;
$('observeLink').onclick=()=>{
  if((run.status!=='ready'||run.plan.name!==Work.sample.name||run.plan.revision!==Work.sample.revision)&&
    !confirm('将带入当前作业标准并离开工位。请先导出需要保留的作业与仿真进度。继续吗？'))return false;
  const {name,revision,mod,duration}=run.plan;
  try{
    sessionStorage.removeItem('librobot-reference');
    sessionStorage.setItem('librobot-reference',JSON.stringify({name,revision,mod,duration,plan:Work.documentOf(run.plan)}));
  }catch{
    try{sessionStorage.setItem('librobot-reference',JSON.stringify({name,revision,mod,duration}))}
    catch{if(!confirm('无法带入作业标准，继续打开现场分析吗？'))return false}
  }
};
const el=(tag,text,cls='')=>{
  const node=document.createElement(tag);
  node.textContent=text;node.className=cls;return node;
};
function currentPose(){
  const frame=run.plan.steps[preview??run.index];
  const t=preview===null?run.offset/frame.step.seconds:1;
  const delta=tuning?.delta??(preview===null?Motion.offsets(run):Motion.zero());
  const pose=Motion.coordinate(Cell3D,frame,t,layout,delta);
  if(preview===null&&run.stock)pose.stock=run.stock;
  return pose;
}
function telemetry(){return currentPose().arms}
const rows=['肩抬角','肘屈角','腕 X','腕 Y','腕 Z','腕转角','手势'].map(label=>{
  const tr=el('tr','');
  tr.append(el('th',label),el('td',''),el('td',''));
  $('readings').append(tr);return tr;
});
$('kinematics').onclick=()=>{
  $('measure').hidden=!$('measure').hidden;
  $('kinematics').setAttribute('aria-expanded',!$('measure').hidden);draw();
};
$('snapshot').onclick=()=>json({simulation:true,layout,step:(preview??run.index)+1,preview:preview!==null,
  tuningPreview:!!tuning,correction:tuning?.delta??(preview===null?Motion.offsets(run):Motion.zero()),
  time:preview===null?run.time:run.plan.steps[preview].end,units:{length:'m',angle:'deg',correctionSink:'mm',digitClosure:'%'},
  ...currentPose()},'arm-pose.json');
function draw(){
  const frame=run.plan.steps[preview??run.index];
  const pose=currentPose();
  if(frame.design&&run.plan.hasHands){
    for(const [i,h] of Work.hands.entries()){
      const arm=pose.arms[i],code=arm.holding?arm.code??(frame.before[h].part||frame.after[h].part):'';
      const label=frame.step[h]+(code?' · '+code:'');
      if($(h).textContent!==label)$(h).textContent=label;
    }
  }
  if(scene.is3d){
    $('homeView').textContent=Math.round(view.zoom*100)+'%';
    $('closer').disabled=view.zoom>=2;
    $('farther').disabled=view.zoom<=.65;
  }
  const mode=tuning?'微调预览':preview!==null?'步末预览':null;
  $('stageStatus').hidden=!mode;
  if(mode)$('stageStatus').textContent=mode+' · '+pad((preview??run.index)+1);
  scene.draw(frame,preview===null?run.offset/frame.step.seconds:1,view,layout,pose);
  window.refreshMotion?.(pose);
  if(!$('measure').hidden)pose.arms.forEach((arm,i)=>{
    const values=[arm.elevation.toFixed(1)+'°',arm.flexion.toFixed(1)+'°',
      ...arm.wrist.map(x=>Math.round(x*1000)+' mm'),arm.fingers.turn.toFixed(1)+'°',arm.fingers.gesture];
    values.forEach((v,j)=>rows[j].children[i+1].textContent=v);
  });
}
if(!scene.is3d){
  $('space').textContent='2D 俯视';
  $('views').remove();
  $('hint').textContent='WebGL 不可用';
}else{
  for(const id of ['closeup','full','camLeft','camRight'])$(id).onclick=()=>{
    const hand=id==='camLeft'?'left':id==='camRight'?'right':null;
    const yaw=hand==='left'?-.39:.39;
    Object.assign(view,{hand,wide:id==='full',zoom:1,yaw:hand?yaw:.32,pitch:hand ? .12 : id==='full' ? .17 : .32});
    for(const b of $('views').children)b.setAttribute('aria-pressed',b.id===id);
    draw();
  };
  const canvas=$('robot');
  canvas.onpointerdown=e=>{
    drag=[e.clientX,e.clientY,view.yaw,view.pitch];canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    if(!drag)return;
    view.yaw=drag[2]-(e.clientX-drag[0])*.008;
    view.pitch=Math.max(.02,Math.min(1.4,drag[3]+(e.clientY-drag[1])*.007));draw();
  };
  canvas.onlostpointercapture=()=>drag=null;
  $('viewScale').hidden=false;
  const magnify=factor=>{view.zoom=Math.min(2,Math.max(.65,view.zoom*factor));draw()};
  $('closer').onclick=()=>magnify(1.15);
  $('farther').onclick=()=>magnify(1/1.15);
  $('homeView').onclick=()=>document.querySelector('#views [aria-pressed=true]')?.click();
  canvas.onwheel=e=>{
    e.preventDefault();
    magnify(Math.exp(-e.deltaY*.001));
  };
}
const trackObserver=new ResizeObserver(refreshScale);
function makeChart(plan){
  trackObserver.disconnect();
  $('chartTitle').textContent=plan.hasHands?'双手作业图':'工序时间轴';
  const lanes=el('div','','lanes'),scroll=el('div','','scroll'),track=el('div','','track');
  const shortest=Math.min(...plan.steps.map(f=>f.step.seconds));
  track.style.minWidth=Math.min(18000,Math.max(plan.steps.length*65,plan.duration*48/shortest))+'px';
  for(const key of plan.hasHands?['left','right']:['title']){
    const lane=el('div','','lane');
    lane.style.setProperty('--tone',key==='left'?'var(--cool)':'var(--warm)');
    lanes.append(el('span',Work.titles[key]||'工序'));
    for(const [i,{step}] of plan.steps.entries()){
      const bar=el('button',step[key]+(step.mod?' · '+step[key+'Mod']:''),'segment'+(step[key]==='等待'?' wait':''));
      bar.style.width=(step.seconds/plan.duration*100)+'%';
      bar.title=step.title+' · '+step[key]+' '+(step[key+'Target']||'')+' · '+seconds(step[key+'Seconds']??step.seconds);
      bar.setAttribute('aria-label','预览第 '+(i+1)+' 步 '+(Work.titles[key]||'')+' '+bar.title);
      bar.onclick=()=>$('steps').children[i].click();
      lane.append(bar);
    }
    track.append(lane);
  }
  const ticks=el('div','','ticks');
  const marker=el('div','');marker.id='marker';
  track.append(ticks,marker);scroll.append(track);$('chart').replaceChildren(lanes,scroll);
  sizeTrack(parseFloat(track.style.minWidth));
  trackObserver.observe(scroll);trackObserver.observe(track);
}
const maxTrackWidth=()=>Math.max(18000,run.plan.steps.length*115);
function sizeTrack(width){
  const track=$('chart').querySelector('.track'),scroll=track.parentElement;
  track.style.minWidth=width<=scroll.clientWidth?'0':Math.min(width,maxTrackWidth())+'px';
  refreshScale();
}
function refreshScale(){
  const track=$('chart').querySelector('.track'),width=track.clientWidth;
  if(!width)return;
  const ticks=track.querySelector('.ticks'),duration=run.plan.duration;
  if(+ticks.dataset.width!==width){
    ticks.dataset.width=width;
    ticks.replaceChildren();
    // Keep round time intervals while reserving space for the exact endpoint.
    const target=duration*80/width,unit=10**Math.floor(Math.log10(target));
    const interval=Math.max(.001,unit*[1,2,5,10].find(n=>n*unit>=target));
    function tick(time,offset){
      const mark=el('span',seconds(time));
      mark.style.left=(100*time/duration)+'%';mark.style.transform='translateX(-'+offset+'%)';
      ticks.append(mark);
    }
    tick(0,0);
    for(let t=interval;t<duration*(1-105/width);t+=interval)tick(t,50);
    tick(duration,100);
  }
  const fit=width<=track.parentElement.clientWidth;
  $('trackFit').disabled=$('trackOut').disabled=fit;
  $('trackIn').disabled=width>=maxTrackWidth();
  followTime();
}
$('trackFit').onclick=()=>sizeTrack(0);
$('trackIn').onclick=()=>sizeTrack($('chart').querySelector('.track').clientWidth*1.5);
$('trackOut').onclick=()=>sizeTrack($('chart').querySelector('.track').clientWidth/1.5);
function loadPlan(plan,previousRun=null){
  const cfg=plan.design?.station||layout;
  minimumMargin=Cell3D.validatePath(plan,cfg);
  layout=cfg;
  $('space').textContent=scene.is3d?'3D 工位':'2D 俯视';
  $('space').title=plan.design?.profile.name||'';
  $('margin').textContent='采样最小伸展余量 '+(minimumMargin*1000).toFixed(1)+' mm';
  run=previousRun||new Work.Runner(plan);preview=null;
  $('checkCell').disabled=!plan.hasHands;
  $('checkCell').title=plan.hasHands?'检查整轮轨迹或当前姿态，执行中会暂停':'文字作业没有双手轨迹';
  $('name').textContent=plan.name;
  $('rev').textContent='REV '+plan.revision;
  $('layoutTab').textContent=plan.design&&!plan.starter?'作业域':'工位编辑';
  $('type').textContent=plan.mod?'双手作业 · '+plan.mod+' MOD':plan.hasHands?'双手标准作业':'文字 SOP · 仅提示';
  $('stats').replaceChildren();
  const stats=[['作业周期',seconds(plan.duration)],['确认项',plan.steps.filter(f=>f.step.check).length+' 项']];
  if(plan.hasHands) stats.push(['左手等待',seconds(plan.waiting.left)],['右手等待',seconds(plan.waiting.right)]);
  for(const [label,value] of stats){
    const stat=el('div',label);stat.append(el('b',value));$('stats').append(stat);
  }
  $('steps').replaceChildren();
  plan.steps.forEach(({step},i)=>{
    const btn=el('button','','workrow');
    const label=el('span',stepLabel(step,i));
    if(step.check)label.append(el('i','确认'));
    btn.append(el('em',pad(i+1)),label,el('small',seconds(step.seconds)));
    btn.title='预览工序结束姿态 · '+step.title;
    btn.onclick=()=>{
      if(['check','shortage'].includes(run.status))return;
      run.pause();preview=preview===i?null:i;sync();
    };
    $('steps').append(btn);
  });
  makeChart(plan);sync();
}
function inventoryBar(){
  window.refreshBatch?.();
  const bar=$('materials');
  bar.hidden=!run.stock||preview!==null;
  if(!bar.hidden){
    const msg=Object.entries(run.stock).map(([id,q])=>id+' '+(q.code||'空')+' ×'+q.qty+(q.queued?'（暂存 '+q.queued+'）':'')+(q.base?'（待装 '+q.base+'）':'')).join('   ·   ');
    if(bar.textContent!==msg)bar.textContent=msg;
  }
  $('feed').hidden=run.status!=='shortage';
  if(run.shortage)$('feed').textContent=run.shortage+' 缺料 · 人工补入 1 件';
}
$('feed').onclick=()=>{Domain.replenish(run);sync()};
function progress(){
  inventoryBar();
  followTime();
  draw();
}
function stepLabel(step,i){
  const prefix=pad(i+1)+' · ';
  return step.title.startsWith(prefix)?step.title.slice(prefix.length):step.title;
}
function followTime(){
  const time=preview===null?run.time:run.plan.steps[preview].end;
  $('time').textContent=time.toFixed(run.plan.mod?3:1)+' / '+seconds(run.plan.duration);
  const ratio=time/run.plan.duration;
  $('marker').style.left='calc('+ratio*100+'% - '+(ratio*2)+'px)';
  const scroll=$('chart').querySelector('.scroll');
  const pos=scroll.firstElementChild.clientWidth*ratio;
  if(pos>scroll.scrollLeft+scroll.clientWidth-5||pos<scroll.scrollLeft)
    scroll.scrollLeft=pos-scroll.clientWidth*.4;
}
function sync(){
  window.refreshBin?.();
  const status=run.status, i=preview??run.index;
  const {step}=run.plan.steps[i];
  const checking=status==='check';
  $('now').textContent=pad(i+1)+'   '+stepLabel(step,i);
  $('instruction').textContent=(step.mod?step.mod+' MOD · '+seconds(step.seconds)+'　':'')+step.note;
  $('state').textContent=preview===null?statuses[status]:'仅预览 · 步末';
  $('quality').textContent=step.check?'确认项 · '+step.check:'';
  $('decide').hidden=!checking;
  $('counter').textContent=pad(i+1)+' / '+pad(run.plan.steps.length);
  for(const hand of Work.hands)$(hand).textContent=step[hand]??'仅提示';
  [...$('steps').children].forEach((btn,j)=>{
    btn.disabled=checking||status==='shortage';
    btn.classList.toggle('current',i===j);
    const completed=j<run.index||status==='done';
    btn.classList.toggle('finished',completed);
    btn.firstChild.textContent=completed?'✓':pad(j+1);
    if(i===j){
      const parent=$('steps');
      const y=btn.getBoundingClientRect().top-parent.getBoundingClientRect().top;
      if(y<0 || y+btn.offsetHeight>parent.clientHeight)parent.scrollTop+=y-8;
    }
  });
  for(const lane of document.querySelectorAll('.lane'))
    [...lane.children].forEach((b,j)=>{
      b.classList.toggle('focus',j===i);
      b.disabled=checking||status==='shortage'||!!tuning;
    });
  $('play').textContent=preview!==null?'返回执行位置':({shortage:'等待补料',running:'Ⅱ 暂停',paused:'▶ 继续',check:'等待确认',done:'已完成',rejected:'已驳回'})[status]||'▶ 开始仿真';
  $('play').disabled=preview===null && ['check','done','rejected','shortage'].includes(status);
  $('step').disabled=preview!==null || ['running','done','rejected','check','shortage'].includes(status);
  $('restart').disabled=status==='ready'&&preview===null&&!run.events.length;
  progress();
}
$('play').onclick=()=>{
  if(preview!==null)preview=null;
  else if(run.status==='running')run.pause();
  else run.play();
  sync();
};
$('step').onclick=()=>{run.play(true);sync()};
$('approve').onclick=()=>{run.confirm(true);sync()};
$('reject').onclick=()=>{run.confirm(false);sync()};
$('restart').onclick=()=>{run.reset();preview=null;sync()};
function download(data,name,type){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([data],{type}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}
function json(data,name){download(JSON.stringify(data,null,2),name,'application/json')}
$('export').onclick=()=>json({simulation:true,version:'0.34.0',stock:run.stock,plan:Work.documentOf(run.plan),status:run.status,
  layout,position:run.index+1,elapsedSeconds:run.elapsed,cycleSeconds:+run.time.toFixed(3),events:run.events,
  ...(run.stock?{batch:Batch.report(run)}:{}),
  correction:Motion.offsets(run)},'simulation-record.json');
let pack=[],importToken=0;
function resetPicker(){
  importToken++;pack=[];
  $('packPlan').replaceChildren();$('products').replaceChildren();$('stations').replaceChildren();
  $('packPicker').hidden=true;$('importStart').hidden=false;
  $('fileLabel').textContent='选择本地文件';$('packCount').textContent='';
  $('importHeading').textContent='导入作业';
  $('rawDraft').hidden=false;$('apply').disabled=false;$('apply').textContent='校验并加载';
  $('draftSummary').textContent='';$('error').textContent='';
}
function fill(plan,entry=null){
  if(!entry)resetPicker();
  $('title').value=$('title').defaultValue=plan.name;
  $('revision').value=$('revision').defaultValue=plan.revision;
  $('data').value=plan.design?JSON.stringify(Work.documentOf(plan),null,2):Work.csv(plan,false);
  $('error').textContent='';
  $('rawDraft').hidden=false;
  $('rawDraft').open=!entry&&!plan.design;
  $('apply').disabled=false;
  const summary=plan.steps.length+' 步 · '+plan.steps.filter(f=>f.step.check).length+' 项确认';
  $('draftSummary').textContent=(entry?.station?entry.product+' · '+entry.station:plan.name)+' · '+summary;
  if(entry){
    $('packName').textContent=plan.name;
    $('packSummary').textContent=plan.hasHands?
      (plan.design?.fits?.length?'双手装配 · '+plan.design.fits.length+' 组装配关系':'双手作业')+' · '+seconds(plan.duration):
      '文字回放 · '+seconds(plan.duration);
    $('packPreview').dataset.art=!plan.hasHands?'sheet':plan.design?.fits?.length?'assembly':'parts';
    $('apply').textContent=entry.kind.length<=10?'加载「'+entry.kind+'」':'校验并加载';
  }
}
function openEditor(){
  run.pause();sync();fill(run.plan);editor.showModal();
  editor.querySelector('article').scrollTop=0;
}
$('edit').onclick=()=>run.plan.design?$('studioTab').click():openEditor();
$('load').onclick=openEditor;
$('cancel').onclick=()=>editor.close();
editor.addEventListener('close',resetPicker);
$('sample').onclick=()=>fill(Work.compile(Work.sample));
$('inspection').onclick=()=>fill(Work.compile(Work.inspection));
$('choose').onclick=()=>$('file').click();
$('actions').textContent='旧版表格动作 · '+Work.actions.slice(0,8).join('、')+'。胸前装配请使用作业设计或 JSON。';
$('rawDraft').oninput=()=>{
  $('draftSummary').textContent='内容已编辑，加载时重新校验';
  $('apply').textContent='校验并加载';
  $('packPreview').removeAttribute('data-art');
  $('packName').textContent='已编辑的作业';
  $('packSummary').textContent='请核对下方内容';
};
function pending(message){
  $('apply').disabled=true;$('apply').textContent='校验并加载';
  $('rawDraft').hidden=true;$('rawDraft').open=false;
  $('error').textContent='';$('draftSummary').textContent=message;
  $('packPreview').removeAttribute('data-art');
  $('packName').textContent=message;$('packSummary').textContent='';
}
function failed(error){
  pending('请选择其他作业或文件');
  $('error').textContent='未载入 · '+error.message;
}
function choice(label,selected,action){
  const b=el('button',label);b.type='button';
  b.setAttribute('aria-pressed',selected);
  b.onclick=action;return b;
}
async function selectEntry(entry){
  const token=++importToken;
  for(const b of $('packPlan').children)b.setAttribute('aria-pressed',b.value===entry.name);
  pending('正在读取作业…');
  try{
    const text=await entry.text();
    if(token!==importToken||!editor.open)return;
    const plan=Work.parse(text);
    Cell3D.validatePath(plan,plan.design?.station||layout);
    fill(plan,entry);
  }catch(e){if(token===importToken)failed(e)}
}
function showStation(product,station){
  for(const b of $('stations').children)b.setAttribute('aria-pressed',b.textContent===station);
  const entries=pack.filter(e=>e.product===product&&e.station===station);
  $('packPlan').replaceChildren(...entries.map(entry=>{
    const button=choice(entry.kind,false,()=>selectEntry(entry));
    button.value=entry.name;button.title=entry.name+'.json';
    return button;
  }));
  $('packPlan').scrollTop=0;
  selectEntry(entries.find(e=>e.kind==='胸前装配')||entries[0]);
}
function showProduct(product,preferred){
  for(const b of $('products').children)b.setAttribute('aria-pressed',b.value===product);
  const ids=[...new Set(pack.filter(e=>e.product===product).map(e=>e.station))];
  $('stations').replaceChildren(...ids.filter(Boolean).map(id=>choice(id,false,()=>showStation(product,id))));
  showStation(product,ids.includes(preferred)?preferred:ids[0]);
}
function showPack(file,entries){
  pack=entries;
  $('importHeading').textContent='选择要导入的作业';
  $('fileLabel').textContent='更换文件';
  $('packCount').textContent=file.name+' · '+pack.length+' 份作业';
  $('packPicker').hidden=false;$('importStart').hidden=true;
  const products=[...new Set(pack.map(e=>e.product))];
  $('products').replaceChildren(...products.map(product=>{
    const b=choice(product==='其他'?product:product+'产品',false,()=>{
      showProduct(product,$('stations').querySelector('[aria-pressed=true]')?.textContent);
    });
    b.value=product;return b;
  }));
  $('products').hidden=products.length===1&&products[0]==='其他';
  showProduct(products[0]);
  editor.querySelector('article').scrollTop=0;
  $('packPlan').querySelector('[aria-pressed=true]').focus({preventScroll:true});
}
$('file').onchange=async()=>{
  const file=$('file').files[0];if(!file)return;
  $('file').value='';
  resetPicker();
  const token=importToken;
  pending('正在读取文件…');
  try{
    if(/\.xlsx$/i.test(file.name)){editor.close();window.openDesign(file);return}
    if(/\.zip$/i.test(file.name)){
      const entries=await CasePack.open(file);
      if(token===importToken&&editor.open)showPack(file,entries);
      return;
    }
    if(file.size>512000)throw new Error('文件超过 500 KB');
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    if(token===importToken&&editor.open)fill(Work.parse(text,file.name.replace(/\.[^.]+$/,'').slice(0,60)));
  }catch(e){if(token===importToken)failed(e)}
};
function draft(action){
  try{
    const title=$('title'),revision=$('revision');
    let plan=Work.parse($('data').value,title.value,revision.value);
    // JSON carries its own metadata. Override only fields edited in the form.
    if(title.value!==title.defaultValue||revision.value!==revision.defaultValue){
      const raw=Work.documentOf(plan);
      if(title.value!==title.defaultValue)raw.name=title.value;
      if(revision.value!==revision.defaultValue)raw.revision=revision.value;
      plan=Work.compile(raw);
    }
    $('error').textContent='';action(plan);
  }catch(e){$('error').textContent=e.message}
}
$('saveCSV').onclick=()=>draft(plan=>{if(plan.design)throw Error('请使用 XLSX 或 JSON 保留作业域关联');download('\ufeff'+Work.csv(plan),'standard-work.csv','text/csv;charset=utf-8')});
$('saveJSON').onclick=()=>draft(plan=>json(Work.documentOf(plan),'standard-work.json'));
$('form').onsubmit=e=>{
  e.preventDefault();
  if($('apply').disabled)return;
  draft(plan=>{loadPlan(plan);editor.close()});
};
function startPlan(config){
  const plan=Sheets.compile(Sheets.example(config));plan.starter=true;return plan;
}
try{loadPlan(startPlan(layout))}catch{loadPlan(Work.compile(Work.sample))}
new ResizeObserver(draw).observe($('robot'));
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){run.pause();sync()}
});
let previous=performance.now();
function animate(now){
  const dt=Math.min(.12,(now-previous)/1000);
  previous=now;
  if(run.status==='running'){
    const old=run.index,cycle=run.cycle;
    run.tick(dt*Number($('speed').value));
    if(cycle!==run.cycle||old!==run.index||run.status!=='running')sync();else progress();
  }
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
