/* Offline level-ground walking. World +Z is forward, foot 0 right and 1 left. */
(function(root){
  'use strict';
  const R=typeof module==='object'?require('./model'):root.Robot;
  const K=typeof module==='object'?require('./kinematics'):root.Kinematics;
  const rig=new K.Rig(),degrees=180/Math.PI,thigh=.392,shin=.387;
  const axes=[11,12,13,14,15,16,21,22,25,26,29,30];
  const samples=64,cache=new Map();
  function rotate(x,z,yaw){
    const c=Math.cos(yaw/degrees),s=Math.sin(yaw/degrees);
    return [c*x+s*z,c*z-s*x];
  }
  function interpolate(phase,u){
    // Pelvis XYZ, ankle Z pair, optional ankle X pair, pelvis yaw and sole yaws.
    if(u===0)return phase.from;
    if(u===1)return phase.to;
    const t=u**4*(35+u*(-84+u*(70-20*u)));
    return phase.from.map((v,i)=>v+t*(phase.to[i]-v));
  }
  function at(phase,u){
    const [x,y,z,right,left,rx=-.106,lx=.106,yaw=0]=interpolate(phase,u);
    const pose=R.neutral.slice();
    const lift=phase.swing==null?0:.032*Math.sin(Math.PI*u)**4;
    for(const i of [0,1]){
      const s=i?1:-1,k=11+3*i;
      const dy=y-.092-(i===phase.swing?lift:0);
      const [localX,dz]=rotate((i?lx:rx)-x,(i?left:right)-z,-yaw);
      const dx=localX-s*.106;
      const vertical=Math.hypot(dx,dy),roll=Math.atan2(dx,dy)*degrees;
      const cosine=(vertical**2+dz**2-thigh**2-shin**2)/(2*thigh*shin);
      if(Math.abs(cosine)>1+1e-10)throw Error('落脚点超出腿长范围');
      const knee=cosine>1-1e-13?0:Math.acos(cosine);
      const flex=Math.atan2(dz,vertical)+Math.atan2(shin*Math.sin(knee),thigh+shin*Math.cos(knee));
      pose[k]=6+flex*degrees;
      pose[k+1]=knee*degrees;
      pose[k+2]=(flex-knee)*degrees;
      pose[25+i]=s*roll;
      pose[29+i]=-s*roll;
      pose[21+i]=s*rotate(rx-lx,right-left,-yaw)[1]*65;
    }
    const result=(u===1&&phase.last)||(u===0&&phase.first)?R.neutral.slice():pose;
    return phase.arm?Object.assign(result,phase.arm):result;
  }
  function ankle(frame,i){
    return [frame[5+i]??(i?1:-1)*.106,frame[3+i]];
  }
  function anchor(phase,base=0,u=0){
    const {x=0,z=0,yaw=0}=typeof base==='number'?{z:base}:base;
    const foot=phase.stance,[dx,dz]=rotate(...ankle(phase.from,foot),yaw);
    const frame=interpolate(phase,u),a=frame[7]||0;
    return {foot,x:x+dx,z:z+dz,yaw:yaw+a,twist:[(frame[8]||0)-a,(frame[9]||0)-a]};
  }
  function request(phase,u){
    const pose=at(phase,u);
    return Object.fromEntries(axes.map(id=>[id,pose[id]]));
  }
  function evaluate(phase){
    const frames=[];
    let previous,seconds=phase.swing==null ? .85 : .8;
    for(let i=0;i<=samples;i++){
      const pose=at(phase,i/samples);
      for(const id of axes){
        const n=R.axes[id];
        if(!Number.isFinite(pose[id])||pose[id]<n.min||pose[id]>n.max)throw Error(n.name+' 超出范围，请缩短步长');
        if(previous)seconds=Math.max(seconds,1.1*samples*Math.abs(pose[id]-previous[id])/R.speed(id));
      }
      const frame=rig.solve(pose,anchor(phase,0,i/samples),phase.payload);
      // Ignore the swinging foot throughout flight, even within the display's 2 mm contact tolerance.
      if(phase.swing!=null)frame.polygon=K.hull(frame.corners[phase.stance].map(([x,,z])=>[x,z]));
      frames.push(frame);
      previous=pose;
    }
    // Horizontal acceleration proxy at unit phase duration. Stretch time until the predicted
    // points stay inside the support hull with a small numerical buffer.
    const offsets=frames.map(({com},i)=>[0,2].map(k=>i===0||i===samples?0:
      -com[1]/9.81*(frames[i-1].com[k]-2*com[k]+frames[i+1].com[k])*samples**2));
    while(seconds<=5){
      const duration=Math.ceil(seconds*100)/100;
      const margins=frames.map(({com,polygon},i)=>K.margin(polygon,
        [com[0]+offsets[i][0]/duration**2,com[2]+offsets[i][1]/duration**2]));
      const minimum=Math.min(...margins);
      if(minimum>=.005){
        phase.duration=duration;
        phase.balance={invalid:false,minimum,final:margins.at(-1),contacts:frames.at(-1).support,model:'horizontal-acceleration'};
        Object.defineProperty(phase,'offsets',{value:offsets.map(pair=>pair.map(v=>v/duration**2))});
        return;
      }
      seconds*=1.1;
    }
    throw Error('步态余量不足，请缩短步长');
  }
  // Cache the fixed carrying postures independently of unloaded plans.
  const carrying=[new WeakMap(),new WeakMap(),new WeakMap()];
  function withCarry(phase,arm,payload){
    if(!payload)return phase;
    const cache=carrying[payload.hand];
    if(!cache.has(phase)){
      const loaded={...phase,arm:Object.freeze(arm),payload:Object.freeze(payload)};
      evaluate(loaded);
      Object.freeze(loaded.balance.contacts);Object.freeze(loaded.balance);
      cache.set(phase,Object.freeze(loaded));
    }
    return cache.get(phase);
  }
  function offset(phase,u){
    const i=Math.min(samples-1,Math.floor(u*samples)),t=u*samples-i;
    return phase.offsets[i].map((v,k)=>v+t*(phase.offsets[i+1][k]-v));
  }
  function plan(count,cm=12,first=1,mode='前进'){
    if(!Number.isInteger(count)||count<1||count>8)throw Error('移动步数应为 1 至 8 步');
    if(mode==='导航'){
      if(!(cm>0&&cm<=15.000001))throw Error('导航步长超限');
    }else if(!Number.isInteger(cm)||cm<5||cm>15)throw Error('步长应为 5 至 15 整厘米');
    if(first!==0&&first!==1)throw Error('请选择左脚或右脚');
    const key=[count,cm,first,mode].join();
    if(cache.has(key))return cache.get(key);
    const phases=[],feet=[0,0],side=['右','左'];
    let from=[0,.871,0,...feet];
    function add(title,to,stance,swing=null,last=false){
      const phase={title,from,to,stance,swing,first:!phases.length,last};
      evaluate(phase);
      phases.push(phase);
      from=to;
    }
    for(let n=0;n<=count;n++){
      const swing=(first+n)%2,stance=1-swing;
      add('重心移向'+side[stance]+'脚',[(stance?1:-1)*.116,.845,feet[stance],...feet],stance);
      feet[swing]=(mode==='后退'?-1:1)*Math.min(n+1,count)*cm/100;
      add(side[swing]+'脚'+(n===count?'收步':(mode==='后退'?'后撤 ':'迈步 ')+(n+1)+'/'+count),[...from.slice(0,3),...feet],stance,swing);
    }
    add('双脚站稳',[0,.871,feet[0],...feet],first,null,true);
    return save(key,phases);
  }
  // Place the leading foot, transfer onto it while turning, then bring the trailing foot in.
  function reposition(dx,angle){
    if(!Number.isFinite(dx+angle)||Math.abs(dx)>.100001||Math.abs(angle)>30.00001||!!dx===!!angle)throw Error('侧步或转角超限');
    const key='pair'+[dx,angle].join();
    if(cache.has(key))return cache.get(key);
    const first=dx+angle>0?1:0,other=1-first,side=['右','左'],phases=[];
    const action=side[first]+(dx?'移':'转');
    let from=[0,.871,0,0,0,-.106,.106,0,0,0];
    function add(title,to,stance,swing=null,last=false){
      const phase={title,from,to,stance,swing,first:!phases.length,last};
      evaluate(phase);phases.push(phase);from=to;
    }
    function step(i){
      const to=from.slice(),[x,z]=rotate((i?1:-1)*.106,0,angle);
      to[5+i]=x+dx;to[3+i]=z;to[8+i]=angle;
      add(action+' · '+side[i]+(i===first?'脚迈出':'脚收步'),to,1-i,i);
    }
    const h=dx ? .835 : .845;
    add('重心移向'+side[other]+'脚',[(other?1:-1)*.116,h,...from.slice(2)],other);
    step(first);
    const [x,z]=rotate((first?1:-1)*.116,0,angle);
    add(action+' · 转移重心',[dx+x,h,z,...from.slice(3,7),angle,...from.slice(8)],first);
    step(other);
    add('双脚站稳',[dx,.871,0,...from.slice(3)],first,null,true);
    return save(key,phases);
  }
  function save(key,phases){
    if(cache.size>=32)cache.delete(cache.keys().next().value);
    for(const p of phases){
      Object.freeze(p.from);Object.freeze(p.to);Object.freeze(p.balance.contacts);
      Object.freeze(p.balance);Object.freeze(p);
    }
    cache.set(key,Object.freeze(phases));
    return phases;
  }
  const api={plan,withCarry,at,anchor,request,offset,rotate,ankle,reposition};
  if(typeof module==='object')module.exports=api;else root.Gait=api;
})(globalThis);
