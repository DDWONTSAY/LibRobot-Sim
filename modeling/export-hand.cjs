// Emit link-local CAD primitives and Three.js transforms in millimetres.
const {makeHand,palette}=require('../hand');
const {makeForearm}=require('../forearm');
const {makeUpperArm,makeShoulderMount}=require('../upper-arm');
const full=process.argv.includes('--arm');
const withArm=full||process.argv.includes('--forearm');
const T=require('../vendor/three.min');
const fs=require('node:fs'),path=require('node:path');
const dir=process.argv[2];
if(!dir)throw Error('Specify an output directory');
fs.mkdirSync(dir,{recursive:true});
function pose(side,value){
  const wrist=new T.Group(),hand=makeHand(wrist,side);
  hand.setClosure(value);
  const links=[];
  function record(o){
    links.push({name:o.name,parent:o.parent.name,position:o.position.toArray(),
      rotation:o.quaternion.toArray(),parts:o.userData.parts});
  }
  if(withArm){
    const arm=new T.Group(),elbow=new T.Group();
    if(full){
      record(makeShoulderMount(new T.Group(),arm,side));
      record(makeUpperArm(arm,side));
      elbow.name='UpperArm';
    }
    const forearm=makeForearm(elbow,side);
    if(full){
      forearm.position.y=-302;
      forearm.rotation.x=-(value?110:18)*Math.PI/180;
    }
    record(forearm);
    wrist.name='Forearm';
    hand.palm.position.y=-278;
  }
  hand.palm.traverse(record);
  return links;
}
fs.writeFileSync(path.join(dir,'hand.json'),JSON.stringify({palette,withArm,full,open:pose(-1,0),grasp:pose(1,1)}));
