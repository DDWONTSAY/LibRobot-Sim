'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('./vendor/three.min'),{Rig}=require('./kinematics'),R=require('./model');
const {Terminal}=require('./terminal'),H=require('./handling');
const {makeHand}=require('./hand'),{makeLeg}=require('./leg'),{makeForearm}=require('./forearm');

test('both hands stay on their side of the transfer midplane through closure',t=>{
  const rig=new Rig(),sim=new Terminal(),point=new T.Vector3();
  const hands=[-1,1].map((s,i)=>makeHand(rig.joints[7+3*i],s));
  sim.world=true;
  sim.start('右手抓取蓝件，交给左手');
  const step=sim.steps.find(s=>s.handling?.event==='pass');
  const angles=Object.assign([...R.neutral],step.request);
  const {grips}=rig.solve(angles);
  assert.ok(Math.abs(grips[1][0]-grips[0][0]-H.passSpan)<1e-9);
  assert.ok(H.passSpan<.16);
  let gap=Infinity;
  // Independent closure sweeps also cover the two different release orders.
  for(const [i,hand] of hands.entries())for(let k=0;k<=64;k++){
    hand.setClosure(k/64);
    hand.palm.updateWorldMatrix(true,true);
    hand.palm.traverse(mesh=>{
      const pos=mesh.geometry.attributes.position;
      for(let n=0;n<pos.count;n++){
        const x=point.fromBufferAttribute(pos,n).applyMatrix4(mesh.matrixWorld).x;
        gap=Math.min(gap,1000*(i?x:-x));
      }
    });
  }
  t.diagnostic('Minimum distance from transfer midplane '+gap.toFixed(2)+' mm');
  assert.ok(gap>5);
});

test('medial elbow bearings clear the outer knee caps at a two-handed floor reach',()=>{
  const rig=new Rig(),j=rig.joints;
  const sides=[-1,1].map((s,i)=>{
    const fore=makeForearm(j[6+3*i],s),[thigh]=makeLeg(j,s).meshes;
    const pins=mesh=>mesh.userData.parts.filter(p=>p.axis==='x');
    const elbow=Math.min(...pins(fore).map(p=>s*p.at[0]-p.size/2));
    const knee=Math.max(...pins(thigh).filter(p=>Math.abs(p.at[1]+392)<50).map(p=>s*p.at[0]+p.size/2));
    return {s,elbow,knee};
  });
  for(const lift of [0,.115]){
    const pose={x:0,z:0,yaw:0};
    const goal=H.reach({type:'floor',point:[0,.18,.53]},pose,2,lift);
    const {points}=rig.solve(Object.assign([...R.neutral],goal));
    for(const [i,{s,elbow,knee}] of sides.entries()){
      const span=s*(points[6+3*i][0]-points[12+3*i][0])*1000;
      assert.ok(span+elbow-knee>5);
    }
  }
});
