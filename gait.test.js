'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('./model'),K=require('./kinematics'),G=require('./gait'),{Terminal}=require('./terminal');
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);
function finish(t){
  for(let i=0;i<3000&&t.active;i++)t.tick(.017);
  assert.equal(t.status,'done');
}
test('both lead feet keep stance corners planted and soles level between samples',()=>{
  const rig=new K.Rig();
  for(const first of [0,1])for(const cm of [5,12,15]){
    const phases=G.plan(4,cm,first);
    assert.deepEqual(phases.filter(p=>p.swing!=null).map(p=>p.swing),[first,1-first,first,1-first,first]);
    let previous;
    for(const p of phases){
      const origin=G.anchor(p,.37);
      assert.ok(p.balance.minimum>=.005);
      for(let n=0;n<=150;n++){
        const u=n/150,a=G.at(p,u),frame=rig.solve(a,origin);
        for(const i of [0,1]){
          const point=frame.points[13+3*i];
          close(point[0],i===0?-.106:.106);
          if(i!==p.swing)close(point[2],.37+p.from[3+i]);
          const h=i===p.swing ? .032*Math.sin(Math.PI*u)**4:0;
          for(const corner of frame.corners[i])close(corner[1],h);
        }
        for(const axis of R.axes.slice(1)){
          const id=axis.id;
          assert.ok(a[id]>=axis.min&&a[id]<=axis.max);
          if(previous)assert.ok(Math.abs(a[id]-previous[id])<=R.speed(id)*(n?p.duration/150:0)+1e-7);
        }
        const [x,z]=G.offset(p,u);
        assert.ok(K.margin(frame.polygon,[frame.com[0]+x,frame.com[2]+z])>.004);
        previous=a;
      }
    }
    assert.deepEqual(previous,R.neutral);
  }
  assert.ok(G.plan(3,15)[3].duration>G.plan(3,5)[3].duration);
});
test('mixed commands keep world position, rate limits, and trajectory feedback',()=>{
  const t=new Terminal(),rig=new K.Rig();
  t.start('下蹲，前进 3 步，右脚先行前进 2 步步长 15 厘米，挥手');
  for(let i=0;i<3000&&t.active;i++){
    const dt=[.009,.04,.017,.024][i%4],before=t.center.actual.slice();
    t.tick(dt);
    t.center.actual.forEach((a,id)=>assert.ok(Math.abs(a-before[id])<=R.speed(id)*dt+1e-7));
    const state=t.solve(rig);
    if(state.walk){
      assert.ok(state.walk.margin>0);
      assert.ok(t.feedback.every(c=>!c.error));
    }
  }
  assert.equal(t.state,'done');close(t.origin,.66);
  assert.deepEqual(t.center.actual,R.neutral);
  for(const i of [13,16])close(t.solve(rig).points[i][2],.66);
  const exported=JSON.parse(JSON.stringify(t.report()));
  assert.ok(exported.steps.some(s=>s.gait?.balance.minimum>0));
  assert.ok(exported.trace.some(e=>e.origin?.foot===0&&e.progress===1));
  const last=exported.trace.filter(e=>e.ankles).at(-1);
  close(last.ankles[0][2],.66);close(last.ankles[1][2],.66);
  assert.deepEqual(last.support,[4,4]);
  t.start('前进1步');finish(t);close(t.origin,.78);
});
test('invalid walking commands do not replace the job, even in mid stride',()=>{
  const t=new Terminal(),rig=new K.Rig();
  t.start('前进 8 步每步 15 厘米');
  while(t.active&&t.index<4)t.tick(.02);
  t.tick(.62);
  assert.equal(t.current.gait.swing,0);
  const points=t.solve(rig).points,target=t.center.target,time=t.time;
  for(const bad of ['前进0步','前进9步','前进1步每步4厘米','前进2步每步16厘米','前进1步，前进1.5步']){
    assert.throws(()=>t.start(bad));assert.equal(t.center.target,target);
  }
  t.center.paused=true;t.tick(30);
  assert.deepEqual(t.solve(rig).points,points);assert.equal(t.time,time);
  t.center.paused=false;t.tick(.02);assert.ok(t.time>time);
  const frozen=t.solve(rig).points;
  t.stop();t.tick(10);assert.deepEqual(t.solve(rig).points,frozen);
  t.center.send({6:85});t.center.step(1);
  assert.deepEqual(t.solve(rig).points[16],frozen[16]);
  t.start('站立');finish(t);close(t.origin,.15);
});
test('missed setpoint stalls the gait clock and times out without switching feet',()=>{
  const t=new Terminal();t.start('前进 1 步');
  t.tick(.01);t.center.step=()=>{};t.tick(.2);
  const u=t.progress;
  for(let i=0;i<30;i++)t.tick(.1);
  assert.equal(t.progress,u);assert.equal(t.state,'fault');assert.equal(t.index,1);
  assert.equal(t.center.moving,false);
});
