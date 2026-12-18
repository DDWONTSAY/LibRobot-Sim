/* Millimetres, +Z forward. Both shells share the same neck pivot in every view. */
(function(root){
  'use strict';
  const {box,pin,taper,link}=typeof module==='object'?require('./link-geometry'):root.LinkGeometry;
  function makeHead(j){
    const band=(paint,top,bottom,a,b,z=-5,depth=.89)=>({...taper(paint,-top,-bottom,a,b,z),depth});
    const shell=[
      band('shell',117,111,39,65),
      band('shell',111,95,65,88),
      band('shell',95,72,88,104),
      band('shell',72,50,104,111),
      band('steel',50,46,110,112),
      band('joint',46,38,110,112),
      band('pad',38,10,112,116,0,.93),
      band('pad',10,-24,116,110,0,.93),
      band('joint',-24,-35,110,103),
      band('steel',-35,-39,102,99),
      band('shell',-39,-65,99,81),
      band('shell',-65,-81,81,62),
      band('joint',-81,-90,60,53),
      // Binocular optical cassette with recessed lenses.
      box('joint',[0,9,91],[169,62,39],18),
      box('pad',[0,9,109],[156,51,12],5.8),
      box('steel',[0,10,115],[16,5,3],1.4),
      box('light',[0,10,116.7],[10,2,1],.4),
      box('joint',[0,-49,72],[53,12,13],5),
      box('pad',[0,-49,79],[39,6,3],1.4),
      box('trim',[0,-49,80.6],[16,2,1],.4),
      // Rear ventilation and a narrow status strip.
      box('joint',[0,6,-98],[102,65,23],10),
      box('pad',[0,6,-109],[85,49,6],2.8),
      box('trim',[0,22,-112],[37,3,2],.9)
    ];
    for(let i=0;i<4;i++)shell.push(box('steel',[0,12-8*i,-112],[61,3,3],1.3));
    for(const s of [-1,1]){
      for(const [paint,z,r,h] of [['joint',115,21,4],['steel',117,18.5,3],
        ['pad',119,17,3],['light',121,13,2],['joint',122,10,2],
        ['pad',123,7,2],['light',124,3.6,1]])
        shell.push(pin(paint,[s*43,10,z],r,h,'z'));
      shell.push(pin('light',[s*69,10,115],2.5,2,'z'));
      for(const [paint,x,r,h] of [['joint',106,45,23],['steel',118,41,5],
        ['pad',121,37,4],['trim',123,29,3],['joint',125,26,3],['pad',127,16,3],
        ['steel',129,9,2]])
        shell.push(pin(paint,[s*x,5,-11],r,h));
      for(const a of [-1,1])for(const b of [-1,1])
        shell.push(pin('steel',[s*123,5+23*a,-11+23*b],2,2));
    }
    const column=[
      {axis:'ball',paint:'joint',at:[0,0,0],r:50},
      pin('pad',[0,25,0],43,78,'y'),
      ...[21,33,45].map(y=>pin('steel',[0,y,0],46,6,'y')),
      pin('trim',[0,51,0],45,3,'y')
    ];
    return [link(j[0],'Head',[0,0,0],shell),link(j[1],'Neck',[0,0,0],column)].map(m=>{
      m.scale.setScalar(.001);
      return m;
    });
  }
  if(typeof module==='object')module.exports={makeHead};
  else root.makeHead=makeHead;
})(globalThis);
