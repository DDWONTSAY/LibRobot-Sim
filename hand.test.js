'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('./vendor/three.min'),{makeHand}=require('./hand');
const {Terminal}=require('./terminal'),{Rig}=require('./kinematics'),world=require('./world');
const V=T.Vector3;
test('both hands preserve their hinge lengths and mirror every pose',()=>{
  const hands=[-1,1].map(s=>makeHand(new T.Group(),s));
  for(let step=0;step<=20;step++){
    for(const h of hands){
      h.setClosure(step/20);h.palm.updateMatrixWorld(true);
      assert.equal(h.digits.length,5);
    }
    hands[0].digits.forEach(({joints,lengths},i)=>{
      assert.equal(joints.length,3);
      for(let j=0;j<3;j++){
        const a=joints[j],b=hands[1].digits[i].joints[j];
        const end=new V(0,-lengths[j],0);
        const point=a.localToWorld(end.clone());
        if(j<2)assert.ok(point.distanceTo(joints[j+1].getWorldPosition(new V()))<1e-9);
        point.x*=-1;
        assert.ok(point.distanceTo(b.localToWorld(end))<1e-9);
        assert.equal(a.geometry,b.geometry);
      }
    });
  }
});

function gap(mesh){
  const grip=mesh.worldToLocal(new V(0,-.125,0));
  const g=mesh.geometry,pos=g.attributes.position,idx=g.index.array;
  const tri=new T.Triangle(),p=new V();
  let nearest=Infinity;
  for(let i=0;i<idx.length;i+=3){
    tri.a.fromBufferAttribute(pos,idx[i]);
    tri.b.fromBufferAttribute(pos,idx[i+1]);
    tri.c.fromBufferAttribute(pos,idx[i+2]);
    tri.closestPointToPoint(grip,p);
    nearest=Math.min(nearest,grip.distanceToSquared(p));
  }
  return Math.sqrt(nearest)-29;
}
test('all five digits approach the 58 mm handle without crossing it',()=>{
  const h=makeHand(new T.Group(),1);
  for(let i=0;i<=32;i++){
    h.setClosure(i/32);h.palm.updateMatrixWorld(true);
    assert.ok(gap(h.palm)>0);
    for(const {joints} of h.digits){
      const distance=Math.min(...joints.map(gap));
      assert.ok(distance>0,joints[0].name+' intersects the handle');
      if(i===0)assert.ok(distance>4);
      if(i===32)assert.ok(distance<1.5);
    }
  }
});

test('thumb clears the stem and upper rim while carrying to the floor and tote',()=>{
  const rig=new Rig(),hand=makeHand(rig.joints[7],-1),point=new V(),center=new V();
  for(const dest of ['A区','周转箱']){
    const t=new Terminal();t.world=true;t.layout=world;t.start('右手搬运蓝件到'+dest);
    let sampled=0;
    for(let n=0;t.active&&n<10000;n++){
      t.tick(.05);
      if(!t.carried)continue;
      const frame=t.solve(rig);
      hand.setClosure(frame.closure[0]);
      hand.palm.updateWorldMatrix(true,true);
      center.fromArray(frame.grips[0]);
      for(const obj of hand.digits[4].joints){
        const pos=obj.geometry.attributes.position;
        for(let j=0;j<pos.count;j++){
          point.fromBufferAttribute(pos,j).applyMatrix4(obj.matrixWorld).sub(center);
          if(point.y>=0)continue;
          const r=point.y<-.059?.064:.014;
          if(point.x**2+point.z**2<r*r)assert.fail(obj.name+' inside workpiece at '+t.time);
        }
      }
      sampled++;
    }
    assert.ok(sampled>10);
    assert.equal(t.state,'done');
  }
});
