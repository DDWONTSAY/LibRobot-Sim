/* Shoulder origin in metres on the chest, local part dimensions in mm. */
(function(root){
  'use strict';
  const {box,pin,taper,link}=typeof module==='object'?require('./link-geometry'):root.LinkGeometry;
  function makeShoulderMount(chest,arm,side){
    const mount=link(chest,'Socket',arm.position.toArray(),[
      // The spindle enters the shoulder ball. Keep the wide fixed collar inboard.
      pin('joint',[-side*90,0,0],41,58),
      pin('pad',[-side*103,0,0],62,16),
      pin('steel',[-side*93,0,0],60,5),
      pin('trim',[-side*89,0,0],55,3)
    ]);
    mount.scale.setScalar(.001);
    return mount;
  }
  function makeUpperArm(arm,side){
    const parts=[
      {paint:'joint',axis:'ball',at:[0,0,0],r:76},
      // Stepped end cap stays inside the shoulder's 86 mm swept radius.
      pin('shell',[side*22,0,0],77,30),
      pin('shell',[side*41,0,0],71,10),
      pin('steel',[side*48,0,0],67,6),
      pin('joint',[side*54,0,0],63,6),
      pin('shell',[side*59,0,0],58,6),
      pin('pad',[side*65,0,0],42,8),
      pin('trim',[side*71,0,0],34,6),
      pin('joint',[side*75,0,0],28,4),
      pin('steel',[side*78,0,0],16,4),
      pin('pad',[side*81,0,0],11,3),
      pin('joint',[0,-72,-6],55,39,'y'),
      pin('steel',[0,-82,-9],59,8,'y'),
      // Leave the inside of the elbow clear at 145 degrees of flexion.
      taper('shell',86,105,59,68,-15),
      taper('shell',105,158,68,57,-15),
      taper('joint',158,164,56,55,-15),
      taper('shell',164,221,55,37,-15),
      taper('steel',221,226,37,35,-15),
      pin('trim',[0,-229,-15],34,6,'y'),
      pin('joint',[0,-238,-16],32,12,'y'),
      box('joint',[0,-249,-18],[59,40,51],11),
      box('pad',[side*59,-127,-15],[16,61,36],6),
      box('steel',[side*67,-127,-15],[3,55,29],1.4),
      box('joint',[0,-114,49],[31,26,9],4),
      box('light',[0,-112,54],[21,5,2],.9)
    ];
    for(const sign of [-1,1]){
      for(const z of [-1,1])parts.push(pin('joint',[side*63,sign*35,z*35],3,3));
      parts.push(pin('joint',[side*69,-127+sign*22,-15],2.5,2));
    }
    for(let i=-1;i<=1;i++)parts.push(box('pad',[side*69,-127+i*9,-15],[3,5,20],1));
    const shell=link(arm,'UpperArm',[0,0,0],parts);
    shell.scale.setScalar(.001);
    return shell;
  }
  const api={makeShoulderMount,makeUpperArm};
  if(typeof module==='object')module.exports=api;
  else Object.assign(root,api);
})(globalThis);
