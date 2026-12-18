/* World coordinates in metres, +X robot left, +Y up, +Z forward. */
(function(root){
  'use strict';
  const T=typeof module==='object'?require('./vendor/three.min'):root.THREE;
  const rad=Math.PI/180;
  const vec=(...v)=>new T.Vector3(...v);
  const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  function hull(points){
    const sorted=[...points].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    function chain(s){
      const out=[];
      for(const p of s){
        while(out.length>1&&cross(out.at(-2),out.at(-1),p)<=1e-12)out.pop();
        out.push(p);
      }
      return out.slice(0,-1);
    }
    return sorted.length<3?sorted:chain(sorted).concat(chain(sorted.reverse()));
  }
  // Signed shortest distance to the boundary, negative outside.
  function margin(poly,p){
    if(poly.length<3)return null;
    let inside=true,distance=Infinity;
    poly.forEach((a,i)=>{
      const b=poly[(i+1)%poly.length],dx=b[0]-a[0],dz=b[1]-a[1];
      const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/(dx*dx+dz*dz)));
      if(cross(a,b,p)<0)inside=false;
      distance=Math.min(distance,Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz));
    });
    return inside?distance:-distance;
  }
  const contactHeight=.002;
  const sole=[[-.069,-.092,-.095],[.069,-.092,-.095],[.069,-.092,.175],[-.069,-.092,.175]];
  class Rig{
    constructor(){
      const j=this.joints=[],weights=this.weights=[];
      function add(i,parent,x,y,z,kg,cy,cz=0){
        const g=j[i]=new T.Group();g.position.set(x,y,z);
        if(parent!==null)j[parent].add(g);
        weights.push({i,kg,offset:vec(0,cy,cz)});
      }
      // Illustrative segment masses, independent of cosmetic mesh geometry.
      add(4,null,0,0,0,10,.01);
      add(3,4,0,.128,0,6,.085);
      add(2,3,0,.275,0,15,-.04);
      add(1,2,0,.118,0,1,.024);
      add(0,1,0,.137,0,4.5,0,.018);
      for(const s of [-1,1]){
        const a=s<0?5:8,k=a+6;
        add(a,2,s*.233,0,0,2.3,-.145);
        add(a+1,a,0,-.302,0,1.6,-.135);
        add(a+2,a+1,0,-.278,0,.7,-.078);
        add(k,4,s*.106,0,0,6.8,-.179);
        add(k+1,k,0,-.392,0,4.2,-.19);
        add(k+2,k+1,0,-.387,0,1.5,-.051,.043);
      }
      this.root=j[4];this.mass=weights.reduce((sum,w)=>sum+w.kg,0);
    }
    solve(a,origin=0,payload=null){
      const j=this.joints;
      function rotate(id,x=0,y=0,z=0,order='YXZ'){j[id].rotation.set(x*rad,y*rad,z*rad,order)}
      this.root.position.set(0,0,0);
      rotate(4,0,origin.yaw||0,a[4]);rotate(3,a[20],a[19],a[3]);rotate(2,0,0,a[2]);
      rotate(1,a[18],a[17],a[1]);
      for(const i of [0,1]){
        const s=i===0?-1:1,arm=5+i*3,hip=arm+6;
        rotate(arm,-a[21+i],s*a[23+i],s*a[arm],'ZXY');
        rotate(arm+1,-a[arm+1]);rotate(arm+2,-a[arm+2],s*a[27+i],0);
        rotate(hip,6-a[hip],0,s*a[25+i],'ZXY');
        rotate(hip+1,a[hip+1]);rotate(hip+2,a[hip+2],0,s*a[29+i]);
        if(origin.twist?.[i])j[hip+2].rotateY(origin.twist[i]*rad);
      }
      this.root.updateMatrixWorld(true);
      // A planted ankle fixes the horizontal frame, including during a manual takeover.
      const feet=[13,16].map(i=>sole.map(q=>vec(...q).applyMatrix4(j[i].matrixWorld)));
      const ankles=[13,16].map(i=>vec().setFromMatrixPosition(j[i].matrixWorld));
      const ground=-Math.min(...feet.flat().map(v=>v.y));
      if(origin.foot==null){
        const z=typeof origin==='number'?origin:origin.z;
        this.root.position.set((origin.x||0)-(ankles[0].x+ankles[1].x)/2,ground,z-(ankles[0].z+ankles[1].z)/2);
      }else{
        const foot=ankles[origin.foot];
        this.root.position.set((origin.x??(origin.foot?1:-1)*.106)-foot.x,ground,origin.z-foot.z);
      }
      this.root.updateMatrixWorld(true);
      const com=vec();
      for(const w of this.weights)com.addScaledVector(w.offset.clone().applyMatrix4(j[w.i].matrixWorld),w.kg/this.mass);
      const grips=[7,10].map(i=>vec(0,-.125,0).applyMatrix4(j[i].matrixWorld).toArray());
      const massKg=this.mass+(payload?.massKg||0);
      if(payload){
        const part=payload.hand===2?vec(...grips[0]).lerp(vec(...grips[1]),.5):vec(...grips[payload.hand]);
        part.y-=payload.belowGrip;
        com.multiplyScalar(this.mass/massKg).addScaledVector(part,payload.massKg/massKg);
      }
      const corners=feet.map(side=>side.map(q=>q.add(this.root.position).toArray()));
      const contacts=corners.map(side=>side.filter(v=>v[1]<=contactHeight));
      const polygon=hull(contacts.flat().map(([x,,z])=>[x,z]));
      const clearance=margin(polygon,[com.x,com.z]);
      return {com:com.toArray(),massKg,polygon,margin:clearance,
        support:contacts.map(side=>side.length),corners,
        grips,
        points:j.map(g=>vec().setFromMatrixPosition(g.matrixWorld).toArray())};
    }
  }
  // Separate rig for non-mutating previews. Samples match the controller's linear interpolation.
  const previewRig=new Rig();
  function sample(start,goal,payload=null){
    let invalid=false,minimum=null,last;
    const steps=start.some((a,i)=>a!==goal[i])?12:1;
    for(let i=1;i<=steps;i++){
      const pose=goal.map((value,k)=>k?start[k]+(value-start[k])*i/steps:0);
      last=previewRig.solve(pose,0,payload);
      if(last.margin===null)invalid=true;
      else minimum=minimum===null?last.margin:Math.min(last.margin,minimum);
    }
    return {invalid,minimum,final:last.margin,contacts:last.support};
  }
  const api={Rig,hull,margin,sample,contactHeight,sole:sole.map(point=>point.slice())};
  if(typeof module==='object')module.exports=api;else root.Kinematics=api;
})(globalThis);
