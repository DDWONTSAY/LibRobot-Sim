'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const W=require('./workflow'),S=require('./sheets'),R=require('./retarget'),M=require('./motion'),C=require('./workcell3d');
const D=require('./domain'),B=require('./batch');
function runner(t=0,n=1){
  const r=new W.Runner(S.compile(S.example()));
  r.plan.starter=true;r.configure(n);
  if(t){r.play();r.tick(t);r.pause()}
  return r;
}
const wrist=(r,i)=>M.coordinate(C,r.current,r.offset/r.current.step.seconds,r.plan.design.station,M.offsets(r)).arms[i].wrist;
test('approach and pre-grasp retargets join both poses and preserve clocks, stock and confirmations',()=>{
  for(const t of [.26,.516,.563]){
    const r=runner(t),stock=r.stock,events=structuredClone(r.events),original=r.plan;
    const a=wrist(r,0),right=wrist(r,1),step=r.index,offset=r.offset;
    const p=R.prepare(r,'P1',515,380);
    assert.deepEqual(p.pose(0).arms[0].wrist,a);
    for(let i=0;i<=64;i++){
      const pose=p.pose(i/64);
      assert.deepEqual(pose.arms[1].wrist,right);
      assert.ok(pose.arms[0].extensionMargin>=0&&!pose.arms[0].holding);
    }
    assert.equal(r.plan,original);
    p.commit();
    assert.deepEqual(p.pose(1).arms[0].wrist,wrist(r,0));
    assert.notDeepEqual(wrist(r,0),a);
    assert.equal(original.design.zones[0].x,430);
    assert.equal(r.plan.design.station.items.find(q=>q.type==='left').x,515);
    assert.equal(r.plan.design.zones[0].x,515);
    assert.equal(r.index,step);assert.equal(r.offset,offset);
    assert.equal(r.stock,stock);assert.equal(r.stock.P1.qty,1);
    assert.deepEqual(r.events.slice(0,-1),events);
    assert.deepEqual(r.events.at(-1).toMM,{x:515,z:380});
    assert.throws(()=>p.commit());
    r.play();r.tick(100);
    assert.equal(r.status,'check');assert.equal(r.stock.P1.qty,0);
    assert.equal(r.events.filter(e=>e.event==='取料'&&e.from==='P1').length,1);
    r.confirm(true);r.tick(100);assert.equal(r.status,'check');
    r.confirm(true);r.tick(100);assert.equal(r.status,'done');
    assert.deepEqual(r.stock,B.forecast(original,1).stock);
  }
});
test('rejects overlap, unreachable, empty, held and stale targets without affecting execution',()=>{
  const r=runner(.45,2),before=JSON.stringify(r);
  for(const args of [['P1',0,335],['P1',590,530],['P1',780,340],['P1',500.1,350],['P1',NaN,335],['T1',490,335]])
    assert.throws(()=>R.prepare(r,...args));
  assert.equal(JSON.stringify(r),before);
  const p=R.prepare(r,'P1',490,335);
  r.play();r.tick(.15);r.pause();
  assert.throws(()=>p.commit(),/执行位置/);
  assert.throws(()=>R.prepare(r,'P1',490,335),/持件/);
  r.play();r.tick(1);assert.equal(r.status,'check');
  assert.throws(()=>R.prepare(r,'P1',490,335));
  r.confirm(false);assert.throws(()=>R.prepare(r,'P1',490,335));
  assert.equal(r.plan.design.zones[0].x,430);
});
test('multiple cycles retain approvals, manual shortage and correction without issuing extra supplies',()=>{
  const r=runner();
  R.prepare(r,'P2',-510,335).commit();r.configure(2);
  r.play();r.tick(10);r.confirm(true);r.tick(10);r.confirm(true);r.tick(10);
  assert.equal(r.status,'shortage');assert.equal(r.completed,1);
  const old=r.events.length;
  R.prepare(r,'P1',475,355).commit();
  assert.equal(r.shortage,'P1');assert.equal(r.events.length,old+1);
  assert.equal(B.report(r).approved,2);assert.equal(r.cycle,2);
  D.replenish(r);D.replenish(r);
  const delta=M.zero();delta.left.turn=8;M.apply(r,delta,'hold');
  R.prepare(r,'P2',-475,335).commit();
  assert.equal(M.offsets(r).left.turn,8);
  r.play();r.tick(10);r.confirm(true);r.tick(10);r.confirm(true);r.tick(10);
  assert.equal(r.completed,2);assert.equal(B.report(r).approved,4);
  assert.equal(B.report(r).supplied,2);
  assert.deepEqual(r.stock,B.forecast(r.plan,2).stock);
});
test('independent jobs keep their fixture definitions and rebind the original zone ID',()=>{
  const r=new W.Runner(S.compile(S.assembly())),st=structuredClone(r.plan.design.station);
  R.prepare(r,'P1',515,380).commit();
  assert.deepEqual(r.plan.design.station,st);
  assert.equal(r.plan.design.zones.find(q=>q.id==='P1').x,515);
  r.play(true);r.tick(1);assert.equal(r.status,'paused');
  assert.deepEqual(wrist(r,0),[.515,1.115,.38]);
  assert.throws(()=>R.prepare(new W.Runner(W.compile(W.inspection)),'P1',515,380));
});
