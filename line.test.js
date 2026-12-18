'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('./sheets'),W=require('./workflow'),L=require('./line'),B=require('./batch');
const source=S.compile(S.example());
const settings={...L.defaults(source),count:5,feed:1,down:1,check:0,refill:0};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
test('one pallet travels through all stations and reaches the sink only after service',()=>{
  const sim=L.simulate(source,{...settings,count:1,feed:3,down:4,check:1});
  near(sim.duration,3+source.duration+2+4);
  assert.equal(L.at(sim,0).state,'starved');
  assert.equal(L.at(sim,3).state,'work');
  assert.equal(L.at(sim,sim.duration-.001).completed,0);
  assert.equal(L.at(sim,sim.duration).completed,1);
  assert.equal(L.at(sim,sim.duration).state,'done');
  near(sim.utilization,source.duration/sim.duration);
});
test('zero buffer handoff, finite FIFO and saturated downstream have analytical times',()=>{
  for(const outgoing of [0,1,2,4]){
    const sim=L.simulate(source,{...settings,incoming:0,outgoing,down:10});
    near(sim.duration,1+source.duration+50);
    near(sim.jobs[1].release,1+source.duration+(outgoing?source.duration:10));
    if(outgoing===4)assert.equal(sim.totals.blocked,0);
    else assert.ok(sim.totals.blocked>0);
    for(const j of sim.jobs){
      near(j.admitted,j.start);
      assert.ok(j.downStart>=j.release&&j.release>=j.finish);
    }
  }
});
test('starvation, time conservation and capacity hold at each event boundary',()=>{
  for(const feed of [1,10])for(const incoming of [0,2])for(const outgoing of [0,1]){
    const sim=L.simulate(source,{...settings,feed,down:5,incoming,outgoing});
    near(Object.values(sim.totals).reduce((a,b)=>a+b,0),sim.duration);
    if(feed===10)near(sim.totals.starved,50-4*source.duration);
    for(const t of sim.jobs.flatMap(j=>Object.values(j))){
      const s=L.at(sim,t);
      assert.ok(s.incoming>=0&&s.incoming<=incoming&&s.outgoing>=0&&s.outgoing<=outgoing);
      assert.ok(!s.downstream||s.downstream.end>t);
    }
  }
});
test('stock, manual feeds and checks match the batch module without changing the live job',()=>{
  for(const book of [S.example(),S.assembly(),S.multistage(),S.chest()]){
    const plan=S.compile(book),before=W.documentOf(plan),b=B.forecast(plan,5);
    const sim=L.simulate(plan,{...L.defaults(plan),count:5,rate:200});
    near(sim.totals.work,b.seconds/2);
    near(sim.trial.duration,L.simulate(plan,{...sim.settings,rate:240}).duration);
    assert.equal(sim.refills,b.manual);assert.equal(sim.checks,b.checks);
    assert.deepEqual(L.at(sim,sim.duration).stock,b.stock);
    assert.deepEqual(W.documentOf(plan),before);
    assert.equal(L.report(sim).jobs.length,5);
  }
});
test('different arm lengths change the reach margin, invalid robot and queue settings fail',()=>{
  const baseline=L.simulate(source,settings);
  const alt=L.simulate(source,{...settings,upper:settings.upper+20});
  near(alt.margin,baseline.margin+20);
  for(const patch of [{rate:0},{check:-1},{count:1.2},{feed:Infinity},{down:NaN},{incoming:21},{outgoing:-1},
    {upper:260,fore:250},{profile:{...settings.profile,right:false}},{profile:{...settings.profile,grip:false}}]){
    assert.throws(()=>L.simulate(source,{...settings,...patch}));
  }
  const plan=S.compile(S.assembly());
  assert.throws(()=>L.simulate(plan,{...settings,profile:{...plan.design.profile,payload:1}}),/负载/);
  assert.throws(()=>L.simulate(W.compile(W.inspection),settings),/双手作业/);
});

