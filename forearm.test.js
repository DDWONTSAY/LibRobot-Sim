'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('./vendor/three.min'),{Rig}=require('./kinematics'),R=require('./model');
const {makeForearm}=require('./forearm'),{makeHand}=require('./hand');
test('wrist hub and palm stay registered through elbow flexion and wrist rotation',()=>{
  const rig=new Rig(),baseline=new Rig();
  const arms=[-1,1].map((s,i)=>{
    const elbow=rig.joints[6+i*3],wrist=rig.joints[7+i*3];
    const shell=makeForearm(elbow,s),{palm}=makeHand(wrist,s);
    const hub=shell.userData.parts.find(p=>p.axis==='ball');
    return {shell,palm,at:new T.Vector3(...hub.at)};
  });
  for(let flex=0;flex<=145;flex+=5){
    for(const pitch of [-65,0,65])for(const turn of [-90,0,90]){
      const a=R.neutral.slice();
      a[6]=a[9]=flex;a[7]=a[10]=pitch;a[27]=a[28]=turn;
      const state=rig.solve(a);
      const ref=baseline.solve(a);
      assert.deepEqual(state.grips,ref.grips);
      assert.equal(state.massKg,ref.massKg);
      assert.equal(state.margin,ref.margin);
      arms.forEach(({shell,palm,at},i)=>{
        const hub=shell.localToWorld(at.clone()),origin=palm.getWorldPosition(new T.Vector3());
        assert.ok(hub.distanceTo(origin)<1e-9);
        const center=palm.localToWorld(new T.Vector3(0,-125,0));
        assert.ok(center.distanceTo(new T.Vector3(...state.grips[i]))<1e-9);
      });
    }
  }
});
test('elbow covers face outward and the forearm stays a single finite mesh per side',()=>{
  for(const side of [-1,1]){
    const elbow=new T.Group(),shell=makeForearm(elbow,side);
    assert.equal(elbow.children.length,1);
    const {position,normal}=shell.geometry.attributes;
    assert.ok(position.array.every(Number.isFinite));
    assert.ok(normal.array.every(Number.isFinite));
    const cap=shell.userData.parts.find(p=>p.axis==='x'&&p.paint==='trim');
    assert.equal(Math.sign(cap.at[0]),side);
    shell.geometry.computeBoundingBox();
    assert.equal(shell.geometry.boundingBox.min.y,-314);
  }
});
