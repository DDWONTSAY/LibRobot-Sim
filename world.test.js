'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const K=require('./kinematics'),R=require('./model'),W=require('./world'),G=require('./gait'),{Terminal}=require('./terminal');
function close(a,b,tol=1e-7){assert.ok(Math.abs(a-b)<tol,a+' != '+b)}
function equalPoints(a,b){
  a.forEach((v,i)=>v.forEach((x,j)=>close(x,b[i][j])));
}
function finish(t){
  for(let i=0;i<50000&&t.active;i++)t.tick(.04);
  assert.equal(t.state,'done');
}
test('both turn directions, side steps and reverse travel keep stance sole fixed',()=>{
  const rig=new K.Rig();
  for(const command of ['左转90度','右转125度','向右侧移2步每步10厘米','左移3步','后退4步每步15厘米']){
    const base={x:.52,z:.65,yaw:37};
    const move=W.command(command,base,false);
    let last;
    for(const g of move.groups)for(const p of g.phases){
      const start=rig.solve(G.at(p,0),G.anchor(p,g.base));
      if(last)equalPoints(start.points,last.points);
      let previous=G.at(p,0);
      for(let i=1;i<=85;i++){
        const pose=G.at(p,i/85),state=rig.solve(pose,G.anchor(p,g.base,i/85));
        for(const foot of [0,1]){
          if(foot!==p.swing)equalPoints(start.corners[foot],state.corners[foot]);
          for(const v of state.corners[foot])assert.ok(v[1]>-1e-8);
        }
        pose.forEach((value,id)=>assert.ok(Math.abs(value-previous[id])<=p.duration*R.speed(id)/85+1e-6));
        previous=pose;last=state;
      }
    }
    equalPoints(last.points,rig.solve(R.neutral,move.end).points);
  }
});
test('route detours are clear along entire segments while direct motion is rejected',()=>{
  const from=[0,0],to=W.stops.B;
  assert.equal(W.hit(from,to),'周转箱');
  const route=W.route(from,to);assert.ok(route.length>2);
  for(let i=1;i<route.length;i++){
    const a=route[i-1],b=route[i];
    for(let n=0;n<=100;n++)assert.equal(W.blocked(a.map((v,k)=>v+(b[k]-v)*n/100)),undefined);
  }
  const t=new Terminal();t.world=true;
  assert.throws(()=>t.start('左转90度，前进8步'),/周转箱/);
  assert.throws(()=>t.start('前往 (0, 2.3)'),/边界/);
  assert.throws(()=>t.start('前往 B 区，前往 (1, 0.46)'),/周转箱/);
  assert.equal(t.state,'idle');
  assert.throws(()=>t.start('左移3步每步11厘米'));
  assert.throws(()=>t.start('右转181度'));
});
test('navigation uses current pose, handles multiple destinations and resumes after pause',()=>{
  const t=new Terminal(),rig=new K.Rig();t.world=true;
  t.start('前往B区，前往A区，前往C区，前往（0，0），挥手');
  while(t.active&&t.index<3)t.tick(.02);
  t.tick(.3);const state=t.solve(rig);
  t.center.paused=true;t.tick(8);assert.deepEqual(t.solve(rig),state);
  const target=t.center.target;
  assert.throws(()=>t.start('前往X1Z0.46'));assert.equal(t.center.target,target);
  t.center.paused=false;finish(t);
  close(t.position.x,0);close(t.position.z,0);
  for(const [x,z] of Object.values(W.stops)){
    assert.ok(t.trace.some(e=>e.ankles&&Math.abs((e.ankles[0][0]+e.ankles[1][0])/2-x)<1e-7&&
      Math.abs((e.ankles[0][2]+e.ankles[1][2])/2-z)<1e-7));
  }
  assert.deepEqual(t.center.actual,R.neutral);
  t.start('前往 (0, 0)');finish(t);assert.equal(t.steps.length,1);
});
test('body-relative movement uses the current heading, ground targets use absolute metres',()=>{
  const t=new Terminal();t.start('左转 90 度，前进 2 步，右移 2 步，后退 1 步');finish(t);
  close(t.position.x,.12);close(t.position.z,.16);close(t.position.yaw,90);
  t.start('前往 X-0.4 Z0.7');finish(t);close(t.position.x,-.4);close(t.position.z,.7);
  const rig=new K.Rig();
  t.start('右转60度');for(let i=0;i<120;i++)t.tick(.02);
  const frozen=t.solve(rig).points;t.stop();t.tick(1);equalPoints(frozen,t.solve(rig).points);
  t.start('前往 (0, 0)');finish(t);close(t.position.x,0);close(t.position.z,0);
});
