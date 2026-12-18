'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('./scene-model'),W=require('./world'),{Terminal}=require('./terminal'),K=require('./kinematics');
function finish(t){
  for(let n=0;t.active&&n<10000;n++)t.tick(.04);
  assert.equal(t.status,'done');
}
test('round trips rebuild canonical names and detach the applied plan from the draft',()=>{
  const draft=S.initial();
  draft.obstacles[2].name='<foreignObject>';
  const scene=W.create(JSON.parse(JSON.stringify(draft)));
  assert.equal(scene.obstacles[2].name,'周转箱');
  assert.ok(Object.isFrozen(scene.obstacles[2])&&Object.isFrozen(scene.stops.A));
  draft.stops.A[1]=1.22;draft.obstacles[2].z=1;
  assert.equal(scene.stops.A[1],1.5);
  assert.deepEqual(W.create(scene.layout).layout,S.initial());
});
test('invalid imports cannot occupy robot, origin, other furniture or a target zone',()=>{
  for(const change of [
    a=>a.unit='cm',a=>a.size[0]=4,a=>a.obstacles[0].x=Infinity,
    a=>a.obstacles[1].w=-1,a=>a.obstacles[2].kind=91,
    a=>a.obstacles[2].x=3,a=>a.obstacles[2].x=-1.8,
    a=>a.obstacles[2].x=0,a=>a.obstacles.push({...a.obstacles[0]}),
    a=>a.stops.B=[1,.46],a=>a.stops.B=a.stops.A,a=>a.radii.A=.75,
    a=>delete a.stops.C,a=>a.stops.X=[2,1]
  ]){
    const draft=S.initial();change(draft);
    assert.throws(()=>W.create(draft));
  }
  assert.throws(()=>W.create(S.initial(),[{x:-1.93,z:-2.1}]),/当前位置/);
});
test('two terminals can navigate independently and completed records retain the earlier layout',()=>{
  const a=new Terminal(),b=new Terminal(),draft=S.initial();
  a.world=b.world=true;
  Object.assign(draft.obstacles[2],{x:1.5,z:-.6});
  draft.stops.D=[-1.25,-.5];draft.radii.D=.25;
  b.layout=W.create(draft);
  assert.equal(a.layout.route([0,0],a.layout.stops.B).length,4);
  assert.equal(b.layout.route([0,0],b.layout.stops.B).length,2);
  assert.throws(()=>a.start('前往D区'),/没有该目标区/);
  b.start('前往 D 区');finish(b);
  assert.ok(Math.hypot(b.position.x+1.25,b.position.z+.5)<1e-6);
  b.layout=W;
  assert.equal(b.taskScene.obstacles[2].x,1.5);
});
test('bearing is body-relative and approach ends facing the target without entering its footprint',()=>{
  const t=new Terminal();t.world=true;
  const s=W.inspect(W.home)[0];
  assert.equal(s.name,'周转箱');
  assert.ok(Math.abs(s.distance-Math.hypot(.67,.14))<1e-7);
  assert.ok(Math.abs(W.measure(W.obstacles[2],{...W.home,yaw:90}).bearing-s.bearing+90)<1e-6);
  assert.ok(W.inspect(W.home).some(o=>o.approach?.detour));
  t.start('靠近周转箱');finish(t);
  const end=W.inspect(t.solve(new K.Rig()).pose)[0];
  assert.ok(Math.abs(end.distance-.47)<1e-6);
  assert.ok(Math.abs(end.bearing)<1e-6);
  assert.ok(end.approach.length<1e-6);
  t.start('靠近周转箱');finish(t);assert.equal(t.steps.length,1);
});
test('a custom wall isolates objects and stops, and deleting it restores access',()=>{
  const data=S.initial(),wall=z=>({...S.item(2,z>0?1:2,1.05,z),w:.5,d:2});
  data.obstacles=[wall(-1.27),wall(1.27),S.item(4,1,2.28,-1.3)];
  const closed=W.create(data);
  assert.equal(closed.inspect(W.home).find(o=>o.name==='盆栽').approach,null);
  assert.throws(()=>closed.command('靠近盆栽',W.home,true),/没有可达站位/);
  assert.throws(()=>closed.command('前往B区',W.home,true),/没有可用通道/);
  data.obstacles=[];
  const open=W.create(data);
  assert.equal(open.inspect(W.home).length,0);
  assert.equal(open.route([0,0],open.stops.B).length,2);
  assert.throws(()=>open.command('靠近盆栽',W.home,true),/没有该物体/);
});
test('bundled layouts demonstrate the B route and reopening a closed aisle',()=>{
  const open=W.create(require('./samples/scene-open.json'));
  const closed=W.create(require('./samples/scene-closed.json'));
  assert.equal(open.route([0,0],open.stops.B).length,2);
  assert.throws(()=>closed.command('前往B区',W.home,true),/没有可用通道/);
  const edit=structuredClone(closed.layout);
  edit.obstacles=edit.obstacles.filter(o=>o.name!=='周转箱');
  const restored=W.create(edit).command('前往B区',W.home,true);
  assert.ok(Math.hypot(restored.end.x-2.15,restored.end.z-1.2)<1e-7);
});
