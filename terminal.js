/* Offline command processor. Angles, routes and feedback all use the body model. */
(function(root){
  'use strict';
  const R=typeof module==='object'?require('./model'):root.Robot;
  const K=typeof module==='object'?require('./kinematics'):root.Kinematics;
  const G=typeof module==='object'?require('./gait'):root.Gait;
  const W=typeof module==='object'?require('./world'):root.MiniWorld;
  const H=typeof module==='object'?require('./handling'):root.Handling;
  const traceRig=new K.Rig();
  const joints=R.axes.slice(1),names=new Map(joints.flatMap(n=>[[n.name,n],[n.code,n]]));
  const standing=Object.fromEntries(joints.map(n=>[n.id,n.home]));
  const mirrorArm={5:8,6:9,7:10,21:22,23:24,27:28};
  const wavePhases=['抬手','向外摆动','向内摆动','向外摆动','向内摆动','回正','放下手臂'];
  const aliases={站立:'stand',全身复位:'stand',复位:'stand',平举:'stretch',双臂平举:'stretch',下蹲:'squat',挥手:'wave',右手挥手:'wave',左手挥手:'leftWave'};
  const arm=(id,angle,elbow=0)=>({[id]:angle,[id+1]:elbow,[id+2]:0});
  function targets(fragment){
    const direct=/^(.+?)(?:到|至|=)?(-?\d+(?:\.\d+)?)(?:°|度)?$/.exec(fragment);
    const node=direct&&names.get(direct[1]);
    if(node)return {[node.id]:Number(direct[2])};
    const reach=/^(左臂|右臂|双臂)前举(\d+(?:\.\d+)?)(?:度|°)$/.exec(fragment);
    if(reach){
      const angle=Number(reach[2]);
      return {...(reach[1]!=='左臂'?{...arm(5,0),21:angle,23:0,27:0}:{}),
        ...(reach[1]!=='右臂'?{...arm(8,0),22:angle,24:0,28:0}:{})};
    }
    const tilt=/^(?:身体|躯干)?向([左右])侧倾(\d+(?:\.\d+)?)(?:度|°)$/.exec(fragment);
    if(tilt){
      const angle=(tilt[1]==='左'?-1:1)*Number(tilt[2]);
      if(!angle||Math.abs(angle)>30)throw Error('侧倾范围为大于 0 至 30 度');
      // Distribute the requested torso angle across the pelvis, waist and thorax.
      return {4:angle*.2,3:angle*.5,2:angle*.3,1:-angle*.6};
    }
    const raise=/^(左臂|右臂|双臂)(?:抬起|上举|平举|放下)(\d+)?(?:度|°)?$/.exec(fragment);
    if(raise){
      const down=fragment.endsWith('放下'),flat=fragment.endsWith('平举');
      if(!down&&!flat&&!/^(左臂|右臂|双臂)(抬起|上举)\d+(度|°)$/.test(fragment))throw Error('请填写抬臂角度，如左臂抬起 75 度');
      const pose=i=>({...arm(i,down?16:flat?90:Number(raise[2]),down?30:0),
        [i===5?21:22]:0,[i===5?23:24]:0,[i===5?27:28]:0});
      return {...(raise[1]!=='左臂'?pose(5):{}),...(raise[1]!=='右臂'?pose(8):{})};
    }
    throw Error('无法识别「'+fragment+'」，请查看指令示例');
  }
  function compile(text,position=W.home,world=false,layout=W,inventory=H.initial(layout)){
    const parts=inventory.map(p=>({...p}));
    if(typeof text!=='string'||!text.trim()||text.length>600)throw Error('请输入 1 至 600 个字符');
    const steps=[];
    let phrase=0;
    const add=(title,request,hold=0)=>{
      for(const [key,v] of Object.entries(request)){
        const n=R.axes[key];
        if(!Number.isFinite(v)||v<n.min||v>n.max)throw Error(n.name+' 角度应为 '+n.min+' 至 '+n.max+' 度');
      }
      steps.push({title,request,hold,phrase,commands:R.processTargets(request)});
    };
    function travel(move,hand){
      add(move.groups.length?'步行准备':'站位准备',{...standing,...H.carry(hand)});
      for(const {phases,base,end} of move.groups)for(const phase of phases){
        const gait=G.withCarry(phase,H.carry(hand),H.payload(hand));
        if(hand===2)H.checkPath(layout,gait,base);
        const step={gait,base,end,carry:hand};
        add(gait.title,G.request(gait,1));
        Object.assign(steps.at(-1),step);
      }
      position=move.end;
    }
    const phrases=text.normalize('NFKC').replace(/(前往|走到|去往)\s*(?:坐标)?\s*\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/g,'$1X$2Z$3').split(/(?:然后|接着|[，,。;；\n])/).map(x=>x.replace(/\s/g,'')).filter(Boolean);
    if(!phrases.length||phrases.length>32)throw Error('每条任务需要 1 至 32 个动作');
    for(const [index,s] of phrases.entries()){
      phrase=index;
      try{
        const job=H.parse(s);
        if(job){
          if(!world)throw Error('请先进入微型世界');
          const task=H.sequence(job,layout,parts,position);
          for(const op of task.steps){
            if(op.move)travel(op.move,op.hand);
            else{
              add(op.title,op.request);
              steps.at(-1).handling=op.handling;
            }
          }
          continue;
        }
        const nav=world?H.navigation(layout,parts):layout;
        const move=nav.command(s,position,world);
        const load=H.held(parts);
        if(move){travel(move,load?.hand);continue}
        const wait=/^保持(\d+(?:\.\d+)?)秒$/.exec(s);
        if(wait){
          if(+wait[1]<.1||+wait[1]>30)throw Error('保持时间应为 0.1 至 30 秒');
          add(s,{},+wait[1]);continue;
        }
        if(load){
          if(aliases[s]==='stand'){add('持件站稳',{...standing,...H.carry(load.hand)});continue}
          throw Error('持件时可移动、保持或放置，请先放下工件再做其他动作');
        }
        const preset=Object.hasOwn(aliases,s)?aliases[s]:null;
        if(preset){
          const wave=preset==='wave'||preset==='leftWave';
          const frames=R.frames[wave?'wave':preset];
          for(const [i,frame] of frames.entries()){
            const changes=preset==='leftWave'?Object.fromEntries(Object.entries(frame).map(([id,v])=>[mirrorArm[id],v])):frame;
            const reset=!wave||!i||!Object.keys(frame).length;
            add(wave?(preset==='leftWave'?'左手':'右手')+' · '+wavePhases[i]:s,{...(reset?standing:{}),...changes});
            if(wave)steps.at(-1).wave=true;
          }
          continue;
        }
        const request={};
        for(const fragment of s.split(/同时|\+|、/)){
          for(const [id,value] of Object.entries(targets(fragment))){
            if(Object.hasOwn(request,id))throw Error(R.axes[id].name+' 收到重复目标，请拆为两步');
            request[id]=value;
          }
        }
        add(s,request);
      }catch(e){throw Error('第 '+(index+1)+' 条 · '+e.message)}
    }
    return steps;
  }
  function plan(text,actual,compensate=false,position=W.home,world=false,layout=W,inventory){
    const steps=compile(text,position,world,layout,inventory);
    let pose=actual.slice(),load=H.payload(H.held(inventory||[])?.hand);
    for(const step of steps){
      let goal=Object.assign(pose.slice(),step.request);
      if(step.handling?.event==='pick')load=H.payload(step.handling.hand);
      step.balance=step.gait?.balance||K.sample(pose,goal,load);
      if(step.handling?.event==='place')load=null;
      if(step.handling?.event==='pass')load=H.payload(step.handling.hand);
      if(compensate&&/向[左右]侧倾/.test(step.title)&&(step.balance.invalid||step.balance.minimum<0)){
        // Only redistribute a named tilt. Direct axis targets are never corrected.
        const request={...step.request};
        const roll=request[2]+request[3]+request[4];
        request[4]=0;request[3]=roll*.65;request[2]=roll*.35;
        const candidate=Object.assign(pose.slice(),request);
        const balance=K.sample(pose,candidate);
        if(!balance.invalid&&balance.minimum>0){
          step.original={request:step.request,balance:step.balance};
          step.balance=balance;step.request=request;step.commands=R.processTargets(request);
          goal=candidate;
        }
      }
      pose=goal;
    }
    return steps;
  }
  class Terminal{
    constructor(center=new R.Center()){
      this.teaching=null;this.origin=0;this.base=0;this.world=false;this.layout=W;this.taskWorld=false;this.taskScene=null;this.firstParts=null;this.taskParts=null;
      this.center=center;this.status='idle';this.steps=[];this.index=-1;this.trace=[];this.time=0;
    }
    set layout(value){
      this._layout=value;this.parts=H.initial(value);
    }
    get layout(){return this._layout}
    get carried(){return H.held(this.parts)}
    get navigation(){return H.navigation(this.layout,this.parts)}
    get position(){return W.position(this.origin)}
    preview(text,compensate=false){return plan(text,this.center.actual,compensate,this.position,this.world,this.layout,this.parts)}
    get current(){return this.steps[this.index]}
    get active(){return this.status==='running'}
    get state(){return this.active&&this.center.paused?'paused':this.status}
    solve(rig){
      const state=rig.solve(this.center.actual,this.origin,H.payload(this.carried?.hand));
      state.pose={x:(state.points[13][0]+state.points[16][0])/2,z:(state.points[13][2]+state.points[16][2])/2,yaw:this.origin.yaw||0};
      if(this.world){
        state.parts=H.locations(this.parts,this.layout,state);
        const hand=this.carried?.hand,action=this.active?this.current?.handling:null;
        const item=state.parts.find(p=>p.hand!=null);
        state.closure=[0,1].map(i=>+(hand===2||hand===i));
        state.loadKg=state.closure.map(v=>v*(hand===2 ? .5 : .25));
        const span=Math.hypot(...state.grips[0].map((v,i)=>v-state.grips[1][i]));
        if(hand===2||action?.hand===2){
          const part=item||state.parts.find(p=>p.name===action.name);
          part.carrier=true;part.yaw=hand===2?state.pose.yaw:action.yaw;
        }else if(item&&span<.20&&this.center.actual[23]<0&&this.center.actual[24]<0){
          // The short handle centres on the two palms at the handoff pose.
          const blend=Math.min(1,(.20-span)/(.20-H.passSpan))/2;
          item.point=item.point.map((v,i)=>v+blend*(state.grips[1-hand][i]-v));
          item.bridge=true;item.yaw=state.pose.yaw;
        }
        if(action?.event){
          const u=Math.min(1,(this.time-this.started)/.35);
          if(action.event==='pass'){
            state.closure[action.hand]=Math.min(1,u*3);
            state.closure[action.from]=Math.min(1,(1-u)*3);
            const share=Math.max(0,Math.min(1,u*3-1));
            state.loadKg[action.hand]=share*.25;state.loadKg[action.from]=(1-share)*.25;
          }else for(const i of [0,1])if(action.hand===2||action.hand===i)
            state.closure[i]=action.event==='pick'?u:1-u;
        }
      }
      const phase=this.current?.gait;
      if(this.active&&phase){
        const {base}=this.current;
        const [dx,dz]=G.rotate(...G.offset(phase,this.progress),base.yaw);
        const landing=phase.swing==null?null:G.rotate(...G.ankle(phase.to,phase.swing),base.yaw);
        const point=[state.com[0]+dx,state.com[2]+dz];
        const polygon=phase.swing==null?state.polygon:K.hull(state.corners[phase.stance].map(([x,,z])=>[x,z]));
        state.walk={point,margin:K.margin(polygon,point),polygon,progress:this.progress,
          stance:phase.swing==null?'双脚':phase.stance?'左脚':'右脚',
          landing:landing&&[base.x+landing[0],base.z+landing[1]],landingYaw:base.yaw+(phase.to[8+phase.swing]||0)};
      }
      return state;
    }
    get feedback(){
      return (this.current?.commands||[]).map(c=>{
        const value=this.current.gait?this.target[c.id]:c.value,actual=this.center.actual[c.id];
        return {...c,value,actual,error:value-actual};
      });
    }
    record(event){
      const frame={};
      if(this.current.gait){
        const {points,support,walk}=this.solve(traceRig);
        Object.assign(frame,{origin:this.origin,progress:this.progress,baseZ:this.base,
          ankles:[points[13],points[16]],support,estimatedMargin:walk?.margin});
      }
      if(this.world&&(this.current.handling||this.carried)){
        const {parts,closure,loadKg}=this.solve(traceRig);
        Object.assign(frame,{parts,closure,loadKg});
        if(this.current.handling)frame.handling=this.current.handling;
      }
      this.trace.push({event,...frame,step:this.index+1,seconds:+this.time.toFixed(4),feedback:this.feedback});
    }
    start(text,compensate=false){
      const steps=this.preview(text,compensate); // Validate the entire command before replacing any running job.
      if(this.active)this.stop();
      this.teaching=null;
      this.taskWorld=this.world;this.taskScene=this.world?this.layout.layout:null;this.compensate=compensate;
      this.taskParts=this.world?this.parts:null;
      this.firstParts=this.world?this.parts.map(p=>({...p})):null;
      this.steps=steps;this.text=text;this.trace=[];this.index=0;
      this.time=0;this.status='running';this.issue();
    }
    issue(){
      const s=this.current;
      if(s.hold){
        s.request=Object.fromEntries(joints.map(n=>[n.id,this.center.actual[n.id]]));
        s.commands=R.processTargets(s.request);
      }
      if(s.gait){
        this.base=s.base.z;
        this.origin=G.anchor(s.gait,s.base);
        this.progress=0;
        this.center.send(G.request(s.gait,0));
      }else this.center.send(s.request,true,s.wave);
      this.target=this.center.target;
      this.started=this.time;
      const travel=Math.max(0,...this.feedback.map(q=>Math.abs(q.error)/R.speed(q.id)));
      this.timeout=Math.max(s.hold,travel,this.center.ease?.duration||0,s.gait?.duration||0)+1;
      this.record(s.hold?'保持':'下发');
    }
    stop(reason='stopped'){
      if(!this.active)return;
      this.status=reason;this.record(reason==='fault'?'反馈超时':reason==='contact'?'接触校验失败':reason==='collision'?'托架干涉':'中断');
      this.center.send({});
    }
    tick(dt){
      if(!this.active||this.center.paused||!Number.isFinite(dt)||dt<=0)return;
      if(this.center.target!==this.target){
        this.status='stopped';this.record('外部接管');return;
      }
      this.time+=dt;
      const elapsed=this.time-this.started;
      const phase=this.current.gait;
      if(phase&&!this.center.moving){
        this.progress=Math.min(1,this.progress+dt/phase.duration);
        this.origin=G.anchor(phase,this.current.base,this.progress);
        Object.assign(this.target,G.request(phase,this.progress));
      }
      this.center.step(dt);
      if(phase&&this.carried?.hand===2&&H.collision(this.layout,this.solve(traceRig).grips)){
        this.stop('collision');return;
      }
      if(elapsed+1e-9<this.current.hold)return;
      if(this.feedback.some(c=>c.error!==0)){
        if(elapsed>this.timeout)this.stop('fault');
        return;
      }
      if(phase&&this.progress<1){
        if(elapsed>this.timeout)this.stop('fault');
        return;
      }
      const action=this.current.handling;
      if(action?.event){
        if(elapsed<.35)return;
        if(!H.commit(this.parts,action,this.solve(traceRig))){
          this.stop('contact');return;
        }
      }
      this.record('到位');
      if(phase?.last)this.origin=W.centered(this.current.end);
      else if(!phase&&typeof this.origin!=='number'&&this.center.actual.every((a,i)=>a===R.neutral[i]))this.origin=W.centered(this.position);
      if(this.index===this.steps.length-1)this.status='done';
      else{this.index++;this.issue()}
    }
    report(){
      return {source:this.text,...(this.teaching?{teaching:this.teaching}:{}),world:this.taskWorld,...(this.taskWorld?{initialParts:this.firstParts,parts:this.taskParts.map(p=>({...p}))}:{}),origin:this.origin,compensate:this.compensate,state:this.state,step:this.index+1,seconds:+this.time.toFixed(4),
        steps:this.steps,feedback:this.active?this.feedback:this.trace.at(-1)?.feedback||[],trace:this.trace};
    }
  }
  const api={compile,plan,Terminal};
  if(typeof module==='object')module.exports=api;else root.BodyControl=api;
})(globalThis);
