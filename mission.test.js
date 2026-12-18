'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('./mission'),W=require('./world'),{Terminal}=require('./terminal');
const pick={kind:'pick',part:'蓝件'},place={kind:'place',part:'蓝件',to:'A区'};
const deliver={...place,kind:'deliver'},home={kind:'go',to:'起点'},check={kind:'check'},wait={kind:'wait',seconds:.2};
function lab(layout=W){
  const t=new Terminal();t.world=true;t.layout=layout;
  return {t,r:new M.Runner(t)};
}
function advance(r,until=()=>r.status!=='running'){
  for(let i=0;i<30000&&!until();i++){r.t.tick(.04);r.settle()}
  assert.ok(until(),'runner failed to settle');
}
test('preview plans several goals on a copy, then verifies actual contacts, delivery and return',()=>{
  const {t,r}=lab(),list=[pick,place,home];
  const plans=M.preview(t,list);
  assert.equal(t.steps.length,0);assert.equal(t.parts[0].at,'工作台');
  assert.ok(plans[0].distance>0);assert.equal(plans[1].hand,plans[0].hand);
  r.start(list);advance(r);
  assert.equal(r.state,'done');assert.equal(t.parts[0].at,'A区');
  assert.ok(Math.hypot(t.position.x,t.position.z)<.001);
  const events=r.report().history.filter(e=>e.event==='verified');
  assert.equal(events.length,3);assert.equal(events[0].parts[0].hand,plans[0].hand);
  assert.equal(events[1].parts[0].hand,null);assert.equal(events[1].parts[0].at,'A区');
});
test('reject the whole list before moving when later routes or dependencies are invalid',()=>{
  const {t,r}=lab(W.create(require('./samples/scene-closed.json')));
  assert.throws(()=>r.start([wait,{kind:'go',to:'B区'}]),/任务 2/);
  assert.throws(()=>r.start([wait,place]),/请先取件/);
  assert.throws(()=>r.start([pick]),/任务 1.*站位/);
  assert.throws(()=>lab().r.start([pick,{...place,to:'D区'}]),/任务 2/);
  assert.equal(t.status,'idle');assert.equal(r.state,'idle');assert.equal(t.trace.length,0);
  assert.equal(t.parts[0].at,'周转箱');
});
test('import accepts only structured goals with known parts, targets and bounded times',()=>{
  const {t,r}=lab();
  for(const bad of [[],Array(17).fill(wait),[null],[{kind:'constructor'}],[{kind:'go',to:'A区，挥手'}],
    [{kind:'pick',part:'蓝件，站立'}],...[0,31,NaN,.123,'5',Infinity].map(seconds=>[{kind:'wait',seconds}])])
    assert.throws(()=>r.start(bad));
  assert.deepEqual(M.goal({...pick,command:'挥手'},M.choices(t)),pick);
  t.world=false;assert.throws(()=>r.start([wait]),/微型世界/);
});
test('pause and checkpoints wait indefinitely and require explicit approval even when adjacent',()=>{
  const {t,r}=lab();
  r.start([wait,check,check,wait]);t.center.paused=true;advancePaused();
  function advancePaused(){
    for(let i=0;i<20;i++){t.tick(.04);r.settle()}
    assert.equal(t.time,0);assert.equal(r.state,'paused');assert.equal(r.index,0);
  }
  t.center.paused=false;advance(r);assert.equal(r.state,'confirm');
  for(let i=0;i<20;i++){t.tick(.04);r.settle()}
  assert.equal(r.index,1);assert.throws(()=>r.start([pick]));
  r.confirm();assert.equal(r.state,'confirm');assert.equal(r.index,2);
  r.confirm();advance(r);assert.equal(r.state,'done');assert.throws(()=>r.confirm());
});
test('takeover preserves completed goals and resumes a delivery from the held part',()=>{
  const {r,t}=lab();r.start([wait,deliver,home]);
  advance(r,()=>t.carried&&t.current.gait&&t.progress>.4);
  r.interrupt();assert.equal(r.index,1);assert.equal(r.state,'interrupted');assert.ok(!t.active);
  assert.throws(()=>r.start([{...place,to:'H区'}],true));
  assert.equal(r.goals.length,3);assert.equal(r.index,1);
  r.start([deliver],true);assert.equal(t.text,'放到A区');
  assert.ok(!t.steps.some(s=>s.handling?.event==='pick'));
  advance(r);assert.equal(r.state,'done');assert.equal(r.index,2);assert.equal(t.parts[0].at,'A区');
  assert.equal(r.history.filter(h=>h.event==='verified'&&h.goal.kind==='wait').length,1);
});
test('failed pickup replans once with the opposite hand, then stops on a second contact failure',()=>{
  const {t,r}=lab();r.start([pick,check]);
  const hand=r.plan.hand;
  function miss(){
    advance(r,()=>t.current.handling?.event==='pick');
    t.current.handling.point[1]+=.04;
    const steps=t.steps;advance(r,()=>t.steps!==steps||!t.active);
  }
  miss();assert.equal(r.plan.hand,1-hand);assert.equal(r.state,'running');
  miss();assert.equal(r.state,'blocked');assert.equal(r.index,0);assert.equal(t.parts[0].at,'工作台');
  assert.equal(r.history.filter(h=>h.event==='retry').length,1);
  assert.match(r.message,/接触/);
});
test('failed placement replans from current inventory without a second pick',()=>{
  const {t,r}=lab();r.start([deliver]);
  advance(r,()=>t.current.handling?.event==='place');t.current.handling.point[1]+=.02;
  advance(r,()=>r.retried);assert.equal(t.text,'放到A区');assert.ok(t.carried);
  advance(r);assert.equal(t.parts[0].at,'A区');assert.equal(r.state,'done');
});
test('joint faults and incorrect final positions block the queue instead of advancing',()=>{
  const {t,r}=lab();r.start([wait,check]);t.stop('fault');r.settle();
  assert.equal(r.state,'blocked');assert.match(r.message,/超时/);
  r.start([home,check],true);while(t.active)t.tick(.04);
  t.origin=.1;r.settle();assert.equal(r.state,'blocked');assert.equal(r.index,0);assert.match(r.message,/验收/);
});
test('new manual commands are never stopped by stale mission ownership or replaced automatically',()=>{
  const {t,r}=lab();r.start([wait,home]);t.start('左手挥手');r.settle();
  assert.equal(r.state,'interrupted');assert.ok(t.active);assert.equal(t.text,'左手挥手');
  t.stop();t.layout=W;assert.throws(()=>r.start([wait],true),/场景已更换/);
});
test('a changed inventory blocks the next goal at dispatch, even after a successful preview',()=>{
  const {t,r}=lab();r.start([wait,pick]);t.parts.length=0;
  advance(r);assert.equal(r.state,'blocked');assert.equal(r.index,1);assert.match(r.message,/工件/);
});
test('the next destination changes the selected hand even across human checkpoints',()=>{
  const {r,t}=lab(),list=[pick,check,wait,{...place,to:'周转箱'}];
  const near=M.preview(t,[pick])[0],plan=M.preview(t,list)[0];
  assert.equal(near.hand,0);assert.equal(plan.hand,1);assert.ok(plan.distance>near.distance);
  assert.match(plan.reason,/周转箱.*右手.*左手/);
  assert.equal(M.preview(t,[pick,home,list[3]])[0].hand,near.hand);
  r.start(list);advance(r);assert.equal(r.state,'confirm');assert.equal(t.carried.hand,1);
  r.confirm();advance(r);assert.equal(r.state,'done');assert.equal(t.parts[0].at,'周转箱');
  assert.equal(r.history[0].reason,plan.reason);
});
test('resuming after a placement contact already succeeded does not pick the part back up',()=>{
  const {t,r}=lab();r.start([deliver,wait]);
  advance(r,()=>t.parts[0].at==='A区'&&t.active);
  r.interrupt();r.start([deliver,wait],true);
  assert.equal(t.text,'站立');advance(r);
  assert.equal(r.state,'done');assert.equal(t.parts[0].at,'A区');assert.equal(t.carried,undefined);
});
test('the bundled mission completes from the default start after human approval',()=>{
  const {r,t}=lab(),doc=require('./samples/mission-bin.json');
  assert.equal(doc.format,'librobot-goals-1');
  r.start(doc.goals);advance(r);
  assert.equal(r.state,'confirm');assert.equal(t.carried.hand,1);
  r.confirm();advance(r);assert.equal(r.state,'done');assert.equal(r.index,4);
  assert.equal(t.parts[0].at,'周转箱');assert.ok(Math.hypot(t.position.x,t.position.z)<.001);
});
