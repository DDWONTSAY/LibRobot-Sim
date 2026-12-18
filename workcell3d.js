/* Desktop station in metres. +X is the robot's left, +Z faces the operator. */
(function(root) {
  const Layout=typeof module!=='undefined'?require('./station-model'):root.Layout;
  const Motion=typeof module!=='undefined'?require('./motion'):root.Motion;
  const Parts=typeof module!=='undefined'?require('./parts'):root.Parts;
  const standard=Layout.standard();
  const smooth=t=>t*t*(3-2*t);
  const clamp=t=>Math.max(0,Math.min(1,t));
  const mix=(a,b,t)=>t===1?b:a+(b-a)*t;
  const shoulderOf=s=>[s*.243,1.398,0];
  const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
  const angle=x=>Math.acos(Math.max(-1,Math.min(1,x)))*180/Math.PI;
  function solveArm(s,point,config=standard,shoulder=shoulderOf(s),swivel=0){
    const upper=config.upper/1000,fore=config.fore/1000;
    const delta=point.map((v,i)=>v-shoulder[i]);
    const d=Math.hypot(...delta);
    if(!Number.isFinite(d)||d>upper+fore+1e-9||d<Math.abs(upper-fore)-1e-9)
      throw new RangeError('腕部目标超出双连杆几何范围');
    const axis=delta.map(v=>v/d);
    const length=(d*d+upper*upper-fore*fore)/(2*d);
    const height=Math.sqrt(Math.max(0,upper*upper-length*length));
    const project=p=>p.map((v,i)=>v-dot(p,axis)*axis[i]);
    let pole=project([s*.85,-1,-.42]);
    if(Math.hypot(...pole)<1e-8)pole=project([0,0,1]);
    const norm=Math.hypot(...pole);
    // Rotate the elbow about the shoulder-wrist axis without moving the tool target.
    const twist=swivel*s*Math.PI/180;
    const tangent=axis.map((_,i)=>axis[(i+1)%3]*pole[(i+2)%3]-axis[(i+2)%3]*pole[(i+1)%3]);
    const elbow=shoulder.map((v,i)=>v+length*axis[i]+height*(pole[i]*Math.cos(twist)+tangent[i]*Math.sin(twist))/norm);
    return {shoulder,elbow,wrist:point,swivel,
      elevation:angle((shoulder[1]-elbow[1])/upper),
      flexion:angle((d*d-upper*upper-fore*fore)/(2*upper*fore)),
      extensionMargin:upper+fore-d};
  }
  function validatePath(plan,config=standard){
    let margin=Infinity;
    for(const [i,frame] of plan.steps.entries()){
      for(const hand of ['left','right'])for(let j=0;j<=40;j++){
        const fraction=(frame.step[hand+'Seconds']??frame.step.seconds)/frame.step.seconds;
        const {s,point}=handPose(frame,hand,j/40*fraction,config);
        try {margin=Math.min(margin,solveArm(s,point,config).extensionMargin)}
        catch(e){throw new Error('第 '+(i+1)+' 步 '+(s>0?'左':'右')+'手 · '+e.message)}
      }
    }
    return margin;
  }
  const gripOffset=p=>p?Math.max(69,99-p.h/2,44+p.h/2):69;
  // The supporting tool grips from the side. Its datum stays at the bottom
  // layer even when a second part changes the height of the held assembly.
  function chestPose(frame,hand,t,locations){
    const s=hand==='left'?1:-1,from=frame.before[hand],to=frame.after[hand],d=frame.design;
    const join=frame.join,base='$base-'+hand,top='$top-'+hand;
    const joined=join&&t*frame.step.seconds>=join.at;
    const code=(join?(joined?to:from):from).part;
    const p=Parts.item(d,code),h=(p?.h||0)/2000;
    const u=smooth(clamp(t*frame.step.seconds/frame.step[hand+'Seconds']));
    const x=s*.045,y=1.215,z=.33;
    const swivel=55*mix(+(from.position===top),+(to.position===top),u);
    const result={s,code,swivel,holding:!!code,closed:+!!code,width:p?.w};
    locations[top]=[s*.135,1.46,z];
    if(join?.hand===hand){
      // Approach above the sleeve, then descend coaxially. Retract only
      // after the top has become a layer of the holder's assembly.
      const fit=Parts.rule(d,join.id),a=Parts.item(d,fit.base),b=Parts.item(d,fit.top);
      const v=t*frame.step.seconds/(2*join.at),phase=clamp(2*Math.min(v,1-v));
      const align=smooth(clamp(phase/.58)),lower=smooth(clamp((phase-.58)/.42));
      const seat=y+(fit.mode==='插接'?0:a.h/1000);
      const center=seat+b.h/2000;
      const wrist=Math.max(center+gripOffset(b)/1000,y+a.h/1000+.099);
      const point=[mix(s*.135,-x,align),mix(1.46,wrist,lower),z];
      return {...result,point,closed:1-smooth(clamp((v-.46)/.1)),
        object:[point[0],point[1]-mix(gripOffset(b)/1000,wrist-center,lower),z]};
    }
    const support=mix(+(from.position===base),+(to.position===base),u);
    const offset=gripOffset(p)/1000;
    locations[base]=[x,y+h+offset,z];
    const a=locations[from.position],b=locations[to.position];
    const point=a.map((v,i)=>mix(v,b[i],u));
    if(from.position!==to.position)point[1]+=.068*Math.sin(Math.PI*u);
    const object=[point[0],point[1]-offset,point[2]];
    // Finish the quarter turn before closing the gap to the 33 mm palm pad.
    const tilt=smooth(clamp(support/.8))*Math.PI/2;
    if(support){
      const edge=(p?.w||90)/2000;
      const radius=mix(offset,edge+.081,Math.sin(tilt))+.025*Math.sin(2*tilt)
        -.048*smooth(clamp((support-.8)/.2));
      point[0]+=s*Math.sin(tilt)*radius;
      point[1]=object[1]+Math.cos(tilt)*radius+support*((Parts.layers(p)[0]?.p.h||0)/2000-h);
    }
    return {...result,point,object,tilt:-s*tilt};
  }
  function handPose(frame,hand,t,config=standard) {
    const s=hand==='left'?1:-1;
    const locations=Layout.locations(config,s);
    const from=frame.before[hand],to=frame.after[hand];
    if(frame.design){
      for(const p of frame.design.zones)locations[p.id]=[p.x/1000,(config.height+215)/1000,p.z/1000];
      if(from.position.startsWith('$')||to.position.startsWith('$'))return chestPose(frame,hand,t,locations);
      t=clamp(t*frame.step.seconds/frame.step[hand+'Seconds']);
    }
    const a=locations[from.position],b=locations[to.position];
    const u=smooth(clamp(t)), action=frame.step[hand];
    const travel=from.position!==to.position;
    const grip=['抓取','放置','暂存','按压'].includes(action);
    const profile=Parts.item(frame.design,from.part||to.part);
    const fit=action==='放置'&&Parts.rule(frame.design,to.position);
    const level=fit&&fit.mode==='叠放'&&fit.top===from.part?Parts.item(frame.design,fit.base).h:0;
    // Leave room below the palm for tall parts, and below the longest
    // digit for thin parts. Raise the wrist above a receiving sleeve on
    // insertion while preserving the workpiece's continuous approach.
    const offset=gripOffset(profile);
    const seat=fit&&fit.mode==='插接'&&fit.top===from.part?Parts.item(frame.design,fit.base).h:0;
    const extra=profile&&seat?Math.max(0,99+seat-profile.h/2-offset):0;
    const descent=smooth(clamp(Math.min(t,1-t)*2.7));
    const dip=profile&&action!=='按压'?(16+level+profile.h/2+offset+extra-215)/1000:-.105;
    const lift=travel ? .068*Math.sin(Math.PI*u) : grip ? dip*descent : 0;
    const point=[mix(a[0],b[0],u),mix(a[1],b[1],u)+lift,mix(a[2],b[2],u)];
    if(frame.design){
      const closed=mix(+!!from.part,+!!to.part,smooth(clamp((t-.4)*5)));
      const rim=action==='放置'||action==='暂存'?descent:0;
      return {s,point,closed,rim,width:profile?.w,object:[point[0],point[1]-(offset+extra*descent)/1000,point[2]],
        holding:!!(t<.5?from.part:to.part)};
    }
    const closed=mix(+(from.part==='hand'),+(to.part==='hand'),smooth(clamp((t-.4)*5)));
    const part=t<.5?from.part:to.part;
    const object=part==='hand'?[point[0],point[1]-.069,point[2]]:[locations[part][0],(config.height+41)/1000,locations[part][2]];
    // Keep fingertips inside the narrow tray rim until the wrist lifts.
    const rim=from.position==='tray'&&action==='放置'?smooth(clamp((-lift-.066)/.035)):0;
    return {s,point,object,closed,rim,holding:part==='hand'};
  }
  function inventory(f,t,pose,z){
    const item={...(pose.stock||f.stock)[z.id]};
    if(!pose.stock)for(const m of f.moves)if(m.id===z.id&&t*f.step.seconds>=m.at)Parts.apply(f.design,item,m);
    // Queued output has left the visible pad. Present one unit for retrieval.
    if(item.queued&&item.qty===item.queued&&!f.moves.some(m=>m.id===z.id&&m.delta<0&&t*f.step.seconds<m.at))item.qty=0;
    return item;
  }
  function contents(d,q){
    return Parts.item(d,q.base||(q.qty?q.code:''));
  }
  // Only fit the visual links to Motion's frames. The station has its own
  // variable arm lengths, fixed wrist targets and radial tooling geometry.
  function stationRobot(scene){
    const lib=typeof module==='object'?{THREE:require('./vendor/three.min'),Torso:require('./torso'),
      ...require('./head'),...require('./upper-arm'),...require('./forearm'),...require('./hand'),...require('./leg')}:root;
    const T=lib.THREE,rad=Math.PI/180,robot=new T.Group();
    scene.add(robot);
    function frame(parent=robot,x=0,y=0,z=0){
      const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g;
    }
    const j=[];
    j[4]=frame();
    const spine=frame(j[4]);
    j[3]=frame(spine,0,.16);
    j[2]=frame(spine,0,.535);
    j[1]=frame(j[2],0,.132);
    j[0]=frame(j[1],0,.137);
    const [chest,waist]=lib.Torso.makeTorso(j);
    chest.scale.set(.001045,.00116,.001);
    waist.scale.y=.0016;
    lib.makeHead(j);
    const sides=[1,-1].map(s=>{
      const id=s>0?14:11;
      for(let i=0;i<3;i++)j[id+i]=frame();
      const {meshes:[thigh,shin,boot]}=lib.makeLeg(j,s);
      // The ankle sits at 120 mm on a platform whose upper face is 12 mm.
      boot.scale.y=.108/92;
      const socket=frame(j[2],s*.243);
      lib.makeShoulderMount(j[2],socket,s);
      const top=frame(),lower=frame(),wrist=frame();
      lib.makeUpperArm(top,s);
      lib.makeForearm(lower,s,true);
      const {fingers}=lib.makeToolHand(wrist,s);
      return {top,lower,wrist,fingers,thigh,shin,boot};
    });
    const x=new T.Vector3(),y=new T.Vector3(),z=new T.Vector3(),basis=new T.Matrix4();
    const a=new T.Vector3(),b=new T.Vector3();
    function fit(g,start,up,length){
      g.position.fromArray(start);
      g.scale.y=up.length()/length;
      y.copy(up).normalize();
      z.crossVectors(x,y).normalize();
      g.quaternion.setFromRotationMatrix(basis.makeBasis(x,y,z));
    }
    function update(pose){
      const {body}=pose;
      j[4].position.y=pose.legs[0].hip[1];
      spine.rotation.set(body.lean*rad,body.yaw*rad,0,'YXZ');
      j[1].rotation.set(body.nod*rad,body.look*rad,0,'YXZ');
      sides.forEach(({top,lower,wrist,fingers,thigh,shin,boot},i)=>{
        const leg=pose.legs[i],arm=pose.arms[i];
        x.set(1,0,0);
        fit(thigh.parent,leg.hip,a.fromArray(leg.hip).sub(b.fromArray(leg.knee)),.392);
        fit(shin.parent,leg.knee,a.fromArray(leg.knee).sub(b.fromArray(leg.ankle)),.387);
        boot.parent.position.fromArray(leg.ankle);
        a.fromArray(arm.shoulder).sub(y.fromArray(arm.elbow));
        b.copy(y).sub(z.fromArray(arm.wrist));
        // Both links share a hinge normal. At full extension use the last
        // axis projected onto the plane perpendicular to the upper arm.
        x.crossVectors(b,a);
        if(x.lengthSq()<1e-12){
          x.set(1,0,0).applyQuaternion(top.quaternion);
          if(Math.abs(x.dot(a))>.99*a.length())x.set(0,0,1);
          x.addScaledVector(a,-x.dot(a)/a.lengthSq());
        }
        x.normalize();
        fit(top,arm.shoulder,a,.302);
        fit(lower,arm.elbow,b,.278);
        wrist.position.fromArray(arm.wrist);
        wrist.rotation.set(0,arm.fingers.turn*rad,arm.tilt||0,'ZXY');
        fingers.forEach((links,k)=>links.forEach((pivot,n)=>{
          pivot.rotation.x=arm.fingers.digits[k].joints[n]*rad;
        }));
      });
    }
    return {robot,update,sides};
  }
  // The offline checker and the WebGL view use the same station geometry.
  function buildStage(T,scene){
    const dark=0x222c38,edge=0x8b9bab,ink=0x10171f,orange=0xff763b,blue=0x3aabef;
    const mats=new Map();
    function material(color){
      if(!mats.has(color)) mats.set(color,new T.MeshStandardMaterial({color,metalness:.25,roughness:.52}));
      return mats.get(color);
    }
    function shape(geo,c,p,parent=scene){
      const o=new T.Mesh(geo,material(c));o.position.set(...p);parent.add(o);return o;
    }
    function group(x,y,z) {
      const g=new T.Group();scene.add(g);g.position.set(x,y,z);return g;
    }
    const box=(p,d,c,parent)=>shape(new T.BoxGeometry(...d),c,p,parent);
    function tube(p,r,h,c,parent,bottom=r){
      return shape(new T.CylinderGeometry(r,bottom,h,32),c,p,parent);
    }
    scene.add(new T.HemisphereLight(0xfffcf8,0xb5bdc8,1.85));
    for(const [p,intensity,c] of [[[3,5,3],2.3,0xfff7ed],[[-3,2,1],1.25,0xc8e2ff],[[0,4,-4],2.1,0xd7ebff]]) {
      const light=new T.DirectionalLight(c,intensity);light.position.set(...p);scene.add(light);
    }
    const grid=new T.GridHelper(12,60,0x617a93,0x465469);
    grid.material.transparent=true;grid.material.opacity=.045;scene.add(grid);
    tube([0,.006,0],.61,.012,dark);
    for(const r of [.52,.59])shape(new T.TorusGeometry(r,.003,6,80),edge,[0,.016,0]).rotation.x=Math.PI/2;
    const model=stationRobot(scene);
    // Modular fixture table with coloured side trays and two centre pockets.
    const desk=group(0,0,0),start=scene.children.length;
    box([0,.86,.398],[1.43,.066,.494],dark);
    box([0,.895,.398],[1.44,.013,.50],edge);
    for(let i=-13;i<=13;i++) box([i*.05,.902,.398],[.003,.001,.493],0x5c6a7c);
    for(const s of [-1,1]) {
      for(const z of [.204,.593]){
        const x=s*.657;
        box([x,.428,z],[.058,.824,.058],edge);
        box([x,.428,z+.03],[.012,.824,.002],dark);
        tube([x,.019,z],.052,.038,dark);
      }
      box([s*.657,.21,.4],[.04,.049,.42],edge);
      box([s*.48,.86,.647],[.22,.012,.004],s>0?blue:orange);
    }
    desk.add(...scene.children.slice(start));
    const trayBase=box([0,.906,.397],[.417,.008,.252],ink);
    const devices=[];
    function makeDevice(type){
      const g=group(0,0,0);
      g.name=type;
      if(type==='belt'){
        box([0,.038,0],[.409,.069,.159],dark,g);
        for(let i=-6;i<=6;i++)tube([i*.03,.073,0],.013,.139,edge,g).rotation.x=Math.PI/2;
        for(const s of [-1,1])box([0,.07,.076*s],[.408,.026,.008],orange,g);
      }else if(type==='rack'){
        for(const y of [.014,.139,.265])box([0,y,0],[.285,.016,.145],edge,g);
        for(const s of [-1,1])for(const a of [-1,1])box([s*.133,.139,a*.065],[.015,.276,.014],dark,g);
        for(const a of [-1,0,1])box([a*.082,.058,0],[.072,.074,.109],blue,g);
      }else{
        box([0,.016,0],[.15,.032,.11],dark,g);
        for(const s of [-1,1]){
          box([.048*s,.048,0],[.028,.036,.085],orange,g);
          tube([.048*s,.071,0],.01,.012,edge,g);
        }
      }
      return g;
    }
    function adjustDesk(cfg){
      const height=cfg.height/1000;
      desk.scale.set(cfg.width/1440,height/.9015,cfg.depth/500);
      desk.position.z=.148*(1-desk.scale.z);
      const tray=cfg.items.find(p=>p.type==='tray');
      trayBase.position.set(tray.x/1000,height+.006,tray.z/1000);
      const added=cfg.items.filter(p=>Layout.extras.includes(p.type));
      function release(g){scene.remove(g);g.traverse(o=>o.geometry?.dispose())}
      while(devices.length>added.length)release(devices.pop());
      added.forEach((p,i)=>{
        if(devices[i]?.name!==p.type){
          if(devices[i])release(devices[i]);
          devices[i]=makeDevice(p.type);
        }
        devices[i].position.set(p.x/1000,height,p.z/1000);
        devices[i].rotation.y=p.angle*Math.PI/180;
      });
    }
    const arms=[];
    for(const hand of ['left','right']){
      const s=hand==='left'?1:-1,c=s>0?blue:orange;
      const fixtures={};
      for(const key of ['bin','tray']){
        const x=0,z=0,dim=key==='bin'?.215:.169;
        const parent=group(0,0,0),first=scene.children.length;
        box([x,.91,z],[dim,.012,dim],dark);
        for(const m of [-1,1]){
          box([x+m*dim/2,.924,z],[.01,.033,dim],edge);
          box([x,.924,z+m*dim/2],[dim,.033,.01],edge);
        }
        box([x,.934,z+dim/2+.006],[.092,.01,.003],c);
        parent.add(...scene.children.slice(first));
        fixtures[key]=parent;
      }
      const part=group(0,0,0);
      tube([0,0,0],.045,.05,c,part);
      tube([0,.025,0],.03,.005,dark,part);
      tube([0,.028,0],.019,.003,edge,part);
      arms.push({hand,part,fixtures});
    }
    // Keep legacy placeholder meshes for jobs without profiles. Rebuild only at transfers.
    function display(g,profile){
      if(g.profile===profile)return;
      g.profile=profile;
      for(const child of [...g.children]){
        if(child.custom){g.remove(child);child.geometry.dispose()}
        else child.visible=!profile;
      }
      for(const {p,level} of Parts.layers(profile)){
        const r=p.w/2000,h=p.h/1000,b=p.bore/2000,c=parseInt(p.color.slice(1),16);
        const at=[0,level/1000+h/2-.025,0];
        let mesh;
        if(p.shape==='长方体')mesh=box(at,[2*r,h,p.d/1000],c,g);
        else if(p.shape==='圆柱')mesh=tube(at,r,h,c,g);
        else{
          const path=[[r,-h/2],[r,h/2],[b,h/2],[b,-h/2],[r,-h/2]];
          mesh=shape(new T.LatheGeometry(path.map(([x,y])=>new T.Vector2(x,y)),64),c,at,g);
        }
        if(p.shape==='圆环')mesh.userData.bore=p.bore;
        mesh.custom=true;
      }
    }
    const bins=[];
    function drawZones(frame,t,config,pose){
      const zones=frame.design?.zones||[];
      trayBase.visible=!frame.design;
      while(bins.length>zones.length){
        const old=bins.pop();scene.remove(old);old.traverse(o=>o.geometry?.dispose());
      }
      for(const [i,z] of zones.entries()){
        if(!bins[i]){
          const g=group(0,0,0);
          g.base=box([0,.007,0],[1,.014,1],ink,g);
          g.lip=box([0,.016,0],[1,.005,.013],edge,g);
          g.item=new T.Group();g.item.position.y=.041;g.add(g.item);
          tube([0,0,0],.045,.05,blue,g.item);
          bins.push(g);
        }
        const g=bins[i];
        g.position.set(z.x/1000,config.height/1000,z.z/1000);
        g.base.scale.set(z.w/1000,1,z.d/1000);g.lip.scale.x=z.w/1000;g.lip.position.z=z.d/2000-.008;
        g.lip.material=material(z.kind==='装配'?0x54d9a1:z.kind==='备用'?edge:orange);
        const item=inventory(frame,t,pose,z);
        g.item.visible=!!(item.qty||item.base);
        display(g.item,contents(frame.design,item));
        g.item.children[0].material=material(item.code==='E1'?orange:blue);
      }
      for(const [i,a] of arms.entries()){
        for(const key of ['bin','tray'])a.fixtures[key].visible=!frame.design;
        a.part.visible=!frame.design||pose.arms[i].holding;
        const code=pose.arms[i].code??(frame.before[a.hand].part||frame.after[a.hand].part);
        const p=Parts.item(frame.design,code);
        display(a.part,p);
        if(p)a.part.position.y+=.025-p.h/2000;
        a.part.children[0].material=material((frame.design?code==='E1':i)?orange:blue);
      }
    }
    function update(frame,t,config,pose) {
      adjustDesk(config);
      model.update(pose);
      for(const [i,arm] of arms.entries()){
        const positions=Layout.locations(config,i?-1:1);
        for(const key of ['bin','tray']){
          const [x,,z]=positions[key];
          arm.fixtures[key].position.set(x,(config.height-900)/1000,z);
        }
        arm.part.position.set(...pose.arms[i].object);
      }
      drawZones(frame,t,config,pose);
    }
    return {model,desk,trayBase,devices,arms,bins,update};
  }
  function station(canvas,extension) {
    const T=root.THREE;
    let renderer;
    try {
      renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
    } catch {
      return fallback(canvas);
    }
    renderer.setPixelRatio(Math.min(2,devicePixelRatio));
    const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,15);
    const V=(...p)=>new T.Vector3(...p);
    const stage=buildStage(T,scene);
    const updateExtension=extension?.(T,scene);
    function draw(frame,t,view,config=standard,pose=Motion.coordinate(api,frame,t,config)) {
      stage.update(frame,t,config,pose);
      updateExtension?.(view,config);
      const {yaw,pitch,wide}=view;
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(!w||!h)return;
      renderer.setSize(w,h,false);
      const aspect=w/h, span=Math.hypot(config.width,config.depth)/1000;
      const target=V(0,view.top?config.height/1000:wide ? .894 : 1.245,view.top ? .148+config.depth/2000 : .215);
      // Frame the complete tabletop even when orbiting a wide, deep desk.
      const farZ=.148+config.depth/1000;
      const extentZ=Math.max(Math.abs(target.z-.148),Math.abs(farZ-target.z));
      const halfX=config.width/2000,cy=Math.abs(Math.cos(yaw)),sy=Math.abs(Math.sin(yaw));
      const height=Math.abs(target.y-config.height/1000)*Math.cos(pitch)+(sy*halfX+cy*extentZ)*Math.sin(pitch);
      let size=Math.max(view.top?config.depth/1000+.68:wide?2.22:1.51,
        (span+.39)/aspect,(2*(cy*halfX+sy*extentZ)+.17)/aspect,
        height*2+.23,view.edit?1.58:0)/view.zoom;
      if(view.line){
        target.set(0,view.line.close?1.23:.96,.28);
        size=Math.max(2.26,(config.width/1000+3.18)/aspect)/view.zoom;
      }
      if(view.bin){
        // Fit the head and the front of the desk, leaving room for bin handles.
        const table=config.height/1000;
        target.set(0,(1.84+table)/2-.16,(farZ-.14)/2);
        size=Math.max((1.84-table)*Math.cos(pitch)+(farZ+.14)*Math.sin(pitch)+.16,
          (config.width/1000+.32)/aspect);
      }
      if(view.hand){
        target.set(...pose.arms[view.hand==='left'?0:1].wrist);
        target.y-=.028;size=Math.max(.32,.36/aspect)/view.zoom;
        // Reserve space beside the hand for the five telemetry rows.
        const offset=w<=530?0:Math.min(85,w*.12)*size/h;
        target.x-=Math.cos(yaw)*offset;
        target.z+=Math.sin(yaw)*offset;
      }
      if(view.focus){
        target.set(...view.focus).multiplyScalar(.001);
        size=Math.max(.49,.59/aspect)/view.zoom;
      }
      camera.top=size/2;camera.bottom=-size/2;
      camera.right=size*aspect/2;camera.left=-camera.right;
      camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(4).add(target);
      camera.lookAt(target);camera.updateProjectionMatrix();
      renderer.render(scene,camera);
    }
    function project(x,y,z){
      const point=V(x/1000,y/1000,z/1000).project(camera);
      return [(point.x+1)*canvas.clientWidth/2,(1-point.y)*canvas.clientHeight/2];
    }
    return {draw,project,is3d:true};
  }
  function fallback(original){
    const canvas=original.cloneNode();original.replaceWith(canvas);
    const ctx=canvas.getContext('2d');
    function drawPart(x,z,p,color,radius){
      ctx.fillStyle=p?.color||color;
      if(p?.shape==='长方体')ctx.fillRect(x-p.w/2000,z-p.d/2000,p.w/1000,p.d/1000);
      else{
        ctx.beginPath();ctx.arc(x,z,p?p.w/2000:radius,0,Math.PI*2);
        if(p?.shape==='圆环'){ctx.moveTo(x+p.bore/2000,z);ctx.arc(x,z,p.bore/2000,0,Math.PI*2)}
        ctx.fill('evenodd');
      }
    }
    function footprint(x,z,profile,color,r){
      if(!profile)drawPart(x,z,null,color,r);
      else for(const {p} of Parts.layers(profile))drawPart(x,z,p,color,r);
    }
    let size=1,centerZ=0;
    function draw(frame,t,view,config=standard,pose=Motion.coordinate(api,frame,t,config)){
      const w=canvas.width=canvas.clientWidth*2,h=canvas.height=canvas.clientHeight*2;
      size=Math.min(w/(config.width/1000+.25),h/(config.depth/1000+.68));
      centerZ=config.depth/2000;
      ctx.setTransform(size,0,0,size,w/2,h*.52-size*centerZ);
      ctx.fillStyle='#394657';ctx.fillRect(-config.width/2000,.148,config.width/1000,config.depth/1000);
      ctx.fillStyle='#d4e0ec';ctx.fillRect(-.19,-.12,.38,.25);
      ctx.fillStyle='#202d39';ctx.fillRect(-.09,-.06,.18,.07);
      for(const z of frame.design?.zones||[]){
        ctx.fillStyle='#162330';ctx.fillRect((z.x-z.w/2)/1000,(z.z-z.d/2)/1000,z.w/1000,z.d/1000);
        const q=inventory(frame,t,pose,z);
        if(q.base||q.qty)footprint(z.x/1000,z.z/1000,contents(frame.design,q),q.code==='E1'?'#ff8249':'#51b8ff',.045);
      }
      for(const item of config.items){
        if(frame.design&&!Layout.extras.includes(item.type))continue;
        const {w,d}=Layout.footprint(item);
        ctx.fillStyle=Layout.extras.includes(item.type)?'#64798e':'#162330';
        ctx.fillRect((item.x-w/2)/1000,(item.z-d/2)/1000,w/1000,d/1000);
      }
      const path=view.line?.state.response?.path;
      if(path){
        ctx.beginPath();ctx.arc(path.center[0],path.center[2],path.radius,0,Math.PI*2);
        ctx.fillStyle='#ed6239';ctx.fill();
        if(path.points){
          ctx.beginPath();
          for(const [x,,z] of path.points)ctx.lineTo(x,z);
          ctx.lineWidth=.008;ctx.strokeStyle='#45e2cd';ctx.stroke();
        }
      }
      for(const hand of ['left','right']){
        const s=hand==='left'?1:-1;
        const {wrist:point,object,elbow,shoulder,fingers}=pose.arms[s>0?0:1];
        ctx.beginPath();ctx.moveTo(shoulder[0],shoulder[2]);ctx.lineTo(elbow[0],elbow[2]);ctx.lineTo(point[0],point[2]);
        ctx.strokeStyle='#c8d5e5';ctx.lineWidth=.06;ctx.stroke();
        ctx.fillStyle=s===1?'#51b8ff':'#ff8249';
        const arm=pose.arms[s>0?0:1];
        if(!frame.design||arm.holding)footprint(object[0],object[2],Parts.item(frame.design,arm.code??(frame.before[hand].part||frame.after[hand].part)),ctx.fillStyle,.052);
        ctx.strokeStyle='#fff';ctx.lineWidth=.008;
        for(const [i,digit] of fingers.digits.entries()){
          const a=([-149,-45,-15,15,45][i]*s+fingers.turn)*Math.PI/180;
          const r=.095-.00045*digit.closure;
          ctx.beginPath();ctx.moveTo(point[0],point[2]);
          ctx.lineTo(point[0]+r*Math.sin(a),point[2]+r*Math.cos(a));ctx.stroke();
        }
      }
    }
    function project(x,y,z){
      return [canvas.clientWidth/2+x*size/2000,canvas.clientHeight*.52+(z/1000-centerZ)*size/2];
    }
    return {draw,project,is3d:false};
  }
  const api={station,stationRobot,buildStage,handPose,solveArm,validatePath};
  if(typeof module!=='undefined')module.exports=api;else root.Cell3D=api;
})(globalThis);
