'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('./vendor/three.min'),K=require('./kinematics'),G=require('./gait'),R=require('./model');
const {makeLeg}=require('./leg'),{makeTorso}=require('./torso');

function setup(){
  const rig=new K.Rig(),pelvis=makeTorso(rig.joints)[2];
  const legs=[-1,1].map(side=>makeLeg(rig.joints,side));
  return {rig,pelvis,legs};
}
// Bound each primitive against the bisector of the knee bend. The hinge and
// the patella are attached to the femur, not part of the two tapered sleeves.
function bound(part,thigh,angle){
  const {at:[,y,z],size,r,axis,endRadius=r}=part;
  const h=(180-angle)*Math.PI/360,s=Math.sin(h),c=Math.cos(h);
  const d=thigh?392+y:-y,base=d*s+z*c;
  if(axis==='x')return base-r;
  if(axis==='y'){
    const t=(thigh?1:-1)*size/2;
    return base+Math.min(t*s-r*c,-t*s-endRadius*c);
  }
  assert.equal(axis,undefined);
  return base-(size[1]*s+size[2]*c)/2;
}
test('front-offset shells leave the posterior knee open through 125 degrees',t=>{
  const {legs}=setup();
  let gap=Infinity;
  for(const {thigh,shank} of legs)for(let a=0;a<=125;a++){
    const low=Math.min(...thigh.map(p=>bound(p,true,a)));
    const high=Math.min(...shank.map(p=>bound(p,false,a)));
    gap=Math.min(gap,low+high);
    assert.ok(low>0&&high>0,a+'° '+low+' / '+high);
  }
  t.diagnostic('Minimum knee separation '+gap.toFixed(3)+' mm');
  assert.ok(gap>2);
});

test('actual sole vertices match the solver at all four corners in gait, squat, pitch and roll',t=>{
  const {rig,legs,pelvis}=setup(),bare=new K.Rig(),v=new T.Vector3(),m=new T.Matrix4();
  const corners=legs.map(({meshes})=>{
    for(const mesh of meshes)for(const name of ['normal','position'])
      assert.ok(mesh.geometry.attributes[name].array.every(Number.isFinite));
    const pos=meshes[2].geometry.attributes.position;
    return K.sole.map(pt=>{
      const target=new T.Vector3(...pt).multiplyScalar(1000);
      for(let i=0;i<pos.count;i++)if(v.fromBufferAttribute(pos,i).distanceTo(target)<1e-6)return v.clone();
      assert.fail('Missing contact pad at '+pt);
    });
  });
  let gap=Infinity,poses=0;
  function verify(a,origin){
    const frame=rig.solve(a,origin);
    assert.deepEqual(frame,bare.solve(a,origin));
    legs.forEach(({meshes:[femur,,foot],thigh},i)=>{
      corners[i].forEach((point,k)=>{
        v.copy(point).applyMatrix4(foot.matrixWorld);
        assert.ok(v.distanceTo(new T.Vector3(...frame.corners[i][k]))<1e-8);
      });
      // A toe cap or a tread below the support plane would be visible even
      // if all four pads agreed with the solver.
      const soleY=Math.min(...frame.corners[i].map(c=>c[1]));
      const vertices=foot.geometry.attributes.position;
      let bottom=Infinity;
      for(let k=0;k<vertices.count;k++)
        bottom=Math.min(bottom,v.fromBufferAttribute(vertices,k).applyMatrix4(foot.matrixWorld).y);
      assert.ok(Math.abs(bottom-soleY)<1e-8,'Boot bottom differs from support by '+(bottom-soleY));
      // Pelvis below the hip versus the rigid thigh sleeve, measured along
      // the thigh axis. Exclude the spherical bearing and its connecting shaft.
      m.copy(femur.matrixWorld).invert().multiply(pelvis.matrixWorld);
      const pos=pelvis.geometry.attributes.position;
      let lowest=0;
      for(let n=0;n<pos.count;n++)lowest=Math.max(lowest,-v.fromBufferAttribute(pos,n).applyMatrix4(m).y);
      const start=Math.min(...thigh.map(p=>-p.at[1]-(p.axis==='x'?p.r:(p.axis?p.size:p.size[1])/2)));
      gap=Math.min(gap,start-lowest);
    });
    poses++;
  }
  for(const first of [0,1])for(const phase of G.plan(3,15,first)){
    for(let n=0;n<=12;n++)verify(G.at(phase,n/12),G.anchor(phase,.37));
  }
  for(let n=0;n<=50;n++){
    const a=R.neutral.slice();
    for(const [key,val] of Object.entries(R.frames.squat[0]))a[key]+=(val-a[key])*n/50;
    verify(a,0);
  }
  for(let hip=-20;hip<=90;hip+=2)verify(Object.assign([...R.neutral],{11:hip,14:hip}),0);
  for(let spread=0;spread<=45;spread++)for(const tilt of [-20,0,20]){
    verify(Object.assign([...R.neutral],{4:tilt,25:spread,26:spread}),0);
  }
  for(let roll=-25;roll<=25;roll+=5)for(let pitch=-35;pitch<=45;pitch+=5){
    verify(Object.assign([...R.neutral],{13:pitch,16:pitch,29:roll,30:roll}),{yaw:28,z:.25,twist:[15,-20]});
  }
  t.diagnostic(poses+' samples, minimum projected pelvis gap '+gap.toFixed(3)+' mm');
  assert.ok(gap>1);
});