const mix={policy:'auto',priority:'B',countB:4,document:W.documentOf(S.compile(S.assembly()))};
const mixed={...L.defaults(source),mix};
test('mixed dispatch compares against the same arrivals in order and round-trips a scenario',()=>{
  const original=structuredClone(mixed),before=W.documentOf(source);
  const auto=L.simulate(source,mixed),fifo=L.simulate(source,{...mixed,mix:{...mix,policy:'fifo'}});
  assert.deepEqual(auto.jobs.filter(j=>j.advanced).map(j=>j.id),[6,9,12]);
  assert.deepEqual(fifo.jobs.map(j=>j.id),fifo.arrivals.map(j=>j.id));
  assert.deepEqual(auto.fifo.delivered,fifo.delivered);
  near(fifo.delivered.B-auto.delivered.B,5.193);
  near(auto.delivered.A-fifo.delivered.A,6.612);
  near(auto.duration,fifo.duration);
  const report=JSON.parse(JSON.stringify(L.report(auto)));
  assert.deepEqual(L.simulate(source,report.settings).jobs,auto.jobs);
  assert.deepEqual(mixed,original);assert.deepEqual(W.documentOf(source),before);
});
test('only admitted pallets are selectable and no slot is overbooked at event boundaries',()=>{
  for(const incoming of [0,1,2,5,20])for(const outgoing of [0,2])for(const feed of [.25,8]){
    const sim=L.simulate(source,{...mixed,incoming,outgoing,feed});
    const used=new Set();
    for(const j of sim.jobs){
      assert.ok(!used.has(j.id)&&j.options.some(o=>o.id===j.id));
      assert.ok(j.options.every(o=>!used.has(o.id)&&o.admitted<=j.start));
      if(incoming<=1)assert.equal(j.cycle,j.id);
      used.add(j.id);
    }
    near(Object.values(sim.totals).reduce((a,b)=>a+b,0),sim.duration);
    for(const t of [...sim.arrivals.map(a=>a.admitted),...sim.events.map(e=>e.end),...sim.jobs.map(j=>j.downStart)]){
      const s=L.at(sim,t);
      assert.equal(s.incoming,s.queuedIn.length);assert.equal(s.outgoing,s.queuedOut.length);
      assert.ok(s.incoming<=incoming&&s.outgoing<=outgoing);
    }
  }
});
test('equal priority compares stock and congestion, then protects the waiting head',()=>{
  const sim=L.simulate(source,{...mixed,incoming:5,feed:.4,refill:0,down:6,outgoing:0,mix:{...mix,countB:6,priority:'equal'}});
  assert.ok(sim.jobs.some(j=>j.advanced&&j.reason.includes('补料')));
  assert.ok(sim.jobs.some(j=>j.advanced&&j.reason.includes('堵塞')));
  for(const j of sim.jobs.filter(j=>j.options[0].skips>=3))assert.equal(j.id,j.options[0].id);
  assert.ok(sim.jobs.some(j=>j.reason.includes('让行')));
});
test('each pallet uses its own stock history and the selected robot station',()=>{
  const sim=L.simulate(source,{...mixed,upper:365});
  assert.deepEqual(sim.tasks.A.plan.design.station,sim.tasks.B.plan.design.station);
  const seen={A:0,B:0};
  for(const j of sim.jobs){
    const plan=sim.tasks[j.key].plan;
    assert.equal(j.local,seen[j.key]++);
    const work=sim.events.filter(e=>e.cycle===j.cycle&&e.state==='work');
    assert.deepEqual(work.map(e=>L.at(sim,e.start).frame.step),plan.steps.map(f=>f.step));
    assert.deepEqual(L.at(sim,j.finish-.000001).stock,B.forecast(plan,seen[j.key]).stock);
  }
  assert.deepEqual(seen,{A:8,B:4});
});
test('invalid pair, incompatible tools or a task without a return home are rejected',()=>{
  const doc=structuredClone(mix.document);doc.steps.pop();
  for(const patch of [{countB:0},{countB:12},{countB:1.5},{priority:'C'},{policy:'unknown'},{document:doc}]){
    assert.throws(()=>L.simulate(source,{...mixed,mix:{...mix,...patch}}));
  }
  assert.throws(()=>L.simulate(source,{...mixed,profile:{...mixed.profile,payload:1}}),/负载/);
});

