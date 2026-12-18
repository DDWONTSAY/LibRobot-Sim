/* Analytical model. Durations are scheduled simulation times in seconds. */
(function(root){
  'use strict';
  const W=typeof module!=='undefined'?require('./workflow'):root.Work;
  const defaults={minutes:450,demand:2700,allowance:0,units:1};
  const limits={minutes:[1,1440],demand:[1,1e8],allowance:[0,100],units:[1,10000]};
  const round=n=>Number(n.toFixed(9));
  const empty=()=>({move:0,operate:0,hold:0,wait:0});
  function category(action) {
    if(action==='等待')return 'wait';
    if(action==='保持')return 'hold';
    return ['回位','到料位','到装配位'].includes(action)?'move':'operate';
  }
  function analyze(plan,options=defaults) {
    for(const [key,[min,max]] of Object.entries(limits)){
      const v=options[key];
      if(!Number.isFinite(v)||v<min||v>max||(key!=='allowance'&&!Number.isInteger(v))||
        (key==='allowance'&&Math.abs(v*100-Math.round(v*100))>1e-7))throw new RangeError('请检查班次参数');
    }
    const {minutes,demand,allowance,units}=options;
    const cycle=plan.duration;
    const normalTicks=Math.round(cycle*1000);
    const factor=10000+Math.round(allowance*100);
    const standard=normalTicks*factor/1e7;
    const takt=60*minutes/demand;
    // A cycle must finish before any of its output can count.
    const capacity=Math.floor(minutes*60*1e7/(normalTicks*factor))*units;
    const result={cycle,standard,perUnit:standard/units,takt,capacity,gap:capacity-demand,
      checks:plan.steps.filter(f=>f.step.check).length,steps:plan.steps.length,hands:null};
    if(!plan.hasHands)return result;
    if(plan.mod)result.mod=plan.mod;
    if(plan.design)result.materials=plan.steps.flatMap(f=>f.moves.map(m=>({...m,at:round(f.start+m.at)})));
    const hands={left:empty(),right:empty(),bothMoving:0,bothWaiting:0,oneWaiting:0};
    for(const {step} of plan.steps) {
      const a=category(step.left),b=category(step.right);
      const l=step.leftSeconds??step.seconds,r=step.rightSeconds??step.seconds;
      hands.left[a]+=l;hands.right[b]+=r;
      hands.left.wait+=step.seconds-l;hands.right.wait+=step.seconds-r;
      const x=a==='wait'?0:l,y=b==='wait'?0:r;
      hands.bothWaiting+=step.seconds-Math.max(x,y);
      hands.oneWaiting+=Math.abs(x-y);
      if(a!=='hold'&&b!=='hold')hands.bothMoving+=Math.min(x,y);
    }
    for(const key of ['bothMoving','bothWaiting','oneWaiting'])hands[key]=round(hands[key]);
    for(const side of W.hands) {
      const h=hands[side];
      for(const key of Object.keys(h))h[key]=round(h[key]);
      h.utilization=(normalTicks-Math.round(h.wait*1000))/normalTicks;
    }
    result.hands=hands;
    return result;
  }
  function sameState(a,b){
    return W.hands.every(h=>a[h].part===b[h].part&&a[h].position===b[h].position);
  }
  const fixed=a=>['等待','保持'].includes(a);
  // Keep hand activity order, end state and every gate. Never cross a review boundary.
  function edit(plan,index,kind,value) {
    const doc=W.documentOf(plan),steps=doc.steps;
    const a=steps[index],b=steps[index+1];
    if(!a)throw new Error('无此工序');
    if(kind==='E'){
      if(!plan.hasHands||a.left!=='等待'||a.right!=='等待'||a.check||steps.length===1)
        throw new Error('只可取消不含确认项的双手等待行');
      steps.splice(index,1);
    }else if(kind==='C'){
      if(!plan.hasHands||!b||a.check||a.seconds!==b.seconds)
        throw new Error('请选择等时、首步无确认项的相邻互补动作');
      const side=W.hands.find(h=>!fixed(a[h])&&fixed(b[h]));
      const other=W.hands.find(h=>fixed(a[h])&&!fixed(b[h]));
      if(!side||!other)throw new Error('每一步应只有一手动作，且两步由不同手执行');
      const merged={title:a.title+' + '+b.title,seconds:a.seconds,[side]:a[side],[other]:b[other],
        note:'并行试算，原工艺顺序待复核。原说明：'+[a.note,b.note].filter(Boolean).join(' / '),check:b.check};
      if(plan.design)for(const [h,s] of [[side,a],[other,b]])for(const k of ['Target','Seconds','Text','Mod'])merged[h+k]=s[h+k];
      steps.splice(index,2,merged);
    }else if(kind==='R'){
      if(!b||a.check||b.check)throw new Error('相邻两步均无确认项才能换序');
      steps.splice(index,2,b,a);
    }else if(kind==='S'){
      if(plan.mod)throw Error('MOD 作业请在作业设计中调整动作代码');
      if(!Number.isFinite(value)||value>=a.seconds||value<.1)throw new Error('简化后时长应至少为 0.1 秒，且小于原时长');
      steps[index]={...a,seconds:value};
      if(plan.design&&plan.hasHands)for(const h of W.hands)steps[index][h+'Seconds']=Math.min(a[h+'Seconds'],value);
    }else throw new Error('未知改善方式');
    const candidate=W.compile(doc);
    if(plan.design&&plan.hasHands){
      const flow=p=>W.hands.map(h=>p.steps.flatMap(f=>f.moves.filter(m=>m.hand===h).map(m=>[m.id,m.code,m.delta])));
      if(JSON.stringify(flow(plan))!==JSON.stringify(flow(candidate)))throw new Error('方案改变了取放去向');
    }
    const gates=p=>p.steps.filter(f=>f.step.check);
    const originals=gates(plan),revised=gates(candidate);
    if(originals.length!==revised.length||originals.some((f,i)=>
      f.step.check!==revised[i].step.check||!sameState(f.after,revised[i].after)))
      throw new Error('方案改变了人工确认时的物料或手部状态');
    if(!sameState(plan.steps.at(-1).after,candidate.steps.at(-1).after))throw new Error('方案改变了作业结束状态');
    return candidate;
  }
  function reportCSV(report){
    const {options:o,before,after,source,draft,changes}=report;
    const rows=[
      ['LibRobot 工业工程分析（仿真估算）',source.name,source.revision,draft.revision],
      ['净分钟/班','需求件/班','件/周期','宽放率 (%)'],
      [o.minutes,o.demand,o.units,o.allowance],[],
      ['指标','原作业','草案','变化']
    ];
    function metric(label,a,b){rows.push([label,a,b,round(b-a)])}
    for(const [key,name] of Object.entries({cycle:'周期 (s)',perUnit:'标准工时 (s/件)',takt:'需求节拍 (s/件)',capacity:'理论班产能 (件)',gap:'供需差额 (件)',steps:'工序数',checks:'确认项'}))
      metric(name,before[key],after[key]);
    if(before.hands)for(const h of W.hands){
      for(const [k,name] of Object.entries({operate:'操作 (s)',move:'移动 (s)',hold:'保持 (s)',wait:'等待 (s)',utilization:'占用率 (%)'})){
        const scale=k==='utilization'?100:1;
        metric(W.titles[h]+name,round(before.hands[h][k]*scale),round(after.hands[h][k]*scale));
      }
    }
    rows.push([],['ECRS','变更时序号','涉及工序','原周期 (s)','新周期 (s)']);
    for(const c of changes)rows.push([c.kind,c.index,c.affected.join(' / '),c.before,c.after]);
    for(const [label,doc] of [['原作业',source],['草案',draft]]){
      rows.push([],[label,'工序','时长秒','左手','右手','作业说明','确认项']);
      doc.steps.forEach((s,i)=>rows.push([i+1,s.title,s.seconds,s.left||'',s.right||'',s.note,s.check]));
    }
    if(after.mod)rows.push(['MOD 合计',before.mod,after.mod]);
    if(after.materials){
      rows.push([],['手臂','区域','零件','库存变化','时刻 (s)']);
      for(const m of after.materials)rows.push([W.titles[m.hand],m.id,m.code,m.delta,m.at]);
    }
    const f=report.observation;
    if(f){
      rows.push([],['现场记录来源','候选周期','平均秒','中位秒','最小秒','最大秒','均值减原作业秒','均值减草案秒'],
        [f.source,f.cycles,f.mean,f.median,f.min,f.max,f.delta,f.draftDelta]);
      if(f.pose){
        rows.push(['观察区序号','关联物料或位置','作业域名称','零件代码','左腕次数','右腕次数','左腕秒','右腕秒']);
        f.pose.areas.forEach((a,i)=>rows.push([i+1,a.label,a.zone||'',a.code||'',...a.entries,...a.seconds]));
      }
    }
    rows.push([],['按计划时长估算，未计人工确认耗时、异常停机或不良损失。']);
    const cell=v=>typeof v==='number'?String(v):'"'+(/^[\s]*[=+@-]/.test(v)?"'":'')+v.replaceAll('"','""')+'"';
    return rows.map(r=>r.map(cell).join(',')).join('\r\n');
  }
  function canMerge(plan,i){try{edit(plan,i,'C');return true}catch{return false}}
  function suggestions(plan){
    const list=[];
    if(!plan.hasHands)return list;
    plan.steps.forEach(({step:a},i)=>{
      const b=plan.steps[i+1]?.step;
      if(a.left==='等待'&&a.right==='等待'&&!a.check&&plan.steps.length>1)
        list.push({index:i,kind:'E',saving:a.seconds});
      if(b&&!a.check&&a.seconds===b.seconds && W.hands.every(h=>fixed(a[h])!==fixed(b[h])) &&
        fixed(a.left)!==fixed(a.right) && a.title.length+b.title.length<=57 && a.note.length+b.note.length<=470)
        if(!plan.mod||canMerge(plan,i))list.push({index:i,kind:'C',saving:a.seconds});
    });
    return list.sort((a,b)=>b.saving-a.saving);
  }
  class Study{
    constructor(plan){
      this.source=plan;
      this.options={...defaults};
      this.history=[];
    }
    get plan(){return this.history.at(-1)?.plan||this.source}
    apply(index,kind,value){
      const base=this.plan;
      const plan=edit(base,index,kind,value);
      const n=['C','R'].includes(kind)?2:1;
      const change={kind,index:index+1,affected:base.steps.slice(index,index+n).map(f=>f.step.title),
        before:base.duration,after:plan.duration};
      this.history.push({plan,change});
    }
    report(){
      const options={...this.options};
      return {version:'0.34.0',simulation:true,created:new Date().toISOString(),options,
        source:W.documentOf(this.source),draft:this.draft(),
        before:analyze(this.source,options),after:analyze(this.plan,options),
        ...(this.field?{observation:{...this.field,draftDelta:round(this.field.mean-this.plan.duration)}}:{}),
        changes:this.history.map(x=>x.change)};
    }
    draft(){
      const doc=W.documentOf(this.plan);
      if(this.history.length)doc.revision=doc.revision.slice(0,17)+'-IE'+this.history.length;
      return doc;
    }
  }
  const api={analyze,category,edit,suggestions,Study,defaults,reportCSV};
  if(typeof module!=='undefined')module.exports=api;else root.IE=api;
})(globalThis);
