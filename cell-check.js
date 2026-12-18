/* Industrial geometry in mm. Reuse the exact pose and visible scene, including
   stock transitions, without advancing the controller or touching the live view. */
(function(root){
  'use strict';
  const node=typeof module==='object';
  const T=node?require('./vendor/three.min'):root.THREE;
  const Cell=node?require('./workcell3d'):root.Cell3D;
  const Motion=node?require('./motion'):root.Motion;
  const Layout=node?require('./station-model'):root.Layout;
  const threshold=.5;
  const overlap=(a,b)=>Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0)>threshold&&
    Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0)>threshold&&
    Math.min(a.z1,b.z1)-Math.max(a.z0,b.z0)>threshold;
  function bounds(mesh){
    const g=mesh.geometry;
    if(!g.boundingBox)g.computeBoundingBox();
    const box=g.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
    const a=box.min.multiplyScalar(1000),b=box.max.multiplyScalar(1000);
    return {x0:a.x,x1:b.x,y0:a.y,y1:b.y,z0:a.z,z1:b.z};
  }
  function solid(mesh,label){
    const box=bounds(mesh),g=mesh.geometry;
    // The horizontal rollers use conservative boxes. The other cylinders
    // and every part layer are upright, including on rotated fixtures.
    if(g.type==='LatheGeometry'||(g.type==='CylinderGeometry'&&Math.abs(mesh.matrixWorld.elements[5])>.99)){
      box.r=(box.x1-box.x0)/2;
      box.hole=mesh.userData.bore/2||0;
      box.x=(box.x0+box.x1)/2;box.z=(box.z0+box.z1)/2;
    }
    return {...box,label};
  }
  function inside(b,x,y,z){
    const vertical=Math.min(y-b.y0,b.y1-y);
    if(vertical<=0)return 0;
    if(!b.r)return Math.min(vertical,x-b.x0,b.x1-x,z-b.z0,b.z1-z);
    const d=Math.hypot(x-b.x,z-b.z);
    return Math.min(vertical,b.r-d,b.hole?d-b.hole:Infinity);
  }
  function intersect(a,b){
    if(!overlap(a,b))return 0;
    const span=(p,q,r,s)=>Math.min(q,s)-Math.max(p,r);
    let gap=Math.min(span(a.x0,a.x1,b.x0,b.x1),span(a.y0,a.y1,b.y0,b.y1),span(a.z0,a.z1,b.z0,b.z1));
    if(!a.r&&!b.r)return gap;
    if(!a.r)[a,b]=[b,a];
    if(b.r){
      const d=Math.hypot(a.x-b.x,a.z-b.z);
      gap=Math.min(gap,a.r+b.r-d,d+a.r-b.hole,d+b.r-a.hole);
    }else{
      const near=(x,p,q)=>Math.max(0,p-x,x-q),far=(x,p,q)=>Math.max(Math.abs(p-x),Math.abs(q-x));
      const nearest=Math.hypot(near(a.x,b.x0,b.x1),near(a.z,b.z0,b.z1));
      const farthest=Math.hypot(far(a.x,b.x0,b.x1),far(a.z,b.z0,b.z1));
      gap=Math.min(gap,a.r-nearest,farthest-a.hole);
    }
    return Math.max(0,gap);
  }
  function equipment(stage,frame,pose){
    const fixed=[],carried=[];
    function add(mesh,name){if(mesh.visible)fixed.push(solid(mesh,name))}
    // Desk top only. Ignore printed markings, feet and frame rails.
    add(stage.desk.children[1],'工作台面');
    add(stage.trayBase,'托盘底座');
    stage.devices.forEach((g,i)=>{
      for(const mesh of g.children)add(mesh,Layout.types[g.name].name+' '+(i+1));
    });
    function parts(group,name,side,zone){
      if(!group.visible)return;
      for(const mesh of group.children)if(mesh.visible){
        const shape=solid(mesh,name);
        shape.zone=zone;
        if(side==null)fixed.push(shape);
        else carried.push({...shape,side});
      }
    }
    stage.bins.forEach((g,i)=>{
      const z=frame.design.zones[i];
      add(g.base,z.id+' 底板');add(g.lip,z.id+' 挡边');
      parts(g.item,z.id+' · '+(g.item.profile?.code||z.code||'工件'),null,z.id);
    });
    stage.arms.forEach(({fixtures,part},i)=>{
      const hand=i?'右':'左';
      for(const key of ['bin','tray'])if(fixtures[key].visible)
        for(const mesh of fixtures[key].children)add(mesh,hand+(key==='bin'?'料盒':'托盘'));
      const moving=pose.arms[i].holding;
      parts(part,hand+(moving?'手持件':'侧工件')+(part.profile?' · '+part.profile.code:''),moving?i:null);
    });
    return {fixed,carried};
  }
  function checker(){
    const scene=new T.Scene(),stage=Cell.buildStage(T,scene),v=new T.Vector3(),links=[];
    stage.model.sides.forEach(({top,lower,wrist},i)=>{
      const hand=i?'右':'左';
      for(const [group,label] of [[top,'上臂'],[lower,'前臂'],[wrist,'手掌']]){
        group.traverse(mesh=>{
          if(!mesh.isMesh)return;
          const finger=/^ToolDigit(\d)/.exec(mesh.name);
          links.push({mesh,label:hand+(finger?['拇指','食指','中指','无名指','小指'][+finger[1]]:label)});
        });
      }
    });
    function check(frame,t,config,pose=Motion.coordinate(Cell,frame,t,config)){
      stage.update(frame,t,config,pose);
      scene.updateMatrixWorld(true);
      const {fixed,carried}=equipment(stage,frame,pose),hits=new Map();
      function record(a,b,depth,point,kind){
        if(depth<=threshold)return;
        const key=JSON.stringify([a,b]);
        if(!hits.has(key)||hits.get(key).depthMm<depth)
          hits.set(key,{a,b,depthMm:depth,pointMm:point,kind});
      }
      const targets=fixed.concat(carried);
      for(const {mesh,label} of links){
        const box=bounds(mesh),pos=mesh.geometry.attributes.position;
        for(const target of targets){
          if(!overlap(box,target))continue;
          let depth=threshold,point;
          for(let i=0;i<pos.count;i++){
            v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld).multiplyScalar(1000);
            const n=inside(target,v.x,v.y,v.z);
            if(n>depth){depth=n;point=v.toArray()}
          }
          if(point)record(label,target.label,depth,point,'vertex');
        }
      }
      for(const a of carried){
        for(const b of targets){
          if(b.side!=null&&b.side<=a.side)continue;
          // Remaining stock at the source denotes a queue at the same location.
          const hand=a.side?'right':'left';
          if(b.zone&&frame.before[hand].position===b.zone&&
            (frame.step[hand]==='抓取'||frame.before[hand].part===frame.design.zones.find(z=>z.id===b.zone)?.code))continue;
          const depth=intersect(a,b);
          if(depth>threshold){
            const center=axis=>(Math.max(a[axis+'0'],b[axis+'0'])+Math.min(a[axis+'1'],b[axis+'1']))/2;
            record(a.label,b.label,depth,['x','y','z'].map(center),'overlap');
          }
        }
      }
      return [...hits.values()].sort((a,b)=>b.depthMm-a.depthMm);
    }
    return check;
  }
  // Schedule each hand separately. A short left-hand action can finish before
  // the first uniform sample of a long right-hand action.
  function times(step){
    const times=new Set([0,1]);
    for(const hand of ['left','right']){
      const fraction=(step[hand+'Seconds']??step.seconds)/step.seconds;
      for(let j=0;j<=40;j++)times.add(fraction*(j/40));
      times.add(fraction*(.5-1e-6));
      times.add(fraction*(.5+1e-6));
    }
    return [...times].sort((a,b)=>a-b);
  }
  function* scan(plan,config,check=checker()){
    if(!plan.hasHands)throw Error('文字作业没有双手轨迹');
    for(const [i,frame] of plan.steps.entries()){
      const hits=new Map(),samples=times(frame.step);
      for(const t of samples){
        for(const hit of check(frame,t,config)){
          const key=JSON.stringify([hit.a,hit.b]);
          if(!hits.has(key)||hits.get(key).depthMm<hit.depthMm)hits.set(key,{...hit,t});
        }
      }
      yield {step:i+1,title:frame.step.title,samples:samples.length,
        hits:[...hits.values()].sort((a,b)=>b.depthMm-a.depthMm)};
    }
  }
  const api={checker,scan,threshold,intersect,inside,times};
  if(node)module.exports=api;else root.CellCheck=api;
})(globalThis);
