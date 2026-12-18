'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('./vendor/three.min'),R=require('./model'),{Rig}=require('./kinematics');
const {makeTorso,chestProbe}=require('./torso');
const {makeUpperArm,makeShoulderMount}=require('./upper-arm');
const {Terminal}=require('./terminal');

function fixture(){
  const rig=new Rig(),j=rig.joints,torso=makeTorso(j);
  const arms=[-1,1].map((side,i)=>{
    const arm=j[5+i*3],shell=makeUpperArm(arm,side);
    const mount=makeShoulderMount(j[2],arm,side);
    return {side,shell,mount,probe:chestProbe(torso[0],shell)};
  });
  return {rig,torso,arms};
}
test('torso meshes preserve all rig frames, grips, mass and balance',()=>{
  const {rig,torso,arms}=fixture(),bare=new Rig();
  for(const mesh of torso){
    for(const name of ['normal','position'])assert.ok(mesh.geometry.attributes[name].array.every(Number.isFinite));
  }
  for(const yaw of [-60,0,60])for(const lean of [-35,0,35])for(const pitch of [-25,0,65]){
    const a=Object.assign([...R.neutral],{19:yaw,3:lean,20:pitch,2:-lean/2});
    assert.deepEqual(rig.solve(a),bare.solve(a));
    torso.forEach((mesh,i)=>{
      const frame=rig.joints[i+2];
      const p=mesh.localToWorld(new T.Vector3(100,150,35));
      assert.ok(p.distanceTo(frame.localToWorld(new T.Vector3(.1,.15,.035)))<1e-9);
    });
    arms.forEach(({mount},i)=>{
      const p=mount.getWorldPosition(new T.Vector3());
      assert.ok(p.distanceTo(rig.joints[5+3*i].getWorldPosition(new T.Vector3()))<1e-9);
    });
  }
});

test('chest and fixed collars separate from upper arms through sampled sweeps and handoffs',t=>{
  const {rig,torso,arms}=fixture();
  // Project both meshes onto candidate planes. A positive separation on
  // any axis bounds the clearance of all triangles, including their interiors.
  const directions=[0,.05,-.05,.1,-.1,.2,-.2,.3,-.3];
  const planes=arms.map(({side,mount})=>directions.flatMap(slope=>(slope<0?[0]:[0,.06,.12,.18]).map(z=>{
    const axis=new T.Vector3(side,slope,z).normalize();
    const pos=torso[0].geometry.attributes.position,point=new T.Vector3();
    // Exclude only the central spindle that mates with the shoulder ball.
    let limit=Math.max(...mount.userData.parts.slice(1).map(q=>
      (233+q.at[0]*side+q.size/2)*Math.abs(axis.x)+q.r*Math.hypot(axis.y,axis.z)));
    for(let i=0;i<pos.count;i++)limit=Math.max(limit,point.fromBufferAttribute(pos,i).dot(axis));
    return {axis,limit};
  })));
  let gap=Infinity,count=0;
  const p=new T.Vector3(),m=new T.Matrix4();
  function check(a){
    rig.solve(a);
    for(const {shell,side,probe} of arms){
      const pos=shell.geometry.attributes.position;
      m.copy(torso[0].matrixWorld).invert().multiply(shell.matrixWorld);
      let best=-Infinity;
      for(const {axis,limit} of planes[side===1?1:0]){
        let low=Infinity;
        for(let i=0;i<pos.count;i++){
          p.fromBufferAttribute(pos,i).applyMatrix4(m);
          low=Math.min(low,p.dot(axis));
        }
        best=Math.max(best,low-limit);
        if(best>4)break;
      }
      gap=Math.min(gap,best);
      assert.equal(probe(),false);
    }
    count++;
  }
  for(const [axis,mirror] of [[5,8],[21,22],[23,24],[19,19]]){
    for(let n=R.axes[axis].min;n<=R.axes[axis].max;n+=2)
      check(Object.assign([...R.neutral],{[axis]:n,[mirror]:n}));
  }
  for(const frame of R.frames.wave)check(Object.assign([...R.neutral],R.frames.wave[0],frame));
  for(const [from,to] of [['右','左'],['左','右']]){
    const sim=new Terminal();sim.world=true;
    sim.start(from+'手抓取蓝件，交给'+to+'手');
    let checked=false;
    for(let n=0;sim.active&&n<12000;n++){
      sim.tick(.025);
      if(['pick','pass'].includes(sim.current?.handling?.event)){
        check(sim.center.actual);
        if(sim.current.handling.event==='pass')checked=true;
      }
    }
    assert.ok(checked);
    assert.equal(sim.state,'done');
  }
  t.diagnostic(count+' poses, minimum projected gap '+gap.toFixed(2)+' mm');
  assert.ok(gap>1);
});

test('combined flexion and abduction can cross the chest, with side-specific recovery',()=>{
  const {rig,arms}=fixture();
  for(const i of [0,1]){
    const a=Object.assign([...R.neutral],{[5+i*3]:90,[21+i]:150});
    rig.solve(a);
    assert.equal(arms[i].probe(),true);
    assert.equal(arms[i].probe(),true);
    assert.equal(arms[1-i].probe(),false);
    rig.solve(R.neutral);
    assert.equal(arms[i].probe(),false);
  }
});
