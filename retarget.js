/* Move a source bin without rewinding the scheduler, advancing its clock
   or repeating an inventory transfer. All coordinates on the form are mm. */
(function(root){
  'use strict';
  const node=typeof module==='object',W=node?require('./workflow'):root.Work;
  const C=node?require('./workcell3d'):root.Cell3D,L=node?require('./station-model'):root.Layout;
  const M=node?require('./motion'):root.Motion;
  const allowed=r=>!!r.stock&&['ready','paused','shortage'].includes(r.status);
  function upcoming(r,id){
    for(let pass=0;pass<=(r.cycle<r.target?1:0);pass++){
      for(let i=pass?0:r.index;i<r.plan.steps.length;i++){
        for(const m of r.plan.steps[i].moves){
          if(m.delta<0&&m.id===id&&(pass||i>r.index||m.at>r.offset))
            return {cycle:r.cycle+pass,step:i+1,hand:m.hand};
        }
      }
    }
    return null;
  }
  function prepare(r,id,x,z){
    if(!allowed(r))throw Error('请先暂停双手作业并处理确认项');
    const source=r.plan,frame=r.current,station=source.design.station;
    const bin=source.design.zones.find(b=>b.id===id&&b.kind==='料位');
    if(!bin)throw Error('请选择原料料位');
    if(!Number.isInteger(x)||!Number.isInteger(z))throw Error('请输入整数毫米坐标');
    if(x===bin.x&&z===bin.z)throw Error('拖动料箱或修改坐标以预览新位置');
    const next=upcoming(r,id);
    if(!next)throw Error('本批没有尚未执行的 '+id+' 取料动作');
    const fraction=r.offset/frame.step.seconds;
    for(const h of W.hands){
      if((frame.before[h].position===id||frame.after[h].position===id)&&
         (frame.before[h].part||C.handPose(frame,h,fraction,station).holding))
        throw Error('手中已持件，请等手臂离开 '+id+' 后再移动');
    }
    // Recompile a detached copy. A starter plan also backs the original
    // station editor, whose physical fixtures are wider than the pick zones.
    const raw=W.documentOf(source),d=raw.design;
    Object.assign(d.zones.find(b=>b.id===id),{x,z});
    if(source.starter){
      const fixture=d.station.items.find(p=>p.type===(id==='P1'?'left':'right'));
      Object.assign(fixture,{x,z});
      const issues=L.inspect(d.station).issues;
      if(issues.length)throw Error(issues.join(' · '));
    }
    const plan=W.compile(raw);
    if(source.starter)plan.starter=true;
    const cfg=plan.design.station,updated=plan.steps[r.index];
    let margin=C.validatePath(plan,cfg);
    const delta=M.offsets(r);
    const paths=W.hands.map(hand=>{
      const a=C.handPose(frame,hand,fraction,station),b=C.handPose(updated,hand,fraction,cfg);
      const distance=Math.hypot(...a.point.map((v,i)=>v-b.point[i]));
      const lift=Math.min(.12,distance*.65);
      function sample(t){
        const u=t*t*(3-2*t),up=lift*Math.sin(Math.PI*u);
        const point=a.point.map((v,i)=>v+(b.point[i]-v)*u+(i===1?up:0));
        return {...b,point,object:b.object.map((v,i)=>v+point[i]-b.point[i])};
      }
      if(distance>1e-9)for(let j=0;j<=64;j++){
        const h=sample(j/64);
        margin=Math.min(margin,C.solveArm(h.s,h.point,cfg).extensionMargin);
      }
      return {sample,distance};
    });
    function pose(t){
      const cell={solveArm:C.solveArm,handPose:(_,hand)=>paths[hand==='left'?0:1].sample(t)};
      return M.coordinate(cell,updated,fraction,cfg,delta);
    }
    const shift=Math.max(...paths.map(p=>p.distance));
    const info={zone:id,code:bin.code,fromMM:{x:bin.x,z:bin.z},toMM:{x,z},next,
      from:id+' ('+bin.x+', '+bin.z+') mm',to:id+' ('+x+', '+z+') mm',
      marginMM:+(margin*1000).toFixed(2),offset:r.offset};
    const {index,cycle,status,offset,stock,target}=r;
    function commit(){
      if(r.plan!==source||index!==r.index||cycle!==r.cycle||status!==r.status||
        offset!==r.offset||stock!==r.stock||target!==r.target)
        throw Error('执行位置已改变，请重新选择料位');
      r.plan=plan;
      r.record('料位移动');
      Object.assign(r.events.at(-1),info);
    }
    return {plan,frame:updated,fraction,pose,shift,info,commit};
  }
  const api={allowed,upcoming,prepare};
  if(node)module.exports=api;else root.Retarget=api;
})(globalThis);
