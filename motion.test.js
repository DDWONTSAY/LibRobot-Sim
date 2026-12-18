'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const W=require('./workflow'),L=require('./station-model'),C=require('./workcell3d'),M=require('./motion');
const plan=W.compile(W.sample);
const config=L.standard();
const pose=(i,t,delta,cfg=config)=>M.coordinate(C,plan.steps[i],t,cfg,delta);
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);
test('automatic posture follows wrist targets while feet stay fixed and all links retain their lengths',()=>{
  const custom=require('./samples/station-wide.json');
  const manual=M.zero();
  Object.assign(manual.body,{lean:8,sink:35,yaw:-9});manual.right.swivel=20;
  for(const station of [config,custom])for(const delta of [M.zero(),manual]){
    for(const [i,frame] of plan.steps.entries())for(let j=0;j<=40;j++){
      const p=pose(i,j/40,delta,station);
      for(const arm of p.arms){
        const req=C.handPose(frame,arm.hand,j/40,station);
        near(distance(arm.shoulder,arm.elbow),station.upper/1000);
        near(distance(arm.elbow,arm.wrist),station.fore/1000);
        assert.deepEqual(arm.wrist,req.point);
        assert.deepEqual(arm.object,req.object);
        assert.equal(arm.fingers.digits.length,5);
        for(const d of arm.fingers.digits)assert.ok(d.joints.length===3&&d.joints.every(Number.isFinite));
      }
      for(const leg of p.legs){
        near(distance(leg.hip,leg.knee),.374);
        near(distance(leg.knee,leg.ankle),.37);
        assert.equal(leg.ankle[1],.12);assert.equal(leg.ankle[2],0);
      }
    }
  }
  assert.ok(pose(1,.5).legs[0].kneeAngle>pose(0,0).legs[0].kneeAngle);
});
test('all action boundaries match and release is asynchronous during the two-hand sample',()=>{
  for(let i=1;i<plan.steps.length;i++)assert.deepEqual(pose(i-1,1),pose(i,0));
  const [l,r]=pose(3,1).arms;
  assert.equal(l.fingers.gesture,'舒展');assert.equal(r.fingers.gesture,'合握');
  assert.equal(pose(4,1).arms[1].fingers.gesture,'舒展');
});
test('press extends index while other fingers bend',()=>{
  const task=W.parse('工序,时长秒,左手,右手\n定位,2,到装配位,等待\n压下,1,按压,等待');
  const [left,right]=M.coordinate(C,task.steps[1],.5,config).arms;
  assert.equal(left.fingers.gesture,'食指按压');
  assert.equal(left.fingers.digits[1].closure,0);
  assert.ok(left.fingers.digits[0].closure>60);
  assert.equal(right.fingers.gesture,'舒展');
});
test('swivel and independent fingers change the requested side only',()=>{
  const delta=M.zero();delta.left.swivel=24;delta.left.index=-25;
  const a=pose(1,1),b=pose(1,1,delta);
  assert.deepEqual(a.arms[1],b.arms[1]);
  assert.notDeepEqual(a.arms[0].elbow,b.arms[0].elbow);
  assert.deepEqual(a.arms[0].wrist,b.arms[0].wrist);
  assert.equal(b.arms[0].fingers.digits[1].closure,68);
  assert.deepEqual(a.arms[0].fingers.digits[0],b.arms[0].fingers.digits[0]);
});
test('unreachable body preference is reduced without changing endpoint',()=>{
  const cfg={...config,upper:260,fore:311};
  assert.ok(C.validatePath(plan,cfg)>0);
  const delta=M.zero();
  Object.assign(delta.body,{sink:-50,lean:-10,yaw:12});
  const result=pose(3,.5,delta,cfg);
  assert.ok(result.postureScale<1);
  for(const a of result.arms){
    assert.ok(a.extensionMargin>=-1e-9);
    assert.deepEqual(a.wrist,C.handPose(plan.steps[3],a.hand,.5,cfg).point);
  }
});
test('corrections do not override checks, use simulation time and expire smoothly',()=>{
  const r=new W.Runner(plan),delta=M.zero();
  delta.left.thumb=20;
  r.play();assert.throws(()=>M.apply(r,delta,'fade'));
  r.tick(8);assert.equal(r.status,'check');
  M.apply(r,delta,'fade');r.tick(10);
  assert.equal(r.status,'check');assert.equal(r.time,3.5);
  assert.equal(M.offsets(r).left.thumb,20);
  delta.left.thumb=-12;assert.equal(r.events.at(-1).correction.delta.left.thumb,20);
  r.confirm(true);r.tick(.5);near(M.offsets(r).left.thumb,10);
  r.pause();r.tick(6);near(M.offsets(r).left.thumb,10);
  r.play();r.tick(.5);assert.deepEqual(M.offsets(r),M.zero());
  r.tick(100);assert.equal(r.status,'check');r.confirm(false);
  assert.throws(()=>M.apply(r,delta,'hold'));
});
test('correction validation, manual release, per-run isolation and reset',()=>{
  const r=new W.Runner(plan),trial=new W.Runner(plan),delta=M.zero();
  for(const v of [NaN,-26,Infinity,'25']) {
    delta.right.thumb=v;assert.throws(()=>M.apply(r,delta,'hold'));
  }
  assert.equal(r.events.length,0);
  delta.right.thumb=15;M.apply(r,delta,'hold');r.play();r.tick(7);
  assert.deepEqual(M.offsets(r),delta);assert.deepEqual(M.offsets(trial),M.zero());
  M.apply(r,M.zero(),'hold');assert.equal(r.correction,null);
  M.apply(r,delta,'hold');r.reset();assert.equal(r.correction,null);
  assert.throws(()=>M.apply(new W.Runner(W.compile(W.inspection)),delta,'hold'));
});
