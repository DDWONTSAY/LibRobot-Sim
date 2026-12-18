/* Deterministic blocking-after-service line. Integer microseconds internally.
   One pallet represents one complete work cycle, not a count of individual parts. */
(function(root){
  'use strict';
  const node=typeof module==='object';
  const W=node?require('./workflow'):root.Work,D=node?require('./domain'):root.Domain;
  const C=node?require('./workcell3d'):root.Cell3D,B=node?require('./batch'):root.Batch;
  const R=node?require('./response'):root.LineResponse;
  const us=x=>Math.round(x*1e6),sec=t=>t/1e6;
  function defaults(plan){
    const d=plan.design;
    return {count:12,feed:+Math.max(.1,plan.duration*.8).toFixed(2),down:+Math.max(.1,plan.duration*1.35).toFixed(2),
      incoming:2,outgoing:1,check:.5,refill:1,rate:100,
      upper:d?.station.upper,fore:d?.station.fore,profile:{...d?.profile}};
  }
  function validate(p){
    if(!p?.profile||typeof p.profile.name!=='string'||!p.profile.name.trim())throw Error('请填写机器人配置名称');
    for(const [key,name,lo,hi,integer] of [
      ['count','托数',1,100,true],['incoming','前缓存',0,20,true],['outgoing','后缓存',0,20,true],
      ['feed','上料间隔',.01,1e6],['down','下游用时',.01,1e6],['refill','补料时间',0,3600],
      ['check','确认时间',0,3600],['rate','动作速率',10,300],['upper','上臂',260,420,true],['fore','前臂',250,400,true]
    ]){
      const v=p[key];
      if(!Number.isFinite(v)||v<lo||v>hi||(integer&&!Number.isInteger(v)))
        throw Error(name+'范围为 '+lo+' 至 '+hi+(integer?' 的整数':''));
    }
  }
  function dispatch(jobs,p,feedFree,robotFree){
    const i=jobs.length,ready=feedFree+us(p.feed);
    const free=p.incoming?us(jobs[i-p.incoming]?.start||0):robotFree;
    const admitted=Math.max(ready,free);
    return {ready,admitted,start:Math.max(robotFree,admitted)};
  }
  function unload(jobs,p,finish,faults=[]){
    const downFree=us(jobs.at(-1)?.end||0);
    const free=p.outgoing?us(jobs[jobs.length-p.outgoing]?.downStart||0):downFree;
    const release=Math.max(finish,free),downStart=Math.max(release,downFree);
    const delay=faults.filter(f=>f.kind==='jam'&&f.cycle===jobs.length+1).reduce((s,f)=>s+us(f.delay),0);
    return {release,downStart,end:downStart+us(p.down)+delay};
  }
  // Reuse the same material and confirmation sequence for a speed-only comparison.
  function speedTrial(plan,events,p){
    if(p.rate>=300)return null;
    const rate=Math.min(300,p.rate*1.2),busy=Array(p.count).fill(0);
    for(const e of events)if(['work','check','refill'].includes(e.state)){
      busy[e.cycle-1]+=e.state==='work'?us(plan.steps[e.step].step.seconds*100/rate):us(e.end-e.start);
    }
    const jobs=[];
    let feed=0,robot=0;
    for(const duration of busy){
      const {admitted,start}=dispatch(jobs,p,feed,robot);
      const {release,downStart,end}=unload(jobs,p,start+duration);
      jobs.push({start:sec(start),downStart:sec(downStart),end:sec(end)});
      feed=admitted;robot=release;
    }
    return {rate,duration:jobs.at(-1).end};
  }
  function single(source,settings,faults=[],key){
    if(!source.hasHands||!source.design)throw Error('请先加载绑定作业域的双手作业。文字 SOP 和旧版表格没有工位物料信息。');
    const p=structuredClone(settings);
    validate(p);
    const raw=W.documentOf(source);
    Object.assign(raw.design.station,{upper:p.upper,fore:p.fore});
    raw.design.profile=structuredClone(p.profile);
    const plan=W.compile(raw);
    B.validate(plan,p.count);
    const margin=C.validatePath(plan,plan.design.station)*1000;
    const stock=D.initial(plan.design),events=[],jobs=[],changes=[],endStock=[];
    const totals={work:0,starved:0,blocked:0,check:0,refill:0,drain:0,response:0};
    let now=0,feedFree=0,downFree=0,refills=0,checks=0;
    const mark=(state,duration,cycle,step,zone,fault)=>{
      if(duration>0)events.push({state,start:sec(now),end:sec(now+duration),cycle,step,zone,fault});
      now+=duration;totals[state]+=duration;
    };
    // Reuse the workcell's ordered inventory operations on an independent stock.
    const runner={stock,plan,offset:0,events:[],record(){this.events.push({})}};
    let snapshot=structuredClone(stock);
    changes.push({time:0,stock:snapshot});
    function changed(ids,time){
      if(!ids.length)return;
      snapshot={...snapshot};
      for(const id of ids)snapshot[id]={...stock[id]};
      changes.push({time:sec(time),stock:snapshot});
    }
    for(let i=0;i<p.count;i++){
      const cycle=i+1,feedStart=feedFree,priorRefills=refills;
      // A full buffer holds the finished pallet at its upstream machine.
      const {ready,admitted,start}=dispatch(jobs,p,feedFree,now);
      feedFree=admitted;
      mark('starved',start-now,cycle,0);
      for(const [step,frame] of plan.steps.entries()){
        Object.assign(runner,{current:frame,status:'running',shortage:null,offset:0,events:[]});
        const f=faults.find(x=>x.key===key&&x.local===cycle&&x.step===step);
        if(f?.kind==='empty'){
          R.empty(f,stock,plan.design);
          changed([f.zone],now);
          mark('response',us(.6),cycle,step,f.zone,f.id);
        }
        if(f?.kind==='obstacle'&&f.manual)mark('response',us(.6),cycle,step,null,f.id);
        D.prepare(runner);
        function supplies(){
          for(const e of runner.events){
            if(e.to)changed([e.to,...(stock[e.from]?[e.from]:[])],now);
          }
          runner.events=[];
        }
        supplies();
        while(runner.status==='shortage'){
          mark('refill',us(p.refill),cycle,step,runner.shortage);refills++;
          D.replenish(runner);supplies();
        }
        if(f?.kind==='miss')mark('response',us(.8),cycle,step,f.zone,f.id);
        const detour=f?.kind==='obstacle'&&!f.manual;
        const duration=us(frame.step.seconds*100/p.rate)+(detour?us(.8):0);
        for(const at of new Set(frame.moves.map(m=>m.at))){
          D.transfer(runner,at);runner.offset=at;
          changed(frame.moves.filter(m=>m.at===at&&m.delta).map(m=>m.id),now+Math.round(duration*at/frame.step.seconds));
        }
        mark('work',duration,cycle,step,undefined,detour?f.id:undefined);
        if(frame.step.check){mark('check',us(p.check),cycle,step);checks++}
      }
      const finish=now;
      endStock.push(snapshot);
      const {release,downStart,end}=unload(jobs,p,now,key?[]:faults);
      mark('blocked',release-now,cycle,plan.steps.length-1);
      downFree=end;
      jobs.push({cycle,manual:refills-priorRefills,feedStart:sec(feedStart),ready:sec(ready),admitted:sec(admitted),start:sec(start),
        finish:sec(finish),release:sec(release),downStart:sec(downStart),end:sec(end)});
    }
    mark('drain',downFree-now,p.count,plan.steps.length-1);
    for(const k in totals)totals[k]=sec(totals[k]);
    const duration=sec(now);
    return {plan,settings:p,margin,jobs,events,changes,endStock,totals,refills,checks,duration,trial:speedTrial(plan,events,p),
      utilization:totals.work/duration,hourly:3600*p.count/duration};
  }
  // Both jobs have their own stock on interchangeable fixtures. Their internal
  // steps, confirmations and transfers always run in the compiled order.
  function forecast(source,settings,faults=[],prior){
    if(!settings.mix)return single(source,settings,faults);
    const p=structuredClone(settings),{mix,...common}=p;
    validate(p);
    if(!['auto','fifo'].includes(mix.policy)||!['A','B','equal'].includes(mix.priority))
      throw Error('请选择调度策略和优先任务');
    if(!Number.isInteger(mix.countB)||mix.countB<1||mix.countB>=p.count)
      throw Error('混排时 A、B 各需至少一托，B 托数须小于批量');
    const tasks={};
    for(const key of ['A','B']){
      try{
        const job=key==='A'?source:W.compile(mix.document);
        B.validate(job,2);
        // The robot and workstation are shared. Only the kitted pallet changes.
        if(key==='B'){
          mix.document=W.documentOf(job);
          mix.document.design.pictures=[];
          job.design.station=structuredClone(source.design.station);
        }
        const count=key==='A'?p.count-mix.countB:mix.countB;
        const task=single(job,{...common,count},faults,key);
        task.steps=task.jobs.map(()=>[]);
        for(const e of task.events)if(['work','check','refill','response'].includes(e.state))task.steps[e.cycle-1].push(e);
        tasks[key]=task;
      }catch(err){throw Error('任务 '+key+' · '+err.message)}
    }
    const active=schedule(tasks,p,mix.policy,faults,prior);
    const fifo=mix.policy==='fifo'||prior?active:schedule(tasks,p,'fifo');
    const summary=s=>({duration:s.duration,blocked:s.totals.blocked,urgentEnd:s.urgentEnd,delivered:s.delivered,utilization:s.utilization});
    return {...active,settings:p,plan:tasks.A.plan,tasks,margin:Math.min(tasks.A.margin,tasks.B.margin),
      checks:tasks.A.checks+tasks.B.checks,refills:tasks.A.refills+tasks.B.refills,trial:null,fifo:prior?null:summary(fifo)};
  }
  function choose(options,policy){
    const first=options[0];
    if(options.length===1)return {chosen:first,reason:'仅一托可选'};
    if(policy==='fifo')return {chosen:first,reason:'按到达顺序执行'};
    if(first.skips>=3)return {chosen:first,reason:'最早到达的托盘已让行 3 次，本轮优先'};
    let pool=options;
    // Resolve ties lexicographically so every choice has a reproducible explanation.
    for(const [key,reason] of [['urgent','优先任务'],['manual','所需人工补料更少'],
      ['block','预计交接堵塞更短'],['idle','预计下游空闲更短']]){
      const best=Math.min(...pool.map(o=>o[key]));
      const kept=pool.filter(o=>o[key]===best);
      if(kept.length<pool.length)return {chosen:kept[0],reason};
      pool=kept;
    }
    return {chosen:first,reason:'条件相同，先到先做'};
  }
  function schedule(tasks,p,policy,faults=[],prior){
    const jobs=[],arrivals=[],events=[],queue=[],used={A:0,B:0},delivered={};
    const totals={work:0,starved:0,blocked:0,check:0,refill:0,drain:0,response:0};
    let now=0,feedFree=0,urgentEnd=null;
    function mark(state,duration,cycle,step,zone,fault){
      if(duration>0)events.push({state,start:sec(now),end:sec(now+duration),cycle,step,zone,fault});
      now+=duration;totals[state]+=duration;
    }
    for(let i=0;i<p.count;i++){
      // Fill only the slots freed by earlier starts. Zero slots means direct handoff.
      while(arrivals.length<Math.min(p.count,i+Math.max(1,p.incoming))){
        const n=arrivals.length,ready=feedFree+us(p.feed);
        const free=p.incoming?us(jobs[n-p.incoming]?.start||0):now;
        const admitted=Math.max(ready,free);
        const key=Math.floor((n+1)*p.mix.countB/p.count)>Math.floor(n*p.mix.countB/p.count)?'B':'A';
        const item={id:n+1,key,feedStart:sec(feedFree),ready:sec(ready),admitted:sec(admitted)};
        arrivals.push(item);queue.push({...item,skips:0});feedFree=admitted;
      }
      const cycle=i+1,start=Math.max(now,us(queue[0].admitted));
      mark('starved',start-now,cycle,0);
      // Preserve choices already made before the newly introduced incident.
      const latest=faults.at(-1);
      const locked=prior&&(latest.kind==='jam'?prior.jobs[i].start<latest.start:cycle<=latest.cycle);
      const options=locked?prior.jobs[i].options:queue.filter(q=>us(q.admitted)<=start).map(q=>{
        const job=tasks[q.key].jobs[used[q.key]];
        const finish=start+us(job.finish)-us(job.start);
        const {release}=unload(jobs,p,finish);
        return {...q,urgent:q.key===p.mix.priority?0:1,manual:job.manual,
          block:sec(release-finish),idle:sec(Math.max(0,finish-Math.max(start,us(jobs.at(-1)?.end||0))))};
      });
      const {chosen,reason}=choose(options,policy);
      const index=queue.findIndex(q=>q.id===chosen.id);
      for(let k=0;k<index;k++)queue[k].skips++;
      queue.splice(index,1);
      const key=chosen.key,task=tasks[key],local=used[key]++;
      for(const e of task.steps[local])mark(e.state,us(e.end)-us(e.start),cycle,e.step,e.zone,e.fault);
      const finish=now,{release,downStart,end}=unload(jobs,p,finish,faults);
      mark('blocked',release-now,cycle,task.plan.steps.length-1);
      if(key===p.mix.priority)urgentEnd=sec(end);
      delivered[key]=sec(end);
      jobs.push({cycle,key,id:chosen.id,local,reason,options,advanced:index>0,start:sec(start),
        finish:sec(finish),release:sec(release),downStart:sec(downStart),end:sec(end)});
    }
    const last=jobs.at(-1);
    mark('drain',us(last.end)-now,p.count,tasks[last.key].plan.steps.length-1);
    for(const k in totals)totals[k]=sec(totals[k]);
    const duration=sec(now);
    return {jobs,arrivals,events,totals,duration,urgentEnd,delivered,utilization:totals.work/duration,hourly:3600*p.count/duration};
  }
  function simulate(source,settings){
    const {incidents=[],...params}=settings;
    if(!Array.isArray(incidents)||incidents.length>10)throw Error('突发事件列表无效');
    let sim=forecast(source,params);
    for(const request of incidents)sim=inject(sim,request?.kind,request?.at);
    return sim;
  }
  function inject(sim,kind,time){
    const f=R.target(sim,kind,time);
    const decisions=[...structuredClone(sim.decisions||[]),f];
    const {incidents=[],...params}=sim.settings;
    const next=forecast(sim.plan,params,decisions,sim);
    if(kind!=='jam'){
      const action=next.events.find(e=>e.fault===f.id);
      if(!action||action.cycle!==f.cycle||action.start<time)throw Error('事件无法应用到所选工序');
      f.start=action.start;
      f.end=next.events.find(e=>e.cycle===f.cycle&&e.step===f.step&&e.state==='work').end;
    }
    f.extra=sec(us(next.duration)-us(sim.duration));
    f.blocked=sec(us(next.totals.blocked)-us(sim.totals.blocked));
    f.reordered=next.jobs.filter((j,i)=>j.id!==sim.jobs[i].id).length;
    next.settings.incidents=[...incidents,{kind,at:time}];
    return {...next,trial:null,decisions};
  }
  function through(list,key,t){
    let lo=0,hi=list.length;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(list[mid][key]<=t)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  function at(sim,time){
    const {events,jobs,duration,arrivals=jobs}=sim,t=Math.max(0,Math.min(time,duration));
    const index=Math.min(events.length-1,through(events,'end',t)),e=events[index];
    const state=t===duration?'done':e.state;
    const response=sim.decisions?.[e.fault];
    const jam=sim.decisions?.find(f=>f.kind==='jam'&&t>=f.start&&t<f.end);
    const fraction=state==='work'||response?.kind==='miss'?(t-e.start)/(e.end-e.start):
      ['starved','refill','response'].includes(state)?0:1;
    const count=key=>through(jobs,key,t);
    const started=count('start'),released=count('release'),processing=count('downStart'),completed=count('end');
    const job=jobs[e.cycle-1],task=sim.tasks?.[job.key]||sim;
    const {plan,changes}=task;
    const local=task.jobs[job.local];
    // Consecutive cycles can share a timestamp in the isolated material trace.
    // Waiting at a handoff must never display a refill from the next cycle.
    const stamp=local?sec(us(local.start)+us(t)-us(job.start)):t;
    const stock=local&&t<job.start?(task.endStock[job.local-1]||changes[0].stock):
      local&&t>=job.finish?task.endStock[job.local]:changes[Math.max(0,through(changes,'time',stamp)-1)].stock;
    const admitted=through(arrivals,'admitted',t);
    const downstream=processing>completed?jobs[completed]:null;
    let downProgress=0;
    if(downstream){
      let active=t-downstream.downStart;
      for(const f of sim.decisions||[])if(f.kind==='jam'&&f.cycle===downstream.cycle)
        active-=Math.max(0,Math.min(t,f.end)-f.start);
      downProgress=active/sim.settings.down;
    }
    const picked=sim.tasks&&new Set(jobs.slice(0,started).map(j=>j.id));
    return {state,index,cycle:e.cycle,step:e.step,zone:e.zone,frame:plan.steps[e.step],fraction,job,
      stock,completed,response,jam,
      incoming:admitted-started,outgoing:released-processing,
      queuedIn:picked&&arrivals.slice(0,admitted).filter(j=>!picked.has(j.id)),
      queuedOut:picked&&jobs.slice(processing,released),
      feeder:arrivals[admitted],downstream,downProgress,
      upstreamBlocked:through(arrivals,'ready',t)>admitted};
  }
  function report(sim){
    const {plan,settings,margin,jobs,events,totals,checks,refills,duration,utilization,hourly}=sim;
    return {name:plan.name,revision:plan.revision,settings,marginMM:margin,jobs,events,totals,checks,refills,duration,utilization,hourly,trial:sim.trial,
      arrivals:sim.arrivals,fifo:sim.fifo,urgentEnd:sim.urgentEnd,delivered:sim.delivered,decisions:sim.decisions};
  }
  const api={simulate,at,defaults,report,inject};
  if(node)module.exports=api;else root.RobotLine=api;
})(globalThis);
