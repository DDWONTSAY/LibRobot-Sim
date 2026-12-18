'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('./model'),{Terminal,compile}=require('./terminal');
test('waves lift the wrist, trace two mirrored arcs beside the head and settle',()=>{
  const rig=new (require('./kinematics').Rig)();
  const traces=['挥手','左手挥手'].map((text,side)=>{
    const t=new Terminal(),samples=[],extrema=[];
    t.start(text);
    const wrist=side?10:7;
    for(let i=0;i<800&&t.active;i++){
      const before=t.center.actual.slice(),index=t.index;
      t.tick(.016);
      t.center.actual.forEach((v,id)=>assert.ok(Math.abs(v-before[id])<=.016*R.speed(id)+1e-8));
      const {points,grips,margin}=t.solve(rig);
      assert.ok(margin>0);
      if(t.index>=1&&t.index<=5){
        const [x,y,z]=grips[side],outward=side?x:-x;
        assert.ok(points[wrist][1]>points[wrist-1][1]+.23);
        assert.ok(y>points[wrist-2][1]+.2&&outward>.3);
        samples.push([outward,y,z]);
        if(t.index!==index)extrema.push(outward);
      }
    }
    assert.equal(extrema.length,5);
    for(const peak of [1,3])assert.ok(extrema[peak]-extrema[peak+1]>.18);
    assert.equal(t.state,'done');
    assert.deepEqual(t.center.actual,R.neutral);
    return samples;
  });
  assert.deepEqual(traces[0],traces[1]);
});
function finish(t){
  for(let i=0;i<5000&&t.active;i++)t.tick(.01);
  assert.equal(t.state,'done');
}
test('one command produces synchronised routed targets and a precise hold',()=>{
  const t=new Terminal(),c=t.center;
  t.start('右肩 111 度 + 右肘 80 度 + 左腕 -40 度，然后保持 0.5 秒，站立');
  assert.deepEqual(t.current.commands[2].path,[0,1,2,8,9,10]);
  t.tick(.5);assert.deepEqual([c.actual[5],c.actual[6],c.actual[10]],[63.5,55,-20]);
  t.tick(.5);assert.equal(t.index,1);assert.equal(t.current.commands.length,30);
  t.tick(.25);c.paused=true;t.tick(10);assert.equal(t.time,1.25);
  assert.equal(t.state,'paused');c.paused=false;t.tick(.25);assert.equal(t.index,2);
  finish(t);assert.deepEqual(c.actual,R.neutral);
  assert.deepEqual(t.trace.map(e=>e.event),['下发','到位','保持','到位','下发','到位']);
  assert.ok(t.trace.filter(e=>e.event==='到位').every(e=>e.feedback.every(q=>q.error===0)));
});
test('invalid instructions reject the entire queue and leave a running job intact',()=>{
  const t=new Terminal();t.start('右臂抬起 80 度，站立');t.tick(.05);
  const saved=structuredClone(t.report()),target=t.center.target;
  for(const text of ['站立，左肘 146 度','躯干向左侧倾 31 度','右肩 50 度 + J-05=20','右手前伸','保持0秒','保持31秒','站立，'.repeat(33),'','抬起','右腕 -66°','左膝 5 度 + 双臂放下 + 右肩 5 度']){
    assert.throws(()=>t.start(text));assert.deepEqual(t.report(),saved);assert.equal(t.center.target,target);
  }
  finish(t);
});
test('torso is distributed over spine and pelvis with opposing neck correction',()=>{
  const t=new Terminal();t.start('躯干向左侧倾 20 度');finish(t);
  assert.deepEqual(t.center.actual.slice(1,5),[12,-6,-10,-4]);
  t.start('身体向右侧倾 10°');finish(t);
  assert.deepEqual(t.center.actual.slice(1,5),[-6,3,5,2]);
  assert.deepEqual(compile('J-06=120、左膝到35度')[0].request,{6:120,15:35});
  assert.equal(compile('双臂平举，保持 １ 秒，站立').length,3);
});
test('timeout, stop and manual takeover do not advance to stale targets',()=>{
  const t=new Terminal();t.start('右肘 105 度，左腕 18 度');
  const step=t.center.step;t.center.step=()=>{};
  t.tick(1);assert.equal(t.index,0);t.tick(1);assert.equal(t.state,'fault');
  assert.equal(t.center.moving,false);assert.equal(t.center.actual[10],0);
  t.center.step=step;t.start('双臂平举，保持 5 秒，下蹲');t.tick(.2);t.stop();
  const stopped=t.report().feedback;
  assert.equal(t.state,'stopped');t.center.send({5:123});t.center.step(3);t.tick(7);
  assert.equal(t.center.actual[5],123);assert.deepEqual(t.report().feedback,stopped);
  t.start('站立，保持 2 秒，左肘 65 度');
  t.center.send({7:20});t.tick(.1);assert.equal(t.state,'stopped');
  assert.equal(t.center.target[7],20);
});
test('both wave sides, squatting and arm motions stay inside ranges and rate limits',()=>{
  const t=new Terminal();t.start('右手挥手，左手挥手，下蹲，左臂抬起 75 度，双臂放下，站立');
  for(let i=0;i<1500&&t.active;i++){
    const before=t.center.actual.slice();t.tick(.017);
    for(const n of R.nodes.slice(1)){
      const a=t.center.actual[n.id];
      assert.ok(n.min<=a&&a<=n.max);
      assert.ok(Math.abs(a-before[n.id])<=.017*R.speed(n.id)+1e-7);
    }
  }
  assert.equal(t.state,'done');assert.deepEqual(t.center.actual,R.neutral);
  assert.ok(t.trace.some(e=>e.feedback.some(c=>c.id===9&&c.actual===118)));
  assert.ok(t.trace.some(e=>e.feedback.some(c=>c.id===12&&c.actual===85)));
});
