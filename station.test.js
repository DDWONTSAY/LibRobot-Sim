'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const L=require('./station-model'),C=require('./workcell3d'),W=require('./workflow');
const plan=W.compile(W.sample);
test('default layout in mm matches original workstation and pick height',()=>{
  const cfg=L.standard();
  assert.deepEqual(L.parse(JSON.parse(JSON.stringify(cfg))),cfg);
  assert.deepEqual(L.inspect(cfg).issues,[]);
  assert.ok(Math.abs(C.validatePath(plan,cfg)-.067636957719)<1e-9);
  for(const s of [-1,1]){
    assert.deepEqual(L.locations(cfg,s).bin,[s*.43,1.115,.335]);
    assert.deepEqual(L.locations(cfg,s).tray,[s*.112,1.115,.397]);
  }
});
test('invalid imports are rejected before use',()=>{
  const cfg=L.standard();
  for(const patch of [{width:'1440'},{depth:399},{height:NaN},{fore:401},{upper:Infinity},
    {items:[]},{items:[...cfg.items,cfg.items[0]]},{items:[...cfg.items,null]},
    {items:[...cfg.items,{type:'__proto__',x:0,z:350,angle:0}]},
    {items:[...cfg.items,{type:'rack',x:0,z:350,angle:45}]}])
    assert.throws(()=>L.parse({...cfg,...patch}));
});
test('check support, overlap, rotation and shortest horizontal footprint distance',()=>{
  const cfg=L.standard();
  const [right,tray,left]=cfg.items;
  assert.equal(L.measure(left,tray).gap,108);
  assert.equal(L.measure(left,right).center,860);
  const jig={type:'jig',angle:0,x:600,z:350};
  assert.ok(L.inside(cfg,jig));assert.ok(L.overlaps(jig,left));
  jig.angle=90;assert.ok(!L.overlaps(jig,left));
  assert.equal(L.measure(left,jig).gap,2);
  jig.x=700;cfg.items.push(jig);
  assert.ok(L.inspect(cfg).bad.has(jig));
  jig.x=430;assert.ok(L.inspect(cfg).bad.has(left));
});
test('placement finds free surface and respects object limit',()=>{
  const cfg={...L.standard(),width:2200,depth:1000};
  for(let i=0;i<12;i++){
    const item=L.vacant(cfg,L.extras[i%3]);
    assert.ok(item);
    cfg.items.push(item);
    assert.equal(L.inspect(cfg).issues.length,0);
  }
  assert.equal(L.vacant(cfg,'jig'),null);
});
test('independent hands, moving tray, arm lengths and wrist trajectories share one layout',()=>{
  const cfg={...L.standard(),height:940,upper:360,fore:355};
  cfg.items[2].x=470;cfg.items[1].x=-30;
  assert.deepEqual(L.inspect(cfg).issues,[]);
  assert.deepEqual(C.handPose(plan.steps[0],'left',1,cfg).point,[.47,1.155,.335]);
  assert.deepEqual(C.handPose(plan.steps[0],'right',1,cfg).point,[-.43,1.155,.335]);
  assert.deepEqual(C.handPose(plan.steps.at(-1),'left',1,cfg).object,[.082,.981,.397]);
  const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  for(const hand of W.hands) for(const frame of plan.steps) for(let i=0;i<=40;i++){
    const {point,s}=C.handPose(frame,hand,i/40,cfg);
    const arm=C.solveArm(s,point,cfg);
    assert.ok(Math.abs(dist(arm.shoulder,arm.elbow)-.36)<1e-9);
    assert.ok(Math.abs(dist(arm.elbow,arm.wrist)-.355)<1e-9);
  }
});
test('a bin can be on the desk but beyond arm reach',()=>{
  const cfg=L.standard();cfg.items[2].z=530;
  assert.ok(L.inside(cfg,cfg.items[2]));
  assert.match(L.inspect(cfg).issues.join(''),/左手取料超出臂展/);
  assert.throws(()=>C.validatePath(plan,cfg),/左手/);
  cfg.upper=420;cfg.fore=400;
  assert.equal(L.inspect(cfg).issues.length,0);
  assert.ok(C.validatePath(plan,cfg)>0);
});
