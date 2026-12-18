/* Two short transfer conveyors attach to the active robot station. */
window.LineStage=(T,scene)=>{
  const dark=0x344351,steel=0x91a1ac,blue=0x408ac5,green=0x26997e,orange=0xfb8141;
  const paints=new Map();
  const violet=new T.MeshStandardMaterial({color:0x9572c5,roughness:.5});
  const obstacle=new T.Mesh(new T.SphereGeometry(.032,24,16),
    new T.MeshStandardMaterial({color:0xe14d28,emissive:0x681c06,transparent:true,opacity:.85}));
  const trace=new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color:0x0b9e92,depthTest:false}));
  trace.renderOrder=4;
  scene.add(obstacle,trace);
  let previous;
  function part(parent,x,y,z,w,h,d,c,roller=false){
    if(!paints.has(c))paints.set(c,new T.MeshStandardMaterial({color:c,metalness:.28,roughness:.42}));
    const g=roller?new T.CylinderGeometry(w,w,d,16).rotateX(Math.PI/2):new T.BoxGeometry(w,h,d);
    const o=new T.Mesh(g,paints.get(c));
    parent.add(o);o.position.set(x,y,z);return o;
  }
  function pallet(parent,c){
    const p=new T.Group();parent.add(p);
    part(p,0,.016,0,.17,.032,.245,dark);
    part(p,0,.064,0,.149,.069,.219,c);
    part(p,0,.102,0,.15,.009,.22,0xe6ebef);
    const tag=part(p,0,.108,0,.048,.005,.112,c);
    p.identify=job=>{tag.material=p.children[1].material=job?.key==='B'?violet:paints.get(c)};
    return p;
  }
  const belts=[-1,1].map(side=>{
    const g=new T.Group();scene.add(g);
    const c=side<0?blue:green;
    part(g,0,-.058,0,1.38,.076,.358,dark);
    for(let i=-11;i<=11;i++)part(g,i*.058,-.023,0,.024,0,.343,steel,true);
    const legs=[];
    for(const s of [-1,1]){
      part(g,0,-.032,s*.18,1.39,.088,.024,steel);
      part(g,0,-.018,s*.194,1.39,.018,.006,c);
      for(const x of [-.53,.53]){
        legs.push(part(g,x,0,.14*s,.047,1,.047,dark));
        legs.push(part(g,x,0,.166*s,.014,1,.007,steel));
      }
    }
    for(const x of [-.53,.53])part(g,x,-.68,0,.042,.04,.31,dark);
    // The upstream loading arch and downstream inspection gate.
    const x=side*.47;
    for(const s of [-1,1]){
      part(g,x,.127,s*.188,.086,.3,.04,dark);
      part(g,x,.16,s*.212,.038,.15,.009,c);
    }
    part(g,x,.293,0,.14,.081,.425,dark);
    part(g,x,.291,.216,.104,.026,.01,c);
    part(g,x,.245,0,.096,.016,.30,0xd2f4ff);
    const light=part(g,x,.36,0,.03,.056,.03,orange);
    const queue=Array.from({length:4},()=>pallet(g,c)),current=pallet(g,c);
    return {g,side,legs,queue,current,light};
  });
  return (view,cfg)=>{
    const {state:s,time}=view.line;
    const path=s.response?.path;
    obstacle.visible=!!path;trace.visible=!!path?.points;
    if(path&&previous!==path){
      obstacle.position.set(...path.center);
      if(path.points)trace.geometry.setFromPoints(path.points.map(p=>new T.Vector3(...p)));
      previous=path;
    }
    for(const {g,side,legs,queue,current,light} of belts){
      const h=cfg.height/1000,input=side<0;
      g.position.set(side*(cfg.width/2000+.707),h,.148+cfg.depth/2000);
      for(const o of legs){o.scale.y=h-.08;o.position.y=-(h+.08)/2}
      const count=input?s.incoming:s.outgoing;
      const waiting=input?s.queuedIn:s.queuedOut;
      queue.forEach((o,i)=>{
        o.visible=i<count;
        o.identify(waiting?.[i]);
        o.position.x=(input?1:-1)*(.568-i*.211);
      });
      const job=input?s.feeder:s.downstream;
      current.visible=!!job;
      light.visible=input?s.upstreamBlocked:!!job;
      if(!input)light.material=paints.get(s.jam?orange:green);
      if(job){
        current.identify(job);
        const a=input?job.feedStart:job.downStart,b=input?job.ready:job.end;
        const t=Math.min(1,Math.max(0,input?(time-a)/(b-a):s.downProgress));
        current.position.x=input?-.59+.28*t:.30+.29*t;
      }
    }
  };
};