const R=require('./response'),C=require('./workcell3d'),Motion=require('./motion');
test('a failed attempt makes no material transfers, retries once, and leaves the live job untouched',()=>{
  const before=W.documentOf(source),base=L.simulate(source,settings);
  const sim=L.inject(base,'miss',0),f=sim.decisions[0];
  const s=L.at(sim,f.start+.5),cfg=s.frame.design.station;
  const pose=Motion.coordinate(R.pose(C,s.response),s.frame,s.fraction,cfg);
  assert.ok(!pose.arms.some(a=>a.holding));
  assert.equal(s.stock.P1.qty,1);assert.equal(s.stock.P2.qty,1);
  assert.equal(sim.events.filter(e=>e.state==='response').length,1);
  near(sim.duration-base.duration,.8);
  assert.deepEqual(sim.endStock,base.endStock);
  assert.deepEqual(W.documentOf(source),before);
  assert.equal(base.decisions,undefined);
});
test('an injected shortage draws only a configured reserve, otherwise requests manual or automatic supply',()=>{
  for(const mode of ['人工','自动','备用']){
    const book=S.example(),z=book.design.zones[0];z.mode=mode;
    book.design.zones.push({...z,id:'S1',kind:'备用',x:-630,z:300,w:110,d:110,qty:1});
    const p=S.compile(book);
    const sim=L.inject(L.simulate(p,{...settings,count:1}),'empty',0),f=sim.decisions[0];
    assert.equal(f.removed,1);assert.equal(f.manual,mode==='人工');
    assert.equal(L.at(sim,f.start).stock.P1.qty,0);
    const stock=L.at(sim,sim.duration).stock;
    assert.equal(stock.S1.qty,mode==='备用'?0:1);
    assert.equal(stock.P1.qty,0);assert.equal(stock.T1.qty,1);
    assert.equal(sim.refills,mode==='人工'?1:0);
  }
});
test('detour follows the tested wrist path and an obstructed endpoint asks for assistance',()=>{
  const sim=L.inject(L.simulate(source,mixed),'obstacle',0),f=sim.decisions[0];
  assert.equal(f.manual,false);assert.ok(f.path.clearance>=2);
  const s=L.at(sim,f.start),cfg=s.frame.design.station;
  for(let i=0;i<=80;i++){
    const pose=Motion.coordinate(R.pose(C,f),s.frame,i/80,cfg);
    assert.ok(Math.hypot(...pose.arms[0].wrist.map((v,k)=>v-f.path.center[k]))>=.066);
    if(!i||i===80)assert.deepEqual(pose.arms[0].wrist,C.handPose(s.frame,'left',i/80,cfg).point);
  }
  const book=S.example();Object.assign(book.design.zones[0],{x:340,z:250});
  const fallback=L.inject(L.simulate(S.compile(book),settings),'obstacle',0);
  assert.equal(fallback.decisions[0].manual,true);
});
test('a jam freezes the occupied station while the robot fills its finite buffer',()=>{
  for(const outgoing of [0,1,3]){
    const base=L.simulate(source,{...settings,outgoing}),t=base.jobs[0].downStart+.4;
    const sim=L.inject(base,'jam',t);
    near(sim.jobs[0].end,base.jobs[0].end+8);
    near(L.at(sim,t).downProgress,L.at(sim,t+7.99).downProgress);
    assert.ok(L.at(sim,t).jam);assert.ok(!L.at(sim,t+8).jam);
    assert.ok(sim.totals.blocked>0);
    for(const e of sim.events)assert.ok(L.at(sim,e.start).outgoing<=outgoing);
  }
});
test('chained incidents preserve past dispatch, replay from inputs and reject invalid requests',()=>{
  let sim=L.simulate(source,mixed);
  for(const kind of ['obstacle','empty','miss','jam','obstacle','jam']){
    const t=sim.decisions?.at(-1)?.end||0,prev=sim;
    sim=L.inject(sim,kind,t);
    assert.throws(()=>L.inject(sim,'empty',t),/上次处理/);
    for(const [i,j] of prev.jobs.entries())if(j.start<t){
      assert.equal(sim.jobs[i].id,j.id);assert.equal(sim.jobs[i].start,j.start);
    }
    near(Object.values(sim.totals).reduce((a,b)=>a+b,0),sim.duration);
  }
  const report=JSON.parse(JSON.stringify(L.report(sim)));
  report.decisions[0].action='forged';
  const replay=L.simulate(source,report.settings);
  assert.deepEqual(replay.decisions,sim.decisions);
  assert.deepEqual(replay.jobs,sim.jobs);
  for(const incidents of [[{kind:'bad',at:1}],[{kind:'jam',at:-2}],[{kind:'miss',at:Infinity}],{},Array(11).fill(null)]){
    assert.throws(()=>L.simulate(source,{...settings,incidents}));
  }
});
