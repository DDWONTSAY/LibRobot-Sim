// Offline collision audit. Use the real BodyView builders without a GPU.
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const T=require('../vendor/three.min'),R=require('../model'),K=require('../kinematics');
const {Terminal}=require('../terminal'),{link}=require('../link-geometry');
const {makeHand}=require('../hand');
const step=.025;
const jobs=[
  ['walk','前进 3 步，右脚先行前进 2 步步长 15 厘米'],
  ['squat','下蹲，站立'],
  ['wave','右手挥手，左手挥手，站立'],
  ['passRL','右手抓取蓝件，交给左手',true],
  ['passLR','左手抓取蓝件，交给右手',true],
  ['carry','双手搬运蓝件到 A 区，双手搬运蓝件到工作台',true],
  ['floorR','右手搬运蓝件到 A 区',true],
  ['floorL','左手搬运蓝件到 A 区',true],
  ['lowR','右手搬运蓝件到周转箱',true],
  ['lowL','左手搬运蓝件到周转箱',true]
];
function fixture(){
  const rig=new K.Rig(),hands=[],j=rig.joints,window={};
  vm.runInNewContext(fs.readFileSync(require.resolve('../body3d'),'utf8'),{
    window,THREE:{...T,WebGLRenderer:class{setPixelRatio(){}}},devicePixelRatio:1,
    Torso:require('../torso'),...require('../head'),...require('../leg'),...require('../upper-arm'),...require('../forearm'),
    makeHand(wrist,side){
      const hand=makeHand(wrist,side);
      hands.push(hand);
      return hand;
    }
  });
  assert.ok(window.BodyView(null,rig));
  assert.equal(hands.length,2);
  const links=new Map(),assets=[];
  function attach(name,node,points){
    if(!links.has(name))links.set(name,{node,shapes:[]});
    const body=links.get(name);
    assert.equal(node,body.node);
    const center=new T.Box3().setFromPoints(points).getCenter(new T.Vector3());
    const vertex=[...new Set(points.map(p=>p.sub(center).toArray().map(x=>Math.round(x*1e7)/1e7).join(' ')))].join(' ');
    let mesh=assets.indexOf(vertex);
    if(mesh<0){mesh=assets.length;assets.push(vertex)}
    body.shapes.push({mesh,center:center.toArray()});
  }
  rig.root.traverse(obj=>{
    if(!obj.isMesh)return;
    let joint=obj.parent;
    while(!j.includes(joint))joint=joint.parent;
    const id=j.indexOf(joint),pos=obj.geometry.attributes.position;
    const side=id<=4?'':id<=7||id>=11&&id<=13?'R':'L';
    const parts=obj.userData.parts;
    assert.ok(parts?.length,obj.name);
    const label=obj.name==='Socket'?(obj.position.x<0?'R':'L')+'Socket':side+obj.name;
    // Keep the batched link's actual vertices, split only at primitive boundaries.
    let index=0;
    for(const [i,part] of parts.entries()){
      const single=link(new T.Group(),'source',[0,0,0],[part]).geometry.attributes.position;
      const points=[];
      for(let k=0;k<single.count;k++,index++){
        const p=new T.Vector3().fromBufferAttribute(pos,index);
        assert.ok(p.equals(new T.Vector3().fromBufferAttribute(single,k)));
        points.push(p.multiplyScalar(.001));
      }
      const name=obj.name==='Socket'&&i===0?label+'Spindle':label;
      attach(name,obj,points);
    }
    assert.equal(index,pos.count);
  });
  function pose(sim){
    const state=sim.solve(rig);
    for(const {id,min,max,name} of R.axes.slice(1)){
      const value=sim.center.actual[id];
      assert.ok(value>=min-1e-8&&value<=max+1e-8,name+' outside limits at '+sim.time);
    }
    hands.forEach((h,i)=>h.setClosure(state.closure?.[i]));
    rig.root.updateMatrixWorld(true);
    const transforms=[];
    for(const {node} of links.values()){
      const p=new T.Vector3(),q=new T.Quaternion(),scale=new T.Vector3();
      node.matrixWorld.decompose(p,q,scale);
      assert.ok(scale.distanceTo(new T.Vector3().setScalar(j.includes(node)?1:.001))<1e-9);
      transforms.push(p.x,p.y,p.z,q.w,q.x,q.y,q.z);
    }
    assert.ok(transforms.every(Number.isFinite));
    return {t:sim.time,action:sim.current?.handling?.event||sim.current?.title,
      angles:sim.center.actual,origin:sim.origin,closure:state.closure||[0,0],
      corners:state.corners.flat(),transforms};
  }
  return {pose,model:{step,assets,sole:K.sole,jobs,links:[...links].map(([name,v])=>({name,shapes:v.shapes}))}};
}
function run(write){
  const {model,pose}=fixture();
  write(model);
  for(const [name,angles] of [['neutral',{}],['armControl',{5:90,21:150}],['legControl',{25:-20,26:-20}]]){
    const sim=new Terminal();
    Object.assign(sim.center.actual,angles);
    write({name,...pose(sim)});
  }
  // Exercise coupled neck axes across their full ranges, including endpoints.
  const neck=new Terminal();
  for(let yaw=-80;yaw<=80;yaw+=10)for(let pitch=-35;pitch<=45;pitch+=10)
    for(let roll=-40;roll<=40;roll+=10){
      Object.assign(neck.center.actual,{1:roll,17:yaw,18:pitch});
      write({name:'neckSweep',...pose(neck)});
    }
  // Reproduce the old transfer with the receiving hand still open.
  const old=new Terminal();
  old.world=true;
  Object.assign(old.parts[0],{hand:0,at:null});
  const twist=-Math.asin(.183/(.403*Math.sin(102*Math.PI/180)))*180/Math.PI;
  Object.assign(old.center.actual,{5:0,6:102,8:0,9:102,23:twist,24:twist});
  write({name:'thumbControl',...pose(old)});
  for(const [name,command,world] of jobs){
    const sim=new Terminal();
    sim.world=!!world;
    sim.start(command);
    write({name,...pose(sim)});
    for(let i=0;sim.active&&i<24000;i++){
      sim.tick(step);
      write({name,...pose(sim)});
    }
    assert.equal(sim.state,'done',name);
  }
  write({complete:true});
}
if(require.main===module)run(record=>{
  const bytes=Buffer.from(JSON.stringify(record)+'\n');
  for(let i=0;i<bytes.length;)i+=fs.writeSync(1,bytes,i,bytes.length-i);
});
module.exports={fixture};
