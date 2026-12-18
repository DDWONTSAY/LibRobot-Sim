// Two inspection poses in the pelvis frame. Preserve the rig's local rotations.
const {Rig}=require('../kinematics'),R=require('../model'),{palette}=require('../link-geometry');
const {makeTorso}=require('../torso'),{makeShoulderMount}=require('../upper-arm');
const fs=require('node:fs'),path=require('node:path'),dir=process.argv[2];
if(!dir)throw Error('Specify an output directory');
function pose(angles){
  const rig=new Rig(),j=rig.joints;
  rig.solve(Object.assign([...R.neutral],angles));
  const meshes=makeTorso(j),links=[];
  for(const id of [4,3,2]){
    const mesh=meshes[id-2];
    links.push({name:mesh.name,parent:id===4?'':meshes[id-1].name,
      position:id===4?[0,0,0]:j[id].position.toArray().map(n=>n*1000),
      rotation:j[id].quaternion.toArray(),parts:mesh.userData.parts});
  }
  for(const side of [-1,1]){
    const socket=makeShoulderMount(j[2],j[side<0?5:8],side);
    links.push({name:side<0?'RightSocket':'LeftSocket',parent:'Chest',
      position:socket.position.toArray().map(n=>n*1000),rotation:socket.quaternion.toArray(),parts:socket.userData.parts});
  }
  return links;
}
fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(path.join(dir,'hand.json'),JSON.stringify({palette,torso:true,poses:['neutral','turn'],
  neutral:pose({}),turn:pose({19:24,20:9,3:-6,2:8})}));
