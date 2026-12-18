'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('./vendor/three.min'),{Rig}=require('./kinematics'),R=require('./model');
const {makeUpperArm,makeShoulderMount}=require('./upper-arm'),{makeForearm}=require('./forearm');

// Signed distance to the elbow bisector in the plane of flexion. Both local
// +Z axes point into the bend. Bound rounded boxes by their sharp corners.
function clearance(part,upper,angle){
  const {at:[,y,z],axis,size,r,endRadius=r}=part;
  const d=upper?302+y:-y;
  const a=(180-angle)*Math.PI/360,s=Math.sin(a),c=Math.cos(a);
  const center=d*s-z*c;
  if(axis==='ball'||axis==='x')return center-r;
  if(axis==='y'){
    const h=(upper?1:-1)*size/2;
    return center+Math.min(h*s-r*c,-h*s-endRadius*c);
  }
  assert.equal(axis,undefined);
  return center-(size[1]*s+size[2]*c)/2;
}
test('both arm shells clear the elbow bisector through 145 degrees, excluding the coaxial hinge',t=>{
  for(const side of [-1,1]){
    const upper=makeUpperArm(new T.Group(),side),fore=makeForearm(new T.Group(),side);
    const below=fore.userData.parts.filter(p=>p.axis!=='x'||Math.hypot(p.at[1],p.at[2])+p.r>54);
    const above=upper.userData.parts;
    let gap=Infinity;
    for(let angle=0;angle<=145;angle++){
      const limits=[above,below].map((parts,i)=>Math.min(...parts.map(p=>clearance(p,i===0,angle))));
      assert.ok(Math.min(...limits)>0,angle+'° '+limits);
      gap=Math.min(gap,limits[0]+limits[1]);
    }
    t.diagnostic('Minimum separating gap ≥ '+gap.toFixed(3)+' mm');
    assert.ok(gap>2);
  }
});
test('socket stays on chest, shoulder plate follows all three axes, elbow stays at 302 mm',()=>{
  const rig=new Rig(),bare=new Rig();
  for(const side of [-1,1]){
    const id=side===-1?5:8,chest=rig.joints[2],arm=rig.joints[id];
    const mount=makeShoulderMount(chest,arm,side),shell=makeUpperArm(arm,side);
    for(const lift of [0,90,170])for(const pitch of [-40,0,150])for(const turn of [-90,0,90]){
      const a=R.neutral.slice();
      a[id]=lift;a[id===5?21:22]=pitch;a[id===5?23:24]=turn;
      assert.deepEqual(rig.solve(a),bare.solve(a));
      const pos=o=>o.getWorldPosition(new T.Vector3());
      assert.ok(pos(mount).distanceTo(pos(arm))<1e-9);
      assert.ok(mount.getWorldQuaternion(new T.Quaternion()).angleTo(chest.getWorldQuaternion(new T.Quaternion()))<1e-6);
      assert.ok(shell.localToWorld(new T.Vector3(0,-302,0)).distanceTo(pos(rig.joints[id+1]))<1e-9);
    }
  }
});
