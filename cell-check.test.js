const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('./cell-check'),V=require('./workcell3d'),S=require('./sheets');
const L=require('./station-model'),W=require('./workflow'),P=require('./parts'),M=require('./motion');

test('scan does not edit stock, change the plan or report ordinary handoffs',()=>{
  const check=C.checker();
  for(const plan of [W.compile(W.sample),S.compile(S.example(L.standard())),S.compile(S.assembly()),S.compile(S.multistage())]){
    const before=JSON.stringify(plan);
    const rows=[...C.scan(plan,plan.design?.station||L.standard(),check)];
    assert.deepEqual(rows.flatMap(r=>r.hits),[]);
    assert.equal(rows.length,plan.steps.length);
    assert.ok(rows.every(r=>r.samples>=43));
    assert.equal(JSON.stringify(plan),before);
  }
  assert.throws(()=>[...C.scan(W.compile(W.inspection),L.standard(),check)],/没有双手轨迹/);
});

test('a reachable, valid station can still have wrist and workpiece interference',()=>{
  const cfg=L.standard();
  cfg.items.find(p=>p.type==='left').x=530;
  cfg.items.push({type:'rack',x:300,z:368,angle:90});
  assert.deepEqual(L.inspect(cfg).issues,[]);
  const plan=S.compile(S.example(cfg));
  assert.ok(V.validatePath(plan,cfg)>0);
  const check=C.checker();
  const rows=[...C.scan(plan,cfg,check)];
  assert.deepEqual(rows.filter(r=>r.hits.length).map(r=>r.step),[1,3,4,5,6]);
  const move=rows[2].hits;
  assert.ok(move.some(h=>h.a==='左前臂'&&h.kind==='vertex'));
  // Moving the rack back brings a vertical post into the part's swept path.
  const shifted=structuredClone(cfg);
  shifted.items.at(-1).z=440;
  assert.deepEqual(L.inspect(shifted).issues,[]);
  const shiftedPlan=S.compile(S.example(shifted));
  assert.ok(check(shiftedPlan.steps[2],.4,shifted).some(h=>h.a.startsWith('左手持件')&&h.kind==='overlap'));
  assert.equal(new Set(move.map(h=>h.a+'|'+h.b)).size,move.length);
  for(const {a,b,depthMm,pointMm,t} of move){
    assert.ok(depthMm>C.threshold&&t>=0&&t<=1&&pointMm.every(Number.isFinite));
    const match=check(plan.steps[2],t,cfg).find(h=>h.a===a&&h.b===b);
    assert.equal(match.depthMm,depthMm);
  }
  const frame=plan.steps[2],delta=M.zero();
  delta.body.sink=20;
  const pose=M.coordinate(V,frame,.6,cfg,delta),snapshot=JSON.stringify(pose);
  assert.ok(check(frame,.6,cfg,pose).length);
  assert.equal(JSON.stringify(pose),snapshot);
  assert.deepEqual(check(W.compile(W.sample).steps[0],0,L.standard()),[]);
});

test('asynchronous hand timers include both sides of each transfer and the end of the step',()=>{
  const t=C.times({leftSeconds:.1,rightSeconds:9,seconds:10});
  assert.equal(t[0],0);assert.equal(t.at(-1),1);
  for(const mid of [.005,.45]){
    assert.ok(t.some(x=>x<mid&&mid-x<.00001));
    assert.ok(t.some(x=>x>mid&&x-mid<.00001));
  }
  assert.ok(t.every((x,i)=>!i||x>t[i-1]));
});

test('a hole is free space for the pin, until radial overlap exceeds the tolerance',()=>{
  const box=(x,w)=>({x0:x-w,x1:x+w,y0:0,y1:30,z0:-w,z1:w});
  const round=(x,r,hole=0)=>({...box(x,r),x,z:0,r,hole});
  const sleeve=round(0,48,21);
  assert.equal(C.intersect(sleeve,round(0,20)),0);
  assert.equal(C.intersect(round(4,20),sleeve),3);
  assert.equal(C.intersect(box(0,10),sleeve),0);
  assert.ok(C.intersect(sleeve,box(15,10))>C.threshold);
  assert.ok(C.inside(sleeve,0,10,0)<=0);
  assert.equal(C.inside(sleeve,26,10,0),5);
  assert.equal(C.intersect(box(0,20),box(39.5,20)),0);
  assert.equal(C.intersect(box(0,20),box(39,20)),1);
});

test('pickup, insertion and stacking meet stock at the correct layer, without teleporting a carried part',()=>{
  const plan=S.compile(S.multistage()),cfg=plan.design.station;
  for(const [index,f] of plan.steps.entries()){
    for(const hand of W.hands){
      const at=t=>V.handPose(f,hand,t,cfg);
      if(index&&at(0).holding)
        assert.deepEqual(at(0).object,V.handPose(plan.steps[index-1],hand,1,cfg).object);
      for(const m of f.moves.filter(m=>m.hand===hand)){
        const t=m.at/f.step.seconds,left=at(t-1e-7),right=at(t+1e-7);
        assert.notEqual(left.holding,right.holding);
        const part=P.item(plan.design,m.code),zone=plan.design.zones.find(z=>z.id===m.id);
        const rule=P.rule(plan.design,m.id);
        const layer=rule?.mode==='叠放'&&m.code===rule.top?P.item(plan.design,rule.base).h:0;
        const center=[zone.x,cfg.height+16+layer+part.h/2,zone.z];
        for(const {object} of [left,right])object.forEach((n,i)=>assert.ok(Math.abs(n*1000-center[i])<.001,f.step.title));
      }
    }
  }
});
