/* One simulation controller for automatic posture, pose previews and telemetry.
   Locations are metres. Angular values are degrees. Corrections use mm for sink. */
(function(root){
  'use strict';
  const sides=['left','right'];
  const digits=['thumb','index','middle','ring','little'];
  const ranges={
    body:{look:['转头',25],nod:['低头',15],yaw:['转腰',12],lean:['前倾',10],sink:['下沉',50]},
    hand:{swivel:['肘部外摆',25],turn:['转腕',35],thumb:['拇指',25],index:['食指',25],middle:['中指',25],ring:['无名指',25],little:['小指',25]}
  };
  const limit=(n,min,max)=>Math.max(min,Math.min(max,n));
  const rad=Math.PI/180;
  const smooth=x=>x*x*(3-2*x);
  function zero(){
    const result={};
    for(const group of ['body',...sides])
      result[group]=Object.fromEntries(Object.keys(group==='body'?ranges.body:ranges.hand).map(k=>[k,0]));
    return result;
  }
  const empty=zero();
  function active(delta){return Object.values(delta).some(group=>Object.values(group).some(v=>v!==0))}
  function offsets(run){
    if(!run.correction)return zero();
    const {delta,at,mode}=run.correction;
    const scale=mode==='hold'?1:1-smooth(limit(run.time-at,0,1));
    const out=zero();
    for(const group in out)for(const key in out[group])out[group][key]=delta[group][key]*scale;
    return out;
  }
  function apply(run,delta,mode){
    if(!run.plan.hasHands||!['ready','paused','check'].includes(run.status))throw new Error('请在双手作业暂停后修整');
    if(!['hold','fade'].includes(mode))throw new Error('未知修整方式');
    const clean=zero();
    for(const group in clean)for(const key in clean[group]){
      const v=delta?.[group]?.[key];
      const [,max]=(group==='body'?ranges.body:ranges.hand)[key];
      if(!Number.isFinite(v)||Math.abs(v)>max)throw new Error('修整量超出范围');
      clean[group][key]=v;
    }
    run.correction=active(clean)?{at:run.time,mode,delta:clean}:null;
    run.record(run.correction?'人工微调':'恢复自动姿态');
    run.events.at(-1).correction=run.correction;
  }
  function leg(s,sink){
    const hip=[s*.112,.863-sink,0],ankle=[hip[0],.12,0];
    const a=.374,b=.37,d=hip[1]-ankle[1];
    const vertical=(a*a-b*b+d*d)/(2*d);
    const reach=Math.sqrt(Math.max(0,a*a-vertical*vertical));
    const hipAngle=Math.atan2(reach,vertical)/rad;
    const ankleAngle=Math.atan2(reach,d-vertical)/rad;
    return {hip,knee:[hip[0],hip[1]-vertical,reach],ankle,hipAngle,kneeAngle:hipAngle+ankleAngle,ankleAngle};
  }
  function shoulder(s,body){
    const yaw=body.yaw*rad,pitch=body.lean*rad;
    const z=.535*Math.sin(pitch),x=s*.243;
    return [x*Math.cos(yaw)+z*Math.sin(yaw),.863-body.sink+.535*Math.cos(pitch),
      z*Math.cos(yaw)-x*Math.sin(yaw)];
  }
  function fingers(hand,sample,action,t,delta){
    const {closed,s}=sample;
    const press=action==='按压'?Math.sin(t*Math.PI)**2:0;
    const bend=digits.map((key,i)=>{
      const open=[19,9,12,15,18][i]+(sample.rim||0)*30;
      // A wider blank needs less closure. Keep the adjustment bounded
      // so unsupported profiles can still be flagged by the mesh check.
      const target=[87,83,85,88,89][i]-limit(((sample.width||90)-90)*1.6,0,15);
      const normal=open+(target-open)*closed;
      const value=normal*(1-press)+(i===1?0:78)*press+delta[key];
      // Keep an opposed grasp when the model is carrying a part.
      const closure=limit(value,closed*68,100);
      const u=closure/100;
      const joints=i===0?[-38+24*u,9+17*u,4+17*u]:[-35+19*u,5+20*u,4+15*u];
      if(i===1)joints[0]+=35*press;
      return {key,closure,joints};
    });
    const gesture=press>.3?'食指按压':closed>.92?'合握':closed>.08?(['放置','暂存','手中装配'].includes(action)?'松开':'收拢'):'舒展';
    return {hand,gesture,turn:s*(8+closed*6)+delta.turn,digits:bend};
  }
  function coordinate(cell,frame,t,config,delta=empty){
    const hands=sides.map(hand=>cell.handPose(frame,hand,t,config));
    const [l,r]=hands.map(h=>h.point);
    const focus=(l[0]+r[0])*.5;
    const reach=limit((Math.max(l[2],r[2])-.24)/.34,0,1);
    const low=limit((1.205-Math.min(l[1],r[1]))/.25,0,1);
    const requested={
      lean:limit(reach*6+low*3+delta.body.lean,-10,20),
      yaw:limit(focus*19+delta.body.yaw,-20,20),
      sink:limit((low*30+delta.body.sink)/1000,0,.075),
      look:limit(focus*35+delta.body.look,-45,45),
      nod:limit(17+reach*10+low*7+delta.body.nod,0,50)
    };
    function solve(scale){
      const body={...requested,lean:requested.lean*scale,yaw:requested.yaw*scale,sink:requested.sink*scale};
      const arms=hands.map((h,i)=>{
        const hand=sides[i];
        const solved=cell.solveArm(h.s,h.point,config,shoulder(h.s,body),(h.swivel||0)+delta[hand].swivel);
        return {...solved,hand,gripClosure:h.closed,object:h.object,holding:h.holding,code:h.code,tilt:h.tilt,
          fingers:fingers(hand,h,frame.step[hand],frame.design?Math.min(1,t*frame.step.seconds/frame.step[hand+'Seconds']):t,delta[hand])};
      });
      return {body,arms,legs:[leg(1,body.sink),leg(-1,body.sink)],postureScale:scale};
    }
    // A fixed work target has priority over a posture preference. Find an
    // achievable blend from the already validated, upright posture.
    try{return solve(1)}catch(e){if(!(e instanceof RangeError))throw e}
    let lowScale=0,highScale=1,result=solve(0);
    for(let i=0;i<12;i++){
      const mid=(lowScale+highScale)/2;
      try{result=solve(mid);lowScale=mid}
      catch(e){if(!(e instanceof RangeError))throw e;highScale=mid}
    }
    return result;
  }
  const api={zero,active,offsets,apply,coordinate,digits,ranges};
  if(typeof module!=='undefined')module.exports=api;else root.Motion=api;
})(globalThis);
