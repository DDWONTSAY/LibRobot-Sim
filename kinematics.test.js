'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('./model'),K=require('./kinematics'),T=require('./terminal');
const rig=new K.Rig();
const solve=angles=>rig.solve(Object.assign([...R.neutral],angles));
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b);
test('30 independent axes keep the 16 original routes and reset together',()=>{
  assert.equal(R.axes.length,31);assert.equal(R.nodes.length,17);
  for(const axis of R.axes.slice(1)){
    const [cmd]=R.processTargets({[axis.id]:axis.max});
    assert.equal(cmd.path.at(-1),axis.joint);
    assert.equal(cmd.path[0],0);
    assert.throws(()=>R.processTargets({[axis.id]:axis.max+.01}));
  }
  const t=new T.Terminal();t.start('腰部转向 30 度 + 颈部转向 -15 度，双臂前举 65 度，保持 0.5 秒，站立');
  for(let i=0;i<500&&t.active;i++)t.tick(.01);
  assert.equal(t.status,'done');assert.deepEqual(t.center.actual,R.neutral);
  const hold=t.trace.find(e=>e.event==='保持');
  assert.equal(hold.feedback.length,30);
  assert.deepEqual(hold.feedback.filter(v=>[17,19,21,22].includes(v.id)).map(v=>v.actual),[-15,30,65,65]);
});
test('arm abduction and forward flexion differ in depth, link lengths remain rigid',()=>{
  const forward=solve({5:0,6:0,21:90}),side=solve({5:90,6:0});
  near(forward.points[7][2],.58);near(side.points[7][2],0);
  near(side.points[7][0],-.813);
  for(const p of [solve({}),solve(R.frames.squat[0]),solve({17:35,19:-50,20:56,21:78,25:33,12:12})]){
    const distance=(a,b)=>Math.hypot(...p.points[a].map((x,i)=>x-p.points[b][i]));
    near(distance(5,6),.302);near(distance(6,7),.278);
    near(distance(14,15),.392);near(distance(15,16),.387);
    near(Math.min(...p.corners.flat().map(q=>q[1])),0);
  }
});
test('sole contact, mass symmetry and signed margin including degenerate contacts',()=>{
  const stand=solve({}),low=solve(R.frames.squat[0]),single=solve({12:60});
  near(stand.com[0],0);assert.ok(stand.margin>.1);
  assert.deepEqual(stand.support,[4,4]);assert.deepEqual(low.support,[4,4]);
  assert.ok(low.com[1]<stand.com[1]&&low.margin>0);
  assert.deepEqual(single.support,[0,4]);near(single.margin,-.037);
  assert.equal(solve({4:8}).margin,null);
  const hull=K.hull([[1,0],[0,1],[0,0],[1,1],[.5,.5],[0,1]]);
  near(K.margin(hull,[.5,.5]),.5);near(K.margin(hull,[0,.5]),0);
  near(K.margin(hull,[2,2]),-Math.SQRT2);
  assert.equal(K.margin(K.hull([[0,0],[1,1],[2,2]]),[0,1]),null);
});
test('optional correction preserves total tilt, honours direct axis commands and never issues the preview',()=>{
  const t=new T.Terminal(),before=[...t.center.actual];
  const [original]=T.plan('躯干向左侧倾12度',before,false);
  assert.equal(original.balance.invalid,true);
  const [step]=T.plan('躯干向左侧倾12度',before,true);
  assert.deepEqual(step.original.request,original.request);assert.equal(step.request[4],0);
  near(step.request[2]+step.request[3],-12);
  assert.ok(step.balance.minimum>0&&!step.balance.invalid);
  assert.ok(solve(step.request).points[0][0]>0);
  assert.deepEqual(before,R.neutral);
  const [manual]=T.plan('骨盆 8 度 + 颈部转向 25 度',before,true);
  assert.deepEqual(manual.request,{4:8,17:25});assert.ok(manual.balance.invalid);
  const [risk]=T.plan('右膝60度',before,true);assert.ok(risk.balance.minimum<0);
  t.start('躯干向左侧倾12度',true);assert.deepEqual(t.current.request,step.request);
  t.tick(.03);t.stop();assert.equal(t.status,'stopped');
  assert.throws(()=>t.start('颈部转向 81 度'));assert.equal(t.center.moving,false);
});
