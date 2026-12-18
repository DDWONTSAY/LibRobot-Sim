/* Chest, lumbar and pelvic frames. Local part dimensions are millimetres. */
(function(root){
  'use strict';
  const {box,pin,taper,link}=typeof module==='object'?require('./link-geometry'):root.LinkGeometry;
  const T=typeof module==='object'?require('./vendor/three.min'):root.THREE;
  const band=(paint,top,bottom,r1,r2,depth)=>({...taper(paint,-top,-bottom,r1,r2),depth});
  function makeTorso(j){
    const chest=[
      pin('pad',[0,78,0],73,24,'y'),
      pin('steel',[0,91,0],68,5,'y'),
      band('shell',83,70,82,114,.78),
      band('shell',70,36,114,139,.78),
      band('shell',36,-32,139,142,.78),
      band('joint',-32,-41,139,138,.78),
      band('shell',-41,-105,139,119,.78),
      band('steel',-105,-112,117,114,.78),
      band('joint',-112,-138,114,100,.78),
      band('shell',-138,-155,102,92,.78),
      // Forward optical bar, recessed grille and service spine on the back.
      box('joint',[0,12,100],[168,51,32],15),
      box('pad',[0,12,115],[129,30,9],4),
      box('light',[0,12,120],[68,5,2],.9),
      box('joint',[0,-67,99],[98,42,24],8),
      box('joint',[0,-24,-98],[78,164,33],15),
      box('steel',[0,-20,-113],[57,138,8],3.8),
      box('pad',[0,-14,-117],[44,105,6],2.8),
      box('trim',[0,-78,-117],[32,6,2],.9)
    ];
    for(const s of [-1,1]){
      chest.push(
        pin('steel',[s*51,12,120],9,4,'z'),
        pin('joint',[s*51,12,123],7,3,'z'),
        pin('light',[s*51,12,125],3,2,'z'),
        box('trim',[s*85,42,84],[32,7,25],3),
        box('steel',[s*83,-61,82],[12,34,20],4),
        box('joint',[s*76,-14,-83],[33,83,28],11)
      );
      for(let i=0;i<4;i++)chest.push(box('pad',[s*76,8-i*14,-97],[22,7,4],1.8));
      for(const y of [-80,-54])chest.push(pin('steel',[s*40,y,111],2.6,2,'z'));
    }
    for(let i=-1;i<=1;i++)chest.push(box('steel',[0,-67+i*10,111],[59,4,3],1.4));
    for(let i=-3;i<=3;i++)chest.push(box('joint',[0,-14+i*13,-120],[32,7,3],1.4));
    const waist=[
      {paint:'joint',axis:'ball',at:[0,0,0],r:85},
      pin('pad',[0,76,0],73,146,'y'),
      band('steel',145,122,74,90,.80),
      pin('joint',[0,113,0],89,18,'y'),
      pin('trim',[0,62,0],94,8,'y')
    ];
    for(const y of [29,47,77,95])waist.push(band('joint',y+8,y-8,92,96,.96),
      band('steel',y+8,y+5,94,95,.96));
    const hip=[
      band('joint',119,96,98,114,.83),
      band('steel',96,88,117,122,.83),
      band('shell',88,66,123,154,.71),
      band('shell',66,20,154,161,.71),
      band('joint',20,11,158,156,.71),
      band('shell',11,-45,154,117,.71),
      band('pad',-45,-68,114,85,.71),
      box('joint',[0,46,106],[122,42,24],10),
      box('steel',[0,46,118],[86,28,8],3.7),
      box('pad',[0,46,122],[68,17,4],1.8),
      box('trim',[0,46,124],[43,6,2],.9),
      box('joint',[0,35,-106],[119,59,24],10)
    ];
    for(const s of [-1,1]){
      // Keep the sides free for the rolling hip joint. Place inspection
      // ports on the front panel, clear of the moving bearing covers.
      hip.push(pin('joint',[s*87,49,87],14,17,'z'),
        pin('steel',[s*87,49,96],11,3,'z'),pin('pad',[s*87,49,98],8,3,'z'),
        pin('trim',[s*87,49,100],5,2,'z'),pin('joint',[s*87,49,101],3,2,'z'),
        pin('steel',[s*48,46,118],3,3,'z'),
        box('trim',[s*37,36,-118],[29,6,3],1.4));
    }
    return [chest,waist,hip].map((parts,i)=>{
      const mesh=link(j[i+2],['Chest','Waist','Pelvis'][i],[0,0,0],parts);
      mesh.scale.setScalar(.001);
      return mesh;
    });
  }

  // A positive sample is an upper-arm mesh vertex inside a chest band.
  // The fixed spindle, decoration, forearm and other links are not part of this test.
  function chestProbe(chest,upper){
    const bands=chest.userData.parts.filter(p=>p.depth);
    const limit=Math.max(...bands.map(p=>Math.max(p.r,p.endRadius)));
    const pos=upper.geometry.attributes.position,m=new T.Matrix4(),v=new T.Vector3();
    const last=new T.Matrix4().multiplyScalar(0);
    let hit=false;
    return ()=>{
      m.copy(chest.matrixWorld).invert().multiply(upper.matrixWorld);
      if(last.equals(m))return hit;
      last.copy(m);
      hit=false;
      for(let i=0;i<pos.count;i++){
        v.fromBufferAttribute(pos,i).applyMatrix4(m);
        if(Math.abs(v.x)>=limit||Math.abs(v.z)>=limit)continue;
        for(const {at,size,r,endRadius,depth} of bands){
          const f=(at[1]-v.y)/size+.5;
          if(f<0||f>1)continue;
          const radius=r+(endRadius-r)*f;
          if(v.x*v.x+(v.z/depth)**2<radius*radius){hit=true;return true}
        }
      }
      return false;
    };
  }
  const api={makeTorso,chestProbe};
  if(typeof module==='object')module.exports=api;
  else root.Torso=api;
})(globalThis);
