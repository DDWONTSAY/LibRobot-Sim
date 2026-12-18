// Export the same links used by BodyView, with Y=0 at the planted sole.
const {Rig}=require('../kinematics'),R=require('../model'),{palette}=require('../link-geometry');
const {makeTorso}=require('../torso'),{makeLeg}=require('../leg');
const fs=require('node:fs'),path=require('node:path'),dir=process.argv[2];
if(!dir)throw Error('Specify an output directory');
function pose(angles){
  const rig=new Rig(),j=rig.joints,links=[];
  rig.solve(Object.assign([...R.neutral],angles));
  function record(mesh,id,name,parent){
    links.push({name,parent,position:j[id].position.toArray().map(n=>n*1000),
      rotation:j[id].quaternion.toArray(),parts:mesh.userData.parts});
  }
  record(makeTorso(j)[2],4,'Pelvis','');
  for(const side of [-1,1]){
    const {meshes}=makeLeg(j,side);
    const prefix=side<0?'Right':'Left';
    meshes.forEach((mesh,i)=>record(mesh,(side<0?11:14)+i,prefix+mesh.name,i?prefix+meshes[i-1].name:'Pelvis'));
  }
  return links;
}
fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(path.join(dir,'hand.json'),JSON.stringify({palette,legs:true,poses:['stand','squat'],
  stand:pose({}),squat:pose(R.frames.squat[0])}));
