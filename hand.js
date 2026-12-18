/* Wrist-local dimensions in mm. +Y points up the arm, +X is robot left.
   Each rigid link is batched once, only its hinge moves during a grasp. */
(function(root){
  'use strict';
  const {box,pin,link,palette}=typeof module==='object'?require('./link-geometry'):root.LinkGeometry;
  const T=typeof module==='object'?require('./vendor/three.min'):root.THREE;
  const rad=Math.PI/180;
  function digitParts(width,length,i,thumb=false){
    const face=thumb?-1:1;
    const parts=[
      pin('joint',[0,0,0],8,width),
      pin('steel',[0,0,0],5,width+1),
      box('pad',[0,-length/2,0],[width-2,length,14],5),
      box('shell',[0,-length/2,face*5],[width,length-5,8],3.5)
    ];
    if(i===0)parts.push(box('trim',[0,-length*.36,face*9],[width-4,3,1.6],.7));
    return parts;
  }
  function makeHand(wrist,side){
    const palm=link(wrist,'Palm',[0,0,0],[
      pin('joint',[0,-4,0],38,30,'y'),
      pin('steel',[0,-15,0],40,9,'y'),
      pin('trim',[0,-21,0],38,4,'y'),
      box('joint',[0,-53,6],[84,70,54],13),
      box('shell',[0,-51,23],[90,57,34],11),
      box('shell',[0,-50,-15],[76,52,20],8),
      box('pad',[0,-69,-24],[60,26,6],2.8),
      box('joint',[0,-48,40],[44,13,3],1.4),
      box('light',[0,-48,42],[29,4,2],.9),
      pin('joint',[0,-84,36],10,81),
      ...[-1,1].flatMap(s=>[
        pin('steel',[s*42,-84,36],8,5),
        pin('trim',[s*45,-84,36],4,2),
        pin('joint',[s*31,-64,39],3,3,'z')
      ])
    ]);
    palm.scale.setScalar(.001);
    const digits=[];
    // Pitches are absolute in each finger's plane. Convert to relative
    // knuckle angles below so a rotating link carries every child with it.
    function digit(name,at,lengths,open,closed,thumb=false){
      const joints=[];
      let parent=palm;
      lengths.forEach((length,i)=>{
        const parts=digitParts(thumb?20:17,length,i,thumb);
        parent=link(parent,name+'-'+(i+1),i?[0,-lengths[i-1],0]:at,parts);
        joints.push(parent);
      });
      digits.push({joints,lengths,open,closed,thumb});
    }
    ['Index','Middle','Ring','Little'].forEach((name,i)=>{
      const outside=i===0||i===3;
      digit(name,[side*(i*20-30),-84,36],
        outside?[41,23,17]:[46,26,20],
        [-7,-2,4],outside?[7,26,67]:[-4,29,69]);
    });
    digit('Thumb',[-side*46,-60,-3],[44,34,22],[32,25,10],[44,1,-39],true);
    function setClosure(value){
      const t=Math.max(0,Math.min(1,value||0));
      for(const {joints,open,closed,thumb} of digits){
        let previous=0;
        for(let i=0;i<joints.length;i++){
          const pitch=open[i]+(closed[i]-open[i])*t;
          const opposition=thumb&&i===0?side*(-12+25*t):0;
          joints[i].rotation.set((pitch-previous)*rad,0,opposition*rad,'ZXY');
          previous=pitch;
        }
      }
    }
    setClosure(0);
    return {palm,digits,setClosure};
  }
  // Industrial tooling uses radial knuckles and a 69 mm wrist-to-part
  // offset. Keep its angular layout and per-digit pose controls.
  function makeToolHand(wrist,side){
    const palm=link(wrist,'ToolPalm',[0,0,0],[
      pin('joint',[0,-7,0],39,18,'y'),pin('steel',[0,-12,0],45,9,'y'),
      pin('trim',[0,-17,0],46,3,'y'),pin('shell',[0,-22,0],51,8,'y'),
      pin('pad',[0,-28,0],42,5,'y'),pin('steel',[0,-31,0],28,3,'y')
    ]);
    palm.scale.setScalar(.001);
    // Stagger the five mounting radii to compensate for the different
    // fingertip arcs around the nominal 90 mm cylindrical workpiece.
    const radii=[51.5,47.3,47.4,49,49.6];
    const fingers=[[27,22,16],[29,22,16],[31,23,16],[28,22,15],[25,19,14]].map((lengths,i)=>{
      const yaw=[-149,-45,-15,15,45][i]*side*rad;
      const anchor=new T.Group();
      anchor.rotation.y=yaw;
      anchor.position.set(radii[i]*Math.sin(yaw),-23,radii[i]*Math.cos(yaw));
      palm.add(anchor);
      let parent=anchor;
      return lengths.map((length,k)=>{
        const parts=digitParts((i?17:20)-k,length,k);
        parent=link(parent,'ToolDigit'+i+'-'+(k+1),[0,k?-lengths[k-1]:0,0],parts);
        return parent;
      });
    });
    return {palm,fingers};
  }
  if(typeof module==='object')module.exports={makeHand,makeToolHand,palette};
  else Object.assign(root,{makeHand,makeToolHand});
})(globalThis);
