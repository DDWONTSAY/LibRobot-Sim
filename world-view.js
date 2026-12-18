/* The render layer is lazy and shares the same layout as the path planner. */
window.Workshop=function(T,plan){
  const g=new T.Group(),materials=new Map(),cube=new T.BoxGeometry();
  let parent=g;
  function material(hex){
    if(typeof hex!=='number')return hex;
    if(!materials.has(hex))materials.set(hex,new T.MeshStandardMaterial({color:hex,roughness:.7}));
    return materials.get(hex);
  }
  function mesh(shape,color,x,y,z){
    const m=new T.Mesh(shape,material(color));m.position.set(x,y,z);parent.add(m);return m;
  }
  function box(x,y,z,w,h,d,color){
    const m=mesh(cube,color,x,y,z);m.scale.set(w,h,d);return m;
  }
  function painted(w,h,draw){
    const c=document.createElement('canvas');c.width=w;c.height=h;
    draw(c.getContext('2d'));
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
    return new T.MeshBasicMaterial({map:tex,transparent:true});
  }
  const yellow=0xf5a634,steel=0x496179,navy=0x203449,ivory=0xb3c3cf,teal=0x1d9289;
  const lamp=new T.MeshBasicMaterial({color:0x9efaff});
  const surface=painted(1536,1280,c=>{
    c.scale(256,256);c.translate(3,2.5);
    c.fillStyle='#33465a';c.fillRect(-3,-2.5,6,5);
    for(let i=-6;i<6;i++)for(let j=-5;j<5;j++){
      c.fillStyle=(i+j)%2?'#41566b':'#42586d';c.fillRect(i*.5,j*.5,.494,.494);
      c.fillStyle='#70839a';c.fillRect(i*.5-.012,j*.5-.012,.022,.022);
    }
    c.lineWidth=.02;c.strokeStyle='#9eb2c3';c.strokeRect(-2.86,-2.36,5.72,4.72);
    c.setLineDash([.11,.09]);c.strokeStyle='#fcb653';c.strokeRect(-2.76,-2.26,5.52,4.52);
    c.setLineDash([]);c.textAlign='center';c.textBaseline='middle';
    for(const {x,z,w,d} of plan.obstacles){
      c.fillStyle='#263749';c.fillRect(x-w/2-.045,z-d/2-.045,w+.09,d+.09);
      c.lineWidth=.018;c.strokeStyle='#dea957';c.strokeRect(x-w/2-.06,z-d/2-.06,w+.12,d+.12);
      c.shadowBlur=36;c.shadowColor='#0c1423';c.shadowOffsetY=14;
      c.fillRect(x-w/2,z-d/2,w,d);c.shadowBlur=0;c.shadowOffsetY=0;
    }
    for(const [name,[x,z]] of Object.entries(plan.stops)){
      c.beginPath();c.arc(x,z,plan.radii[name],0,Math.PI*2);
      c.fillStyle='#22525f';c.fill();c.lineWidth=.025;c.strokeStyle='#62ddd9';c.stroke();
      c.font='bold .35px Arial';c.fillStyle='#beffff';c.fillText(name,x,z+.015);
    }
    c.font='bold .135px Arial';c.fillStyle='#b3c6d6';c.fillText('01   /   MOTION LAB',-1.04,2.02);
    c.fillStyle='#77a0b3';c.fillRect(-1.79,2.135,1.5,.012);
    c.strokeStyle='#a7bfd2';c.lineWidth=.014;c.beginPath();c.arc(0,0,.35,0,Math.PI*2);c.stroke();
    c.fillStyle='#92afc1';c.font='bold .09px Arial';c.fillText('START',0,-.42);
  });
  box(0,-.134,0,6.08,.25,5.08,navy);
  box(0,-.045,0,6.09,.038,5.09,steel);
  mesh(new T.PlaneGeometry(6,5),surface,0,0,0).rotation.x=-Math.PI/2;
  for(const x of [-2.75,0,2.75])box(x,-.142,2.546,.33,.026,.008,lamp);
  // Back service wall, recessed light strip and number plate.
  box(0,.8,-2.51,6.08,1.62,.1,navy);
  for(let i=0;i<6;i++)box(i-2.5,.81,-2.45,.976,1.45,.035,steel);
  box(0,1.6,-2.47,6.14,.085,.18,navy);
  box(0,1.55,-2.38,5.84,.025,.032,lamp);
  box(0,.18,-2.37,6,.08,.045,yellow);
  const sign=painted(512,160,c=>{
    c.fillStyle='#18293d';c.fillRect(0,0,512,160);c.fillStyle='#ff914c';c.fillRect(12,14,10,132);
    c.font='bold 65px Arial';c.fillStyle='#e8eff4';c.fillText('LIBROBOT',47,81);
    c.font='27px Arial';c.fillStyle='#87efdf';c.fillText('TEST CELL    /    01',51,128);
  });
  mesh(new T.PlaneGeometry(1.28,.4),sign,-.14,1.1,-2.42);
  function tote(x,y,z,w,h,d,color){
    box(x,y+h*.5,z,w,h,d,color);
    box(x,y+h*.92,z,w+.024,.041,d+.024,color);
    box(x,y+h*.6,z+d/2+.004,w*.28,h*.13,.012,navy);
    box(x-w*.28,y+h*.4,z+d/2+.008,w*.2,h*.29,.012,ivory);
    for(const s of [-1,1])box(x+s*w*.43,y+h*.42,z+d/2,.025,h*.76,.025,color);
  }
  // Assemble furniture around its local origin. All accessories inherit its transform.
  const models=[
    function rack(){
      for(const s of [-1,1])for(const t of [-1,1])box(s*.83,.833,t*.3,.064,1.67,.065,navy);
      for(let i=0;i<3;i++){
        const y=.12+i*.515;
        box(0,y,0,1.74,.064,.68,steel);
        box(0,y,.344,1.74,.052,.018,yellow);
        for(let j=0;j<3;j++)if(i+j!==3)tote((j-1)*.51,y+.04,0,.45,.315,.52,[teal,0xb47846,0x52799b][(i+j)%3]);
      }
    },
    function bench(){
      for(const s of [-1,1])for(const t of [-1,1])box(s*.95,.43,t*.31,.085,.86,.085,steel);
      box(0,.86,0,2.08,.09,.78,ivory);
      box(0,.762,.34,2,.082,.05,teal);
      for(let j=0;j<4;j++){
        box(.58,.18+.18*j,-.02,.59,.166,.6,steel);
        box(.58,.2+.18*j,.29,.25,.023,.03,ivory);
      }
      box(-.31,1.04,-.16,.07,.28,.06,navy);box(-.31,1.26,-.16,.64,.38,.05,navy);
      box(-.31,1.26,-.129,.58,.32,.02,0x134756);
      for(let i=0;i<6;i++)box(-.51+i*.076,1.18+.012*i,-.113,.048,.07+.024*i,.008,lamp);
      box(-.31,.92,.18,.48,.032,.18,navy);tote(.62,.91,-.02,.45,.24,.38,yellow);
    },
    function crates(){
      for(let i=0;i<2;i++)tote(0,.012+i*.33,0,.64,.325,.62,i?yellow:steel);
    },
    function pallet(){
      for(let i=0;i<6;i++)box(0,.11,-.344+i*.137,1.12,.067,.119,0xb97f50);
      for(const i of [-1,0,1])box(i*.45,.047,0,.098,.09,.815,0x98683e);
      for(const i of [-1,1])tote(i*.26,.15,0,.466,i<0 ? .42 : .32,.65,i<0?teal:0x607999);
    },
    function plant(){
      mesh(new T.CylinderGeometry(.2,.14,.32,16),ivory,0,.16,0);
      for(let i=0;i<11;i++){
        const a=i*2.4;
        const leaf=mesh(new T.SphereGeometry(1,9,7),[0x28816c,0x389674,0x196052][i%3],.1*Math.sin(a),.53+.06*Math.cos(a),.1*Math.cos(a));
        leaf.scale.set(.074,.285,.047);leaf.rotation.set(.7,a,0,'YXZ');
      }
    }
  ];
  for(const o of plan.obstacles){
    const [,,,w,d]=SceneModel.kinds[o.kind];
    parent=new T.Group();parent.name=o.name;
    parent.position.set(o.x,0,o.z);parent.scale.set(o.w/w,1,o.d/d);
    g.add(parent);models[o.kind]();
  }
  parent=g;
  const loads=new Map();
  for(const part of Handling.initial(plan)){
    parent=new T.Group();parent.name=part.name;
    loads.set(part.name,parent);g.add(parent);
    const blue=0x0877e6;
    mesh(new T.CylinderGeometry(.061,.061,.109,24),blue,0,-.119,0);
    for(const y of [-.172,-.067])mesh(new T.CylinderGeometry(.064,.064,.016,24),navy,0,y,0);
    mesh(new T.CylinderGeometry(.062,.062,.012,24),lamp,0,-.108,0);
    mesh(new T.CylinderGeometry(.014,.014,.065,16),ivory,0,-.03,0);
    mesh(new T.SphereGeometry(.029,16,10),yellow,0,0,0);
    const load=parent;
    load.userData.bridge=box(0,0,0,.16,.024,.024,yellow);
    parent=load.userData.carrier=new T.Group();load.add(parent);
    box(0,-.166,0,.56,.027,.14,steel);
    for(const s of [-1,1]){
      box(.26*s,-.08,0,.023,.16,.035,ivory);
      box(.233*s,0,0,.094,.029,.032,yellow);
    }
  }
  parent=g;
  const shade=painted(128,128,c=>{
    const grad=c.createRadialGradient(64,64,3,64,64,64);grad.addColorStop(0,'#081224c0');grad.addColorStop(1,'#08122400');
    c.fillStyle=grad;c.fillRect(0,0,128,128);
  });
  const shadow=mesh(new T.PlaneGeometry(1.13,.84),shade,0,.008,0);shadow.rotation.x=-Math.PI/2;
  const marker=mesh(new T.RingGeometry(.26,.28,48),lamp,0,.014,0);marker.rotation.x=-Math.PI/2;
  return {group:g,plan,dispose(){
    const resources=new Set();
    g.traverse(m=>{if(m.isMesh){resources.add(m.geometry);resources.add(m.material);if(m.material.map)resources.add(m.material.map)}});
    for(const resource of resources)resource.dispose();
  },update({x,z,yaw},parts){
    for(const p of parts){
      const load=loads.get(p.name);
      load.position.set(...p.point);load.rotation.y=(p.yaw||0)*Math.PI/180;
      load.userData.carrier.visible=!!p.carrier;
      load.userData.bridge.visible=!!p.bridge;
    }
    shadow.position.set(x,.008,z);
    marker.position.set(x,.014,z);marker.rotation.set(-Math.PI/2,0,yaw*Math.PI/180);
  }};
};
