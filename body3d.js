/* Procedural shell attached directly to the kinematic frames. */
window.BodyView=(canvas,rig)=>{
  const T=THREE,V=(...a)=>new T.Vector3(...a);
  let renderer;
  try{renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true})}catch{return null}
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.6));
  const world=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.02,20),j=rig.joints;
  world.add(rig.root,new T.HemisphereLight(0xfffdfa,0xc3c6ce,2.05));
  for(const [x,y,z,c,k] of [[3,6,4,0xfff4ea,2.35],[-4,3,-2,0xb8ddff,2.9],[3,1,-4,0xffc18d,1.4]]){
    const light=new T.DirectionalLight(c,k);light.position.set(x,y,z);world.add(light);
  }
  const mesh=(parent,geometry,m,x,y,z)=>{
    const obj=new T.Mesh(geometry,m);obj.position.set(x,y,z);parent.add(obj);return obj;
  };
  const chest=j[2],head=makeHead(j);
  for(const mesh of head)mesh.layers.enable(5);
  const torso=Torso.makeTorso(j);
  for(const mesh of torso)mesh.layers.enable(3);
  torso[2].layers.enable(4);
  const probes=[];
  // Extra camera layers isolate an arm without changing the rig or its pose.
  world.children.filter(o=>o.isLight).forEach(o=>o.layers.enableAll());
  const hands=[],assemblies=[];
  for(const s of [-1,1]){
    const a=s<0?5:8;
    const arm=j[a],fore=j[a+1],hand=j[a+2];
    const mount=makeShoulderMount(chest,arm,s);
    mount.layers.enable(3);
    const upper=makeUpperArm(arm,s);
    probes.push(Torso.chestProbe(torso[0],upper));
    makeForearm(fore,s);
    hands.push(makeHand(hand,s));
    assemblies.push({mount,arm});
    for(const root of [mount,arm])root.traverse(o=>o.layers.enable(hands.length));
    for(const mesh of makeLeg(j,s).meshes)mesh.layers.enable(4);
  }
  // A display-only copy shares geometry but never moves the kinematic frames.
  const diagram=new T.Group(),copies=[],bones=new T.Group();
  world.add(diagram,bones);
  const ghost=new T.MeshBasicMaterial({color:0x769ab4,transparent:true,opacity:.17,depthWrite:false});
  const warm=new T.MeshStandardMaterial({vertexColors:true,emissive:0xff6b18,emissiveIntensity:.42});
  const bonePaint=new T.MeshStandardMaterial({color:0x29749c});
  const pinPaint=new T.MeshStandardMaterial({color:0xff904f});
  const ball=new T.SphereGeometry(.032,20,12),rod=new T.CylinderGeometry(.013,.013,1,12);
  const joints=j.map((node,i)=>({
    pin:mesh(bones,ball,pinPaint,0,0,0),
    bar:i===4?null:mesh(bones,rod,bonePaint,0,0,0),parent:j.indexOf(node.parent)
  }));
  function owner(o){
    for(;o;o=o.parent){
      const id=j.indexOf(o);
      if(id>=0)return id;
    }
    return null;
  }
  rig.root.traverse(source=>{
    if(!source.isMesh)return;
    const copy=new T.Mesh(source.geometry,source.material);
    copy.matrixAutoUpdate=false;diagram.add(copy);
    const id=owner(source);
    copy.userData.joint=id;copies.push({source,copy,id,paint:source.material});
  });
  const offsets=j.map((_,i)=>{
    if(i<5)return V(0,[.33,.23,.14,.07,0][i],0);
    const step=(i-5)%3,arm=i<11,sign=(i-5)%6<3?-1:1;
    return V(sign*(arm?.22+step*.08:.09),arm?.14-step*.09:-(step+1)*.08,0);
  });
  const inspect={mode:'solid',hover:null};
  function display(state,mode,focus){
    const type=mode||focus?'solid':inspect.mode,split=type==='split';
    const hover=mode?null:inspect.hover;
    rig.root.visible=type==='solid';diagram.visible=!rig.root.visible;bones.visible=type==='xray';
    for(const {source,copy,id,paint} of copies){
      source.material=id===hover?warm:paint;
      if(!diagram.visible)continue;
      copy.material=id===hover?warm:split?paint:ghost;
      copy.matrix.copy(source.matrixWorld);
      if(split){
        const v=offsets[id],a=copy.matrix.elements;
        a[12]+=v.x;a[13]+=v.y;a[14]+=v.z;
      }
      copy.matrixWorldNeedsUpdate=true;
    }
    if(bones.visible)for(const [i,{pin,bar,parent}] of joints.entries()){
      pin.position.fromArray(state.points[i]);
      if(!bar)continue;
      const end=V(...state.points[parent]),dir=end.clone().sub(pin.position);
      bar.scale.y=dir.length();bar.position.lerpVectors(pin.position,end,.5);
      bar.quaternion.setFromUnitVectors(V(0,1,0),dir.normalize());
    }
    return split;
  }
  const studio=new T.Group();world.add(studio);
  const grid=new T.GridHelper(6,48,0x455c72,0x334353);
  grid.layers.enable(4);
  grid.material.transparent=true;grid.material.opacity=.032;studio.add(grid);
  // Soft contact cues follow the soles and fade as each foot lifts.
  const pad=document.createElement('canvas');pad.width=pad.height=128;
  const ctx=pad.getContext('2d'),fade=ctx.createRadialGradient(64,64,0,64,64,64);
  fade.addColorStop(0,'#111720');fade.addColorStop(.45,'#11172080');fade.addColorStop(1,'#11172000');
  ctx.fillStyle=fade;ctx.fillRect(0,0,128,128);
  const texture=new T.CanvasTexture(pad);
  function shade(w,d,opacity){
    const plane=mesh(studio,new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({
      map:texture,transparent:true,depthWrite:false,opacity,side:T.DoubleSide
    }),0,.001,0);
    plane.layers.enable(4);plane.rotation.x=-Math.PI/2;
    return plane;
  }
  const pool=shade(1.8,1.3,.24),feet=[shade(.29,.53,.6),shade(.29,.53,.6)];
  const cameraState={yaw:.38,pitch:.14};
  let workshop;
  function draw(state,w,h,zoom,mode,plan,focus=0){
    if(!w||!h)return [];
    renderer.setSize(w,h,false);
    const {yaw,pitch}=cameraState,aspect=w/h;
    const {x,z}=state.pose;
    studio.visible=!mode;
    hands.forEach((hand,i)=>hand.setClosure(state.closure?.[i]));
    rig.root.updateMatrixWorld(true);
    const split=display(state,mode,focus);
    pool.visible=!split;feet.forEach(f=>f.visible=!split);
    if(mode&&workshop?.plan!==plan){
      if(workshop){world.remove(workshop.group);workshop.dispose()}
      workshop=Workshop(T,plan);world.add(workshop.group);
    }
    if(workshop){
      workshop.group.visible=!!mode;
      if(mode)workshop.update(state.pose,state.parts);
    }
    grid.position.set(Math.round(x),0,Math.round(z));
    if(!mode){
      pool.position.set(x,.0005,z);
      feet.forEach((foot,i)=>{
        const [a,,b,d]=state.corners[i];
        foot.position.set((a[0]+b[0])/2,.001,(a[2]+b[2])/2);
        foot.rotation.set(-Math.PI/2,Math.atan2(d[0]-a[0],d[2]-a[2]),0,'YXZ');
        foot.material.opacity=.65*Math.max(0,1-Math.max(0,(a[1]+b[1])/2)*10);
      });
    }
    const overview=mode==='overview';
    const point=overview?V(0,.42,0):V(x,.844,z);
    camera.layers.set(focus);
    let size=(overview?Math.max(7.15,8.8/aspect):mode?Math.max(3.45,4.1/aspect):Math.max(2.1,2.05/aspect))/zoom;
    if(split)size*=1.42;
    if(focus===5){
      // Frame the optical module and its column, leaving room for the toolbar.
      const bounds=new T.Box3();
      for(const mesh of head)bounds.expandByObject(mesh);
      bounds.getCenter(point);
      size=Math.max(.53,.47/aspect)/zoom;
    }else if(focus===4){
      // Keep the ground fixed vertically when loading one foot or squatting.
      point.y=.46;
      size=Math.max(1.46,1.03/aspect)/zoom;
    }else if(focus===3){
      const bounds=new T.Box3();
      for(const mesh of torso)bounds.expandByObject(mesh);
      for(const {mount} of assemblies)bounds.expandByObject(mount);
      bounds.getCenter(point);
      size=.81/Math.min(1,aspect)/zoom;
    }else if(focus){
      const {mount,arm}=assemblies[focus-1];
      new T.Box3().setFromObject(arm).expandByObject(mount).getCenter(point);
      size=1.12/Math.min(1,aspect)/zoom;
    }
    camera.position.copy(point).add(V(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(mode?10:5));
    camera.left=-size*aspect/2;camera.right=-camera.left;camera.top=size/2;camera.bottom=-size/2;
    camera.lookAt(point);camera.updateProjectionMatrix();camera.updateMatrixWorld();
    renderer.render(world,camera);
    return state.points.map((p,i)=>{
      const v=V(...p);
      if(split)v.add(offsets[i]);
      return project(v.x,v.y+(i===0?.1:0),v.z,w,h);
    });
  }
  function project(x,y,z,w,h){
    const p=V(x,y,z).project(camera);return [(1+p.x)*w/2,(1-p.y)*h/2];
  }
  function ground(x,y,w,h){
    const ray=new T.Raycaster();
    ray.setFromCamera({x:2*x/w-1,y:1-2*y/h},camera);
    const p=ray.ray.intersectPlane(new T.Plane(V(0,1,0),0),V());
    return p&&[p.x,p.z];
  }
  function pick(x,y,w,h){
    const ray=new T.Raycaster();
    ray.layers.mask=camera.layers.mask;
    ray.setFromCamera({x:2*x/w-1,y:1-2*y/h},camera);
    const hit=ray.intersectObject(diagram.visible?diagram:rig.root,true)[0];
    return diagram.visible?hit?.object.userData.joint??null:owner(hit?.object);
  }
  return {draw,project,ground,pick,cameraState,probes,inspect};
};
