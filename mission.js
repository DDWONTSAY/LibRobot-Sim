/* Human-authored goals. Preview projects inventory on a copy. Only the terminal commits real contacts. */
(function(root){
  'use strict';
  const B=typeof module==='object'?require('./terminal'):root.BodyControl;
  const H=typeof module==='object'?require('./handling'):root.Handling;
  const limit=16;
  const types={pick:'取件',place:'放置',deliver:'搬运',go:'前往',wait:'保持',check:'人工确认'};
  const title=g=>[types[g.kind],g.part,g.to,g.seconds!=null?g.seconds+' 秒':''].filter(Boolean).join(' ');
  function choices(t){
    return {parts:t.parts.map(p=>p.name),zones:['起点',...Object.keys(t.layout.stops).map(k=>k+'区')],
      stations:H.stations(t.layout).map(s=>s.name)};
  }
  function goal(g,options){
    if(!g||typeof g.kind!=='string'||!Object.hasOwn(types,g.kind))throw Error('请选择任务类型');
    const item={kind:g.kind};
    if(['pick','place','deliver'].includes(g.kind)){
      if(!options.parts.includes(g.part))throw Error('场景中没有该工件');
      item.part=g.part;
    }
    if(['go','place','deliver'].includes(g.kind)){
      if(!(g.kind==='go'?options.zones:options.stations).includes(g.to))throw Error('场景中没有该目标位置');
      item.to=g.to;
    }
    if(g.kind==='wait'){
      if(!Number.isFinite(g.seconds)||g.seconds<.1||g.seconds>30||Math.abs(g.seconds*10-Math.round(g.seconds*10))>1e-8)
        throw Error('保持时间为 0.1 至 30 秒，最多一位小数');
      item.seconds=g.seconds;
    }
    return item;
  }
  const point=(g,layout)=>g.to==='起点'?[0,0]:layout.stops[g.to[0]];
  function achieved(g,t){
    if(g.kind==='go'){
      const [x,z]=point(g,t.layout);
      return Math.hypot(t.position.x-x,t.position.z-z)<=.001;
    }
    if(g.kind==='wait')return t.time+1e-9>=g.seconds;
    const p=t.parts.find(p=>p.name===g.part);
    return !!p&&(g.kind==='pick'?p.hand!=null&&p.at===null:p.at===g.to&&p.hand==null);
  }
  // A checkpoint or hold does not change the route. A separate navigation goal does.
  function decision(g,t,following){
    if(!['pick','deliver'].includes(g.kind)||H.held(t.parts)||achieved(g,t))return {};
    const next=following.find(x=>!['check','wait'].includes(x?.kind));
    const target=g.to||(next?.part===g.part&&['place','deliver'].includes(next.kind)?next.to:null);
    const part=t.parts.find(p=>p.name===g.part);
    if(!part)throw Error('场景中没有该工件');
    const stations=H.stations(t.layout),src=stations.find(s=>s.name===part.at);
    const dest=stations.find(s=>s.name===target);
    const {options}=H.routes(t.layout,t.parts,t.position,part,src,dest);
    if(!options.length)return {};
    const costs=[0,1].map(i=>options.find(o=>o.hand===i)?.cost);
    const summary=costs.map((c,i)=>H.hands[i]+' '+(c==null?'不可达':c.toFixed(2)+' m')).join(' / ');
    return {selected:options[0].hand,reason:(dest?'送至'+dest.name+' 全程':'到取件点')+' · '+summary};
  }
  function command(g,t,selected){
    if(g.kind==='go')return '前往'+(g.to==='起点'?'(0, 0)':g.to);
    if(g.kind==='wait')return '保持'+g.seconds+'秒';
    const load=H.held(t.parts);
    if(achieved(g,t))return '站立';
    if(load&&load.name!==g.part)throw Error('已持有'+load.name+'，请先放置');
    if(g.kind==='place'&&!load)throw Error('请先取件或将此项改为搬运');
    if(load)return '放到'+g.to;
    const hand=selected==null?'':H.hands[selected];
    return hand+(g.kind==='pick'?'抓取'+g.part:'搬运'+g.part+'到'+g.to);
  }
  function describe(steps){
    const event=steps.find(s=>s.handling?.event)?.handling;
    const length=steps.reduce((sum,s)=>sum+(s.gait?.last?Math.hypot(s.end.x-s.base.x,s.end.z-s.base.z):0),0);
    const hand=event?.hand;
    return {hand,distance:+length.toFixed(3),segments:steps.length,
      detail:[H.hands[hand],length?length.toFixed(2)+' m':'原地',steps.length+' 段'].filter(Boolean).join(' · ')};
  }
  function preview(t,list){
    if(!t.world)throw Error('请先进入微型世界');
    if(!Array.isArray(list)||!list.length||list.length>limit)throw Error('请编排 1 至 '+limit+' 项任务');
    const state={layout:t.layout,position:t.position,parts:t.parts.map(p=>({...p}))},options=choices(t);
    return list.map((raw,i)=>{
      try{
        const g=goal(raw,options);
        if(g.kind==='check')return {goal:g,detail:'等待人工放行'};
        const choice=decision(g,state,list.slice(i+1));
        const text=command(g,state,choice.selected);
        const steps=B.compile(text,state.position,true,state.layout,state.parts);
        for(const s of steps){
          if(s.gait?.last)state.position=s.end;
          const a=s.handling;
          if(!a?.event)continue;
          const p=state.parts.find(p=>p.name===a.name);
          p.at=a.event==='place'?a.at:null;p.hand=a.event==='place'?null:a.hand;
        }
        return {goal:g,text,...choice,...describe(steps)};
      }catch(e){
        const error=Error('任务 '+(i+1)+' · '+e.message.replace(/^第 1 条 · /,''));
        error.row=i;throw error;
      }
    });
  }
  const failure={fault:'关节反馈超时',collision:'托架干涉',contact:'接触校验失败',stopped:'已接管'};
  class Runner{
    constructor(t){
      this.t=t;this.status='idle';this.goals=[];this.index=0;this.history=[];this.message='';
    }
    get current(){return this.goals[this.index]}
    get state(){return this.status==='running'&&this.t.center.paused?'paused':this.status}
    get live(){return this.status==='running'||this.status==='confirm'}
    get resumable(){return ['blocked','interrupted'].includes(this.status)}
    record(event,note=''){
      const t=this.t;
      this.history.push({number:this.index+1,goal:this.current,event,note,
        position:{...t.position},parts:t.parts.map(p=>({...p})),...(this.plan?{...this.plan,seconds:+t.time.toFixed(4)}:{})});
    }
    start(list,resume=false){
      const t=this.t;
      if(this.live||t.active||t.center.moving)throw Error('请先停止当前动作');
      if(resume&&(!this.resumable||this.inventory!==t.parts))throw Error('场景已更换，请重新开始');
      if(resume&&Array.isArray(list)&&this.index+list.length>limit)throw Error('最多 '+limit+' 项任务');
      const goals=preview(t,list).map(p=>p.goal);
      if(!resume){this.index=0;this.history=[]}
      this.goals=this.goals.slice(0,this.index).concat(goals);
      this.inventory=t.parts;this.dispatch();
    }
    block(reason){
      this.status='blocked';this.message=reason+'，请检查后接管或修改任务';
      this.record('blocked',reason);
    }
    dispatch(alternate=null,retry=false){
      const g=this.current,t=this.t;
      this.plan=null;this.message='';this.retried=retry;
      if(!g){this.status='done';this.message='全部任务已完成';return}
      if(g.kind==='check'){
        this.status='confirm';this.message='等待人工确认';this.record('waiting');return;
      }
      try{
        const choice=alternate==null?decision(g,t,this.goals.slice(this.index+1)):
          {selected:alternate,reason:'接触失败，改用'+H.hands[alternate]};
        const text=command(g,t,choice.selected);
        t.start(text,true);
        this.steps=t.steps;this.plan={text,...choice,...describe(t.steps),retry};
        this.status='running';this.record(retry?'retry':'start');
      }catch(e){this.block(e.message)}
    }
    confirm(){
      if(this.status!=='confirm')throw Error('当前没有待确认项');
      if(this.t.active||this.t.center.moving||this.inventory!==this.t.parts||!this.t.world)
        throw Error('当前场景或动作已变化，请重新检查');
      preview(this.t,this.goals.slice(this.index));
      this.record('confirmed');this.index++;this.dispatch();
    }
    interrupt(reason='人工接管'){
      if(!this.live)return;
      if(this.status==='running'&&this.t.steps===this.steps&&this.t.active)this.t.stop();
      this.status='interrupted';this.message=reason+' · 可编辑剩余任务';
      this.record('interrupted',reason);
    }
    // Called after terminal ticks, never while a command is still in progress.
    settle(){
      const t=this.t;
      if(this.status!=='running')return;
      if(this.steps!==t.steps||this.inventory!==t.parts||!t.world||t.status==='stopped'){
        this.interrupt('执行被接管');return;
      }
      if(t.active)return;
      if(t.status==='contact'&&!this.retried){
        const a=t.current.handling;
        this.record('contact','重新计算站位与接触点');
        this.dispatch(a?.event==='pick'?1-a.hand:null,true);
        return;
      }
      if(t.status!=='done'){this.block(failure[t.status]||'动作中断');return}
      if(!achieved(this.current,t)||t.center.moving||t.feedback.some(f=>f.error!==0)){
        this.block('目标状态未通过验收');return;
      }
      this.record('verified');this.index++;this.dispatch();
    }
    report(){
      return {format:'librobot-mission-1',simulated:true,state:this.state,completed:this.index,
        goals:this.goals.slice(),message:this.message,history:this.history.slice()};
    }
  }
  const api={Runner,preview,choices,goal,title,types,limit};
  if(typeof module==='object')module.exports=api;else root.Mission=api;
})(globalThis);
