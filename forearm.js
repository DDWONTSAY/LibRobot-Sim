/* Elbow frame, local -Y towards the wrist, hinge along X. Dimensions in mm. */
(function(root){
  'use strict';
  const {box,pin,taper,link}=typeof module==='object'?require('./link-geometry'):root.LinkGeometry;
  function makeForearm(elbow,side,tool=false){
    // The industrial palm stays vertical while the forearm pitches past
    // horizontal. Taper the cuff before the wrist to clear the carried part.
    const cuff=tool?30:40;
    const parts=[
      // Recess the medial ends. Keep the outer bearing face at 57 mm,
      // leaving the hinge axis and the external fasteners in place.
      pin('joint',[side*3.5,0,0],54,84),
      pin('pad',[side*5.5,0,0],48,94),
      pin('steel',[side*5.5,0,0],41,100),
      pin('joint',[side*5.5,0,0],35,103),
      pin('trim',[side*57,0,0],25,3),
      pin('pad',[side*59,0,0],21,3),
      pin('steel',[side*61,0,0],11,3),
      pin('joint',[side*63,0,0],6,2),
      // Offset the bulky armor toward the outside of the bend.
      box('joint',[0,-53,-19],[62,38,53],11),
      pin('steel',[0,-62,-15],31,8,'y'),
      taper('joint',65,145,31,54,-15),
      taper('shell',66,81,32,38,-15),
      taper('shell',81,145,38,57,-15),
      taper('steel',145,150,55,54,-14),
      taper('shell',150,215,52,43,-8),
      taper('shell',215,223,43,cuff-1,-8),
      pin('joint',[0,-232,0],cuff-2,22,'y'),
      pin('trim',[0,-227,0],cuff,6,'y'),
      pin('steel',[0,-240,0],cuff,8,'y'),
      pin('pad',[0,-249,0],cuff-8,12,'y'),
      {paint:'joint',axis:'ball',at:[0,-278,0],r:tool?30:36},
      box('joint',[side*48,-135,-12],[14,59,30],5),
      box('steel',[side*55,-135,-12],[3,50,23],1.4),
      box('pad',[0,-171,39],[28,40,8],3),
      box('light',[0,-168,43],[6,22,2],.9),
      box('trim',[0,-183,43],[6,4,2],.9)
    ];
    for(const sign of [-1,1]){
      for(const z of [-1,1])parts.push(pin('pad',[side*57,sign*22,z*22],3,3));
      parts.push(pin('pad',[side*57,-135+sign*20,-12],2.5,2));
    }
    for(let i=-1;i<=1;i++)parts.push(box('pad',[side*57,-135+8*i,-12],[2,4,17],.9));
    const shell=link(elbow,'Forearm',[0,0,0],parts);
    shell.scale.setScalar(.001);
    return shell;
  }
  if(typeof module==='object')module.exports={makeForearm};
  else root.makeForearm=makeForearm;
})(globalThis);
