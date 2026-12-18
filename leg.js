/* Rigid thigh, shank and boot. Local -Y is distal, +Z is the toe direction.
   Dimensions in mm. Only the soles share coordinates with the support solver. */
(function(root){
  'use strict';
  const {box,pin,taper,link}=typeof module==='object'?require('./link-geometry'):root.LinkGeometry;
  const {sole}=typeof module==='object'?require('./kinematics'):root.Kinematics;
  function boot(side){
    const parts=[
      {axis:'ball',paint:'joint',at:[0,0,0],r:48},
      pin('steel',[0,-27,0],52,12,'y'),
      pin('trim',[0,-34,0],53,5,'y'),
      box('joint',[0,-51,4],[114,40,151],16),
      box('shell',[0,-51,62],[128,43,178],18),
      box('shell',[0,-57,-51],[123,36,75],14),
      box('joint',[0,-57,127],[126,30,63],13),
      box('shell',[0,-59,145],[130,32,53],13),
      box('steel',[0,-60,170],[88,11,5],2),
      box('pad',[0,-60,-88],[95,13,6],2.8),
      box('trim',[0,-60,-91],[45,4,2],.9),
      box('steel',[0,-72,40],[134,12,261],5),
      box('pad',[0,-81,40],[138,14,270],6),
      box('joint',[0,-31,77],[85,10,58],4)
    ];
    for(let i=-1;i<=1;i++)parts.push(box('steel',[0,-26,77+i*15],[63,4,6],1.8));
    for(const z of [-53,57,132])parts.push(box('pad',[side*63,-59,z],[6,10,26],2.8));
    // Keep the load-bearing corners square. Rounding the contact pads would
    // lift a corner above its analytical contact during ankle roll.
    for(const [x,y,z] of sole){
      parts.push(box('pad',[x*1000-Math.sign(x)*14,y*1000+4,z*1000-Math.sign(z)*20],[28,8,40],0));
    }
    for(const z of [-21,14,49,84])parts.push(box('pad',[0,-89,z],[116,6,21],2.8));
    return parts;
  }
  function makeLeg(j,side){
    const id=side<0?11:14;
    const hip=[
      {paint:'joint',axis:'ball',at:[0,0,0],r:73},
      pin('pad',[side*65,0,0],53,19),
      pin('steel',[side*76,0,0],43,6),
      pin('joint',[side*80,0,0],34,5),
      pin('trim',[side*83,0,0],24,4),
      pin('pad',[side*86,0,0],18,4),
      pin('steel',[side*89,0,0],8,3),
      pin('joint',[0,-89,0],55,90,'y'),
      pin('steel',[0,-121,0],58,7,'y'),
      pin('pad',[0,-105,0],58,10,'y'),
      pin('pad',[0,-89,0],58,10,'y')
    ];
    // Shift the two posterior edges forward to clear the inside of the bend.
    const thigh=[
      taper('steel',132,140,60,69),
      taper('shell',140,163,69,82),
      taper('shell',163,223,82,76),
      taper('joint',223,230,74,72),
      taper('shell',230,274,74,61,5),
      taper('shell',274,306,61,51,13),
      pin('steel',[0,-309,13],50,6,'y'),
      pin('trim',[0,-315,13],48,6,'y'),
      pin('joint',[0,-324,13],43,12,'y'),
      box('joint',[0,-341,19],[74,44,62],14),
      box('joint',[side*74,-189,0],[17,68,38],7),
      box('steel',[side*83,-189,0],[4,59,30],1.9),
      box('joint',[0,-188,77],[40,53,13],6),
      box('light',[0,-184,84],[7,28,2],.9),
      box('trim',[0,-205,84],[7,5,2],.9)
    ];
    for(const s of [-1,1])thigh.push(pin('joint',[side*86,-189+s*24,0],3,3));
    for(let i=-1;i<=1;i++)thigh.push(box('pad',[side*86,-189+i*10,0],[3,6,21],1.4));
    // Keep the cap within 74 mm of the joint centre. At a floor reach
    // the elbow and knee axes can align only 127 mm apart laterally.
    const knee=[
      pin('joint',[0,-392,0],65,102),
      pin('steel',[0,-392,0],58,110),
      pin('pad',[0,-392,0],50,113),
      pin('shell',[side*58,-392,0],46,5),
      pin('joint',[side*62,-392,0],36,6),
      pin('trim',[side*66,-392,0],27,4),
      pin('pad',[side*69,-392,0],21,4),
      pin('steel',[side*72,-392,0],11,4),
      box('shell',[0,-392,58],[99,77,39],18),
      box('joint',[0,-392,77],[67,18,5],2.4),
      box('light',[0,-392,80],[40,5,2],.9)
    ];
    for(const y of [-1,1])for(const z of [-1,1])knee.push(pin('pad',[side*61,-392+y*29,z*29],2.7,3));
    const shank=[
      box('joint',[0,-60,18],[74,43,65],15),
      pin('steel',[0,-75,15],49,8,'y'),
      taper('shell',79,132,52,77,15),
      taper('shell',132,195,77,70,15),
      taper('joint',195,202,69,67,15),
      taper('shell',202,294,67,50,8),
      taper('steel',294,302,50,48,8),
      pin('trim',[0,-305,8],48,6,'y'),
      pin('joint',[0,-324,4],41,32,'y'),
      pin('steel',[0,-340,2],40,8,'y'),
      pin('pad',[0,-349,0],34,10,'y'),
      box('joint',[0,-152,87],[33,70,14],6),
      box('steel',[0,-152,94],[15,55,3],1.4),
      box('pad',[side*70,-157,13],[16,61,32],7),
      box('steel',[side*78,-157,13],[4,52,23],1.8)
    ];
    for(let i=-1;i<=1;i++)shank.push(box('joint',[side*80,-157+i*12,13],[3,6,16],1.4));
    const parts=[hip.concat(thigh,knee),shank,boot(side)];
    const meshes=parts.map((list,i)=>{
      const obj=link(j[id+i],['Thigh','Shin','Foot'][i],[0,0,0],list);
      obj.scale.setScalar(.001);
      return obj;
    });
    return {meshes,thigh,shank};
  }
  if(typeof module==='object')module.exports={makeLeg};
  else root.makeLeg=makeLeg;
})(globalThis);
