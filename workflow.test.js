const test=require('node:test');
const assert=require('node:assert/strict');
const W=require('./workflow');
const {handPose}=require('./workcell3d');
test('JSON and UTF-8 CSV round trips for both modes',()=>{
  for(const doc of [W.sample,W.inspection]) {
    const plan=W.compile(doc);
    assert.deepEqual(W.parse(JSON.stringify(W.documentOf(plan))),plan);
    assert.deepEqual(W.parse('\ufeff'+W.csv(plan),doc.name,doc.revision),plan);
  }
});
test('Excel paste retains empty trailing cells, quoted separators and line breaks',()=>{
  const p=W.parse('工序\t时长秒\t作业说明\t确认项\r\n检测\t1\t测试\t\r\n完成\t2\t"多行\n说明"\t');
  assert.equal(p.steps[1].step.note,'多行\n说明');
  const quoted=W.parse('工序,时长秒,作业说明\n检查,1,"检查 A,B 和 ""C"""');
  assert.equal(quoted.steps[0].step.note,'检查 A,B 和 "C"');
  assert.match(W.csv(W.parse('工序,时长秒\n=cmd,1')),/"'=cmd"/);
});
test('reject invalid schedules, missing hand, invalid timing and incorrect pick state',()=>{
  for(const row of ['工序,时长秒\nx,0','工序,时长秒\nx,3.111','工序,时长秒\nx,1e6','工序,时长秒,左手\nx,2,等待','工序,时长秒\nx,"2','工序,时长秒,左手,右手\nx,1,放置,等待','工序,时长秒,左手,右手\nx,1,抓取,等待','工序,时长秒,左手,右手\nx,1,无,等待','[]','{']) assert.throws(()=>W.parse(row));
  assert.throws(()=>W.compile({name:'a',steps:Array(201).fill({title:'1',seconds:1})}));
});
test('hand timing shares a clock, pause freezes both hands, checks block overshoot',()=>{
  const r=new W.Runner(W.compile(W.sample));
  assert.equal(r.plan.duration,11);
  assert.deepEqual(r.plan.waiting,{left:1.5,right:0});
  r.play();r.tick(.3);r.pause();r.tick(99);assert.equal(r.time,.3);
  r.play();r.tick(40);assert.equal(r.time,3.5);
  r.play();r.tick(40);assert.equal(r.time,3.5);
  r.confirm(true);r.tick(40);assert.equal(r.time,9);
  r.confirm(true);r.tick(40);assert.equal(r.status,'done');
  assert.equal(r.time,11);
  assert.equal(r.events.filter(e=>e.event==='人工通过').length,2);
});
test('single step stops at a boundary, rejection is terminal until reset',()=>{
  const r=new W.Runner(W.compile(W.sample));
  r.play(true);r.tick(30);assert.equal(r.status,'paused');assert.equal(r.index,1);
  r.play(true);r.tick(30);r.confirm(false);r.play();r.tick(1);assert.equal(r.status,'rejected');
  r.reset();assert.equal(r.status,'ready');assert.equal(r.time,0);
});
test('workpiece and wrist positions are continuous and parts finish at tray',()=>{
  const plan=W.compile(W.sample);
  for(const hand of W.hands){
    let last;
    for(const f of plan.steps){
      const start=handPose(f,hand,0);
      if(last)assert.deepEqual(start,last);
      last=handPose(f,hand,1);
    }
    assert.equal(Math.abs(last.object[0]),.112);
    assert.equal(last.closed,0);
  }
});
test('arm solutions preserve both link lengths along the full sampled path',()=>{
  const {solveArm,validatePath}=require('./workcell3d');
  const plan=W.compile(W.sample);
  const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  assert.ok(validatePath(plan)>0);
  for(const frame of plan.steps) for(const hand of W.hands) for(let i=0;i<=100;i++){
    const {s,point}=handPose(frame,hand,i/100);
    const {shoulder,elbow,wrist,elevation,flexion}=solveArm(s,point);
    assert.ok(Math.abs(distance(shoulder,elbow)-.323)<1e-9);
    assert.ok(Math.abs(distance(elbow,wrist)-.315)<1e-9);
    assert.ok(Number.isFinite(elevation+flexion));
  }
  for(const p of [[.243,1.398,0],[.243,1.398,1],[NaN,1,0]]) assert.throws(()=>solveArm(1,p),RangeError);
});
