'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('./vendor/three.min'),{Rig}=require('./kinematics'),R=require('./model');
const {makeHead}=require('./head'),C=require('./workcell3d'),M=require('./motion');
const Work=require('./workflow'),Layout=require('./station-model');

test('neck orientation preserves the controller and the head stays on the neck axis',()=>{
  const rig=new Rig(),ref=new Rig(),[head,neck]=makeHead(rig.joints);
  const at=(mesh,y)=>mesh.localToWorld(new T.Vector3(0,y,0));
  for(const roll of [-40,0,40])for(const yaw of [-80,-30,0,30,80])for(const pitch of [-35,0,45]){
    const a=Object.assign([...R.neutral],{1:roll,17:yaw,18:pitch});
    const state=rig.solve(a);
    assert.deepEqual(state,ref.solve(a));
    assert.ok(at(head,0).distanceTo(at(neck,137))<1e-9);
    assert.ok(at(head,0).distanceTo(new T.Vector3(...state.points[0]))<1e-9);
  }
  for(const mesh of [head,neck])for(const key of ['normal','position'])
    assert.ok(mesh.geometry.attributes[key].array.every(Number.isFinite));
});

test('industrial meshes follow the solved shoulders, wrists, fingers and feet on both stations',t=>{
  const {robot,update,sides}=C.stationRobot(new T.Scene());
  const plan=Work.compile(Work.sample),delta=M.zero();
  Object.assign(delta.body,{lean:9,sink:40,yaw:-9,nod:15,look:-25});
  Object.assign(delta.left,{swivel:18,index:17,thumb:-8,turn:25});
  const close=(mesh,p,goal)=>assert.ok(mesh.localToWorld(new T.Vector3(...p)).distanceTo(new T.Vector3(...goal))<1e-8);
  const meshes=[];
  robot.traverse(o=>{if(o.isMesh)meshes.push(o)});
  for(const key of ['Chest','Head','Neck','Waist','Pelvis','ToolPalm','Shin','Foot','UpperArm','Forearm'])
    assert.ok(meshes.some(m=>m.name===key),key);
  let count=0;
  for(const cfg of [Layout.standard(),require('./samples/station-wide.json')])
    for(const adjust of [M.zero(),delta])for(const frame of plan.steps)for(let k=0;k<=10;k++){
      const pose=M.coordinate(C,frame,k/10,cfg,adjust);
      update(pose);
      robot.updateMatrixWorld(true);
      const sockets=meshes.filter(m=>m.name==='Socket');
      sides.forEach(({top,lower,thigh,shin,boot,wrist,fingers},i)=>{
        const arm=pose.arms[i],leg=pose.legs[i];
        close(sockets[i],[0,0,0],arm.shoulder);
        close(top.getObjectByName('UpperArm'),[0,-302,0],arm.elbow);
        close(lower.getObjectByName('Forearm'),[0,-278,0],arm.wrist);
        close(wrist.getObjectByName('ToolPalm'),[0,0,0],arm.wrist);
        close(thigh,[0,-392,0],leg.knee);
        close(shin,[0,-387,0],leg.ankle);
        close(boot,[0,-92,0],[leg.ankle[0],.012,leg.ankle[2]]);
        fingers.forEach((chain,n)=>chain.forEach((m,h)=>{
          assert.ok(Math.abs(m.rotation.x-arm.fingers.digits[n].joints[h]*Math.PI/180)<1e-9);
        }));
      });
      count++;
    }
  t.diagnostic(count+' industrial poses');
});

test('industrial digits clear the 90 mm sample cylinder through automatic closure',t=>{
  // Clip every triangle edge at the upper rim. For each digit the radial
  // tangent plane bounds the cylinder, even between the measured vertices.
  const {robot,update,sides}=C.stationRobot(new T.Scene());
  const plan=Work.compile(Work.sample),grasp=plan.steps[1],cfg=Layout.standard();
  const v=new T.Vector3(),m=new T.Matrix4(),axis=new T.Vector3();
  let min=Infinity;
  for(let k=0;k<=40;k++){
    const pose=M.coordinate(C,grasp,.4+k/200,cfg);
    update(pose);
    robot.updateMatrixWorld(true);
    sides.forEach(({wrist,fingers},side)=>{
      const anchor=new T.Matrix4().copy(wrist.matrixWorld).invert();
      if(k===40)assert.equal(pose.arms[side].gripClosure,1);
      fingers.forEach(chain=>{
        axis.set(0,0,1).applyQuaternion(chain[0].parent.quaternion);
        let gap=Infinity;
        for(const link of chain){
          m.multiplyMatrices(anchor,link.matrixWorld);
          const {attributes:{position},index}=link.geometry;
          const radial=[],height=[];
          for(let i=0;i<position.count;i++){
            v.fromBufferAttribute(position,i).applyMatrix4(m).multiplyScalar(1000);
            height.push(v.y+44);
            radial.push(v.dot(axis)-45);
            if(height[i]<=0)gap=Math.min(gap,radial[i]);
          }
          for(let i=0;i<index.count;i++){
            const a=index.array[i],b=index.array[i%3===2?i-2:i+1];
            if(height[a]*height[b]>=0)continue;
            const f=height[a]/(height[a]-height[b]);
            gap=Math.min(gap,radial[a]+f*(radial[b]-radial[a]));
          }
        }
        min=Math.min(min,gap);
        assert.ok(gap>.15,'clearance '+gap);
        if(k===40)assert.ok(gap<1);
      });
    });
  }
  t.diagnostic('Minimum projected clearance '+min.toFixed(3)+' mm');
});
