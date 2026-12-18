// Head and neck in millimetres relative to the neck pivot.
const {Rig}=require('../kinematics'),R=require('../model'),{palette}=require('../link-geometry');
const {makeHead}=require('../head');
const fs=require('node:fs'),path=require('node:path'),dir=process.argv[2];
if(!dir)throw Error('Specify an output directory');
function pose(angles){
  const rig=new Rig(),j=rig.joints,meshes=makeHead(j);
  rig.solve(Object.assign([...R.neutral],angles));
  return [1,0].map(i=>({name:meshes[i].name,parent:i?'':'Neck',
    position:i?[0,0,0]:j[i].position.toArray().map(a=>a*1000),
    rotation:j[i].quaternion.toArray(),parts:meshes[i].userData.parts}));
}
fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(path.join(dir,'hand.json'),JSON.stringify({palette,head:true,poses:['front','rear'],
  front:pose({}),rear:pose({17:30,18:9})}));
