/* Offline incidents. Targets are selected from the current forecast, never
   from a caller-supplied frame, stock snapshot or precomputed route. */
(function(root){
  'use strict';
  const node=typeof module==='object',C=node?require('./workcell3d'):root.Cell3D;
  const D=node?require('./domain'):root.Domain;
  const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
  const labels={empty:'料位缺料',miss:'抓取失败',obstacle:'路径障碍',jam:'下游堵塞'};
  const round=x=>Math.round(x*1e6)/1e6;

  // The temporary exclusion zone and the wrist are represented by spheres.
  // Try several smooth offsets. The other hand keeps its nominal path.
  function route(frame,hand){
    const cfg=frame.design.station,ratio=frame.step[hand+'Seconds']/frame.step.seconds;
    const sample=t=>C.handPose(frame,hand,t*ratio,cfg);
    const {point:center,s}=sample(.5);
    const zone={center,radius:.032,hand};
    const a=sample(0).point,b=sample(1).point,dx=b[0]-a[0],dz=b[2]-a[2];
    const scale=.13/(Math.hypot(dx,dz)||1);
    for(const offset of [[0,.12,0],[-dz*scale*s,0,dx*scale*s],[dz*scale*s,0,-dx*scale*s],
      [.13*s,.08,0],[0,.1,.12],[-.12*s,.1,0],[0,.19,0]]){
      const path={...zone,offset},points=[];
      let clearance=Infinity;
      for(let i=0;i<=80;i++){
        const t=i/80,point=shift(sample(t).point,path,t);
        clearance=Math.min(clearance,distance(center,point)-zone.radius-.032);
        if(clearance<.002)break;
        try{C.solveArm(s,point,cfg)}catch(e){if(e instanceof RangeError)break;throw e}
        if(i%2===0)points.push(point);
      }
      if(points.length===41)return {...path,points,clearance:Math.floor(clearance*1000)};
    }
    return zone;
  }
  function shift(point,path,t){
    const u=Math.max(0,Math.min(1,t)),gain=Math.sin(Math.PI*u)**2;
    return point.map((v,i)=>v+gain*path.offset[i]);
  }
  function target(sim,kind,time){
    if(typeof kind!=='string'||!Object.hasOwn(labels,kind)||!Number.isFinite(time)||time<0||time>=sim.duration)
      throw Error('请在回放结束前选择突发事件');
    if(sim.decisions?.length>=10)throw Error('每个方案最多演练 10 次，请先清除事件');
    if(time<(sim.decisions?.at(-1)?.end||0))throw Error('请先播放到上次处理结束，或清除事件后重试');
    const id=sim.decisions?.length||0;
    const incident={id,kind,at:time,label:labels[kind]};
    if(kind==='jam'){
      const job=sim.jobs.find(j=>j.end>time);
      const start=Math.max(job.downStart,time);
      return {...incident,cycle:job.cycle,start,end:round(start+8),delay:8,
        action:'暂停下游 8 秒，缓存满时等待交接，恢复后继续出料'};
    }
    for(const [i,e] of sim.events.entries()){
      if(e.state!=='work'||e.start<time||e.fault!=null)continue;
      const job=sim.jobs[e.cycle-1],task=sim.tasks?.[job.key]||sim;
      const frame=task.plan.steps[e.step];
      const common={...incident,cycle:e.cycle,key:job.key,local:(job.local??e.cycle-1)+1,step:e.step};
      if(kind==='obstacle'){
        const hand=['left','right'].find(h=>frame.step[h]==='到料位'&&!frame.before[h].part&&
          !frame.before[h].position.startsWith('$')&&frame.before[h].position!==frame.after[h].position);
        if(!hand)continue;
        const path=route(frame,hand),side=hand==='left'?'左':'右';
        return {...common,hand,path,manual:!path.offset,action:path.offset?
          side+'腕绕行 · 采样最小净距 '+path.clearance+' mm':'未找到可达绕行路径，请移除障碍'};
      }
      const pick=frame.moves.find(m=>m.delta<0&&(kind==='miss'||D.resolve(frame.design,m.id).kind==='料位'));
      if(!pick)continue;
      if(kind==='miss')return {...common,hand:pick.hand,zone:pick.id,
        action:pick.id+' 未抓牢，松开并重试一次。失败尝试不扣库存'};
      // A shortage is discovered before preparation, not after a refill.
      let first=i;
      while(first>0&&sim.events[first-1].state==='refill')first--;
      if(sim.events[first].start<time)continue;
      return {...common,zone:pick.id};
    }
    throw Error(kind==='obstacle'?'后续没有可演练的空手取料路径':'后续没有匹配的抓取动作，请回到较早时刻');
  }
  function empty(f,stock,d){
    const z=D.resolve(d,f.zone),bin=stock[z.id];
    f.removed=bin.qty;bin.qty=0;
    const reserve=D.reserve(d,stock,z);
    f.manual=!reserve&&z.mode!=='自动';
    f.action=z.id+' 缺少 '+z.code+' · '+(reserve?'从备用区 '+reserve.id+' 补入 1 件':
      f.manual?'无可用自动来源，请人工补料':'启用自动补料');
  }
  function pose(cell,f){
    if(!f||f.kind==='empty'||f.manual)return cell;
    return {...cell,handPose(frame,hand,t,config){
      const miss=f.kind==='miss';
      const r=cell.handPose(frame,hand,miss?(hand===f.hand?t*frame.step[hand+'Seconds']/frame.step.seconds:0):t,config);
      if(hand!==f.hand)return r;
      if(miss)return {...r,holding:false,closed:.35*Math.sin(Math.PI*t)**2};
      const point=shift(r.point,f.path,t*frame.step.seconds/frame.step[hand+'Seconds']);
      return {...r,point,object:r.object.map((v,i)=>v+point[i]-r.point[i])};
    }};
  }
  const api={target,empty,pose};
  if(node)module.exports=api;else root.LineResponse=api;
})(globalThis);
