/* Single and paired grip, level workpiece transport in the miniature workshop. All lengths in m. */
(function(root){
  'use strict';
  const R=typeof module==='object'?require('./model'):root.Robot;
  const G=typeof module==='object'?require('./gait'):root.Gait;
  const K=typeof module==='object'?require('./kinematics'):root.Kinematics;
  const rig=new K.Rig(),deg=180/Math.PI,handle=.18,passSpan=.14;
  const hands=['右手','左手','双手'];
  const midpoint=grips=>grips[0].map((v,i)=>(v+grips[1][i])/2);
  function paired(point,yaw){
    const [dx,dz]=G.rotate(.233,0,yaw);
    return [-1,1].map(s=>[point[0]+s*dx,point[1],point[2]+s*dz]);
  }
  function stations(layout){
    const list=[];
    for(const o of layout.obstacles){
      if(o.kind!==1&&o.kind!==2)continue;
      const bench=o.kind===1;
      if(bench&&(o.w<.75||o.d<.36))continue;
      list.push({name:o.name,type:bench?'bench':'bin',point:[o.x+(bench ? .075*o.w:0),handle+(bench ? .905:.667),o.z+o.d/2-.08]});
    }
    for(const [id,[x,z]] of Object.entries(layout.stops))list.push({name:id+'区',type:'floor',point:[x,handle,z]});
    return list;
  }
  function initial(layout){
    const all=stations(layout),benches=all.filter(s=>s.type==='bench');
    const spots=benches.length?benches:all.filter(s=>s.type==='bin').slice(0,1);
    return spots.map((s,i)=>({name:'蓝件'+(i?i+1:''),at:s.name,hand:null}));
  }
  function payload(hand){return hand==null?null:{hand,massKg:hand===2 ? 1 : .25,belowGrip:.115}}
  function held(parts){return parts.find(p=>p.hand!=null)}
  function locations(parts,layout,frame){
    const all=stations(layout);
    return parts.map(p=>({...p,point:p.hand===2?midpoint(frame.grips):p.hand!=null?frame.grips[p.hand]:all.find(s=>s.name===p.at).point}));
  }
  function navigation(layout,parts){
    const floor=stations(layout).filter(s=>s.type==='floor'&&parts.some(p=>p.at===s.name));
    if(!floor.length)return layout;
    return layout.create(layout.layout,[],floor.map(s=>({name:s.name+'工件',x:s.point[0],z:s.point[2],w:.12,d:.12})));
  }
  const arm=(i,forward,elbow)=>({[5+3*i]:0,[6+3*i]:elbow,[7+3*i]:0,[21+i]:forward,[23+i]:0,[27+i]:0});
  function carry(i){return i==null?{}:i===2?{...carry(0),...carry(1)}:arm(i,0,123)}
  const neutral=Object.fromEntries(R.axes.slice(1).map(n=>[n.id,n.home]));
  function reach(station,pose,i,lift=0){
    if(i===2){
      const targets=paired(station.point,pose.yaw);
      const req=reach({...station,point:targets[0]},pose,0,lift);
      const left=reach({...station,point:targets[1]},pose,1,lift);
      for(const key of Object.keys(carry(1)))req[key]=left[key];
      const frame=rig.solve(Object.assign(R.neutral.slice(),req),pose,payload(2));
      if(frame.margin<=0)throw Error('双手负载超出支撑范围');
      return req;
    }
    const [hip,knee,waist]=station.type==='floor'?[84,119,65]:station.type==='bin'?[23,46,0]:[0,0,0];
    const req={...neutral,11:6+hip,14:6+hip,12:knee,15:knee,13:hip-knee,16:hip-knee,20:waist};
    if(waist)Object.assign(req,{[5+3*(1-i)]:32,[22-i]:32});
    const shoulder=rig.solve(Object.assign(R.neutral.slice(),req),pose).points[5+i*3];
    const [x,y,z]=station.point;
    const [lateral,forward]=G.rotate(x-shoulder[0],z-shoulder[2],-pose.yaw);
    const down=shoulder[1]-y-lift;
    // The wrist stays straight. The grip point is 125 mm beyond the wrist joint.
    const a=.302,b=.278+.125,cos=(forward**2+down**2-a*a-b*b)/(2*a*b);
    if(Math.abs(lateral)>.00001||forward<0||Math.abs(cos)>1)throw Error('目标超出手臂可达范围');
    const elbow=Math.acos(cos),flex=Math.atan2(forward,down)-Math.atan2(b*Math.sin(elbow),a+b*Math.cos(elbow));
    Object.assign(req,arm(i,waist+flex*deg,elbow*deg));
    R.processTargets(req);
    const frame=rig.solve(Object.assign(R.neutral.slice(),req),pose);
    const [gx,gy,gz]=frame.grips[i];
    if(Math.hypot(gx-x,gy-y-lift,gz-z)>1e-5||!(frame.margin>0))throw Error('抓取位置或姿态不满足条件');
    return req;
  }
  // Offset the stance so the shoulder, elbow and target lie in one vertical plane.
  function candidates(nav,start,station,hand){
    const result=[];
    for(const yaw of station.type==='floor'?[0,90,-90,180]:[180]){
      const [dx,dz]=G.rotate(hand===2?0:hand ? .233:-.233,station.type==='floor' ? .53:.55,yaw);
      const pose={x:station.point[0]-dx,z:station.point[2]-dz,yaw};
      if(nav.blocked([pose.x,pose.z]))continue;
      let path;
      try{path=nav.route([start.x,start.z],[pose.x,pose.z])}catch{continue}
      const cost=path.slice(1).reduce((sum,p,j)=>sum+Math.hypot(p[0]-path[j][0],p[1]-path[j][1]),0);
      result.push({pose,station,cost});
    }
    return result;
  }
  function parse(s){
    const pass=/^(?:交给|换到)(左手|右手)$/.exec(s);
    if(pass)return {pass:hands.indexOf(pass[1])};
    const pick=/^(左手|右手|双手)?(?:抓取|拿起)(蓝件\d*)$/.exec(s);
    const place=/^(?:放到|放置到|放至|放置在)(.+)$/.exec(s);
    const both=/^(左手|右手|双手)?(?:搬运|把|将)(蓝件\d*)(?:放到|搬到|送到|到|至)(.+)$/.exec(s);
    if(pick||both)return {name:(pick||both)[2],hand:hands.indexOf((pick||both)[1]),dest:both?.[3]};
    return place?{dest:place[1]}:null;
  }
  // Rank the feasible pickup/drop stance pairs without moving inventory.
  function routes(layout,parts,start,part,src,dest,selected=-1){
    const nav=navigation(layout,parts);
    const free=navigation(layout,parts.filter(p=>p!==part));
    const options=[];
    for(const hand of selected>=0?[selected]:[0,1]){
      if(hand===2){
        for(const s of [src,dest])if(s?.type==='bin'&&layout.obstacles.find(o=>o.name===s.name).w<.56)
          throw Error('箱面宽度不足 56 cm，无法使用双手托架');
      }
      const from=src?candidates(nav,start,src,hand):[{pose:start,cost:0}];
      for(const pickup of from){
        const to=dest?candidates(free,pickup.pose,dest,hand):[null];
        for(const drop of to)options.push({hand,pickup,drop,cost:pickup.cost+(drop?.cost||0)});
      }
    }
    return {nav,free,options:options.sort((a,b)=>a.cost-b.cost)};
  }
  function sequence(job,layout,parts,start){
    const load=held(parts);
    if(job.name&&load)throw Error('已持有'+load.name+'，请先放置');
    const part=job.name?parts.find(p=>p.name===job.name):load;
    if(!part)throw Error(job.name?'场景中没有该工件':'当前未持有工件');
    if(job.pass!=null){
      if(part.hand===2)throw Error('双手托架需要先放置');
      if(part.hand===job.pass)throw Error('该手已经持有工件');
      const from=part.hand,hand=job.pass;
      // Roll each wrist away from the opposite thumb. The contact points
      // remain inside the 160 mm cross-grip during the transfer.
      const twist=-Math.asin((.233-passSpan/2)/(.403*Math.sin(102/deg)))*deg;
      const contact={...neutral,...arm(0,0,102),...arm(1,0,102),23:twist,24:twist,27:-20,28:-20};
      const grips=rig.solve(Object.assign(R.neutral.slice(),contact),start).grips;
      const detail={hand,from,name:part.name,grips};
      part.hand=hand;
      return {end:start,steps:[
        {title:'双臂准备',request:{...neutral,...carry(2)}},
        {title:'胸前对接',request:contact,handling:detail},
        {title:'交给'+hands[hand],request:contact,handling:{...detail,event:'pass'}},
        {title:'分开双手',request:{...neutral,...carry(2)}},
        {title:hands[hand]+'持件站稳',request:{...neutral,...carry(hand)}}
      ]};
    }
    const all=stations(layout),src=all.find(s=>s.name===part.at);
    const dest=all.find(s=>s.name===job.dest?.toUpperCase());
    if(job.dest&&!dest)throw Error('请选择可用的工作台、周转箱或目标区');
    if(dest&&parts.some(p=>p.at===dest.name))throw Error(dest.name+' 已有工件');
    const {nav,free,options}=routes(layout,parts,start,part,src,dest,load?.hand??job.hand);
    const choice=options[0];
    if(!choice)throw Error('没有可达的操作站位，请更换手或调整场景');
    const {hand,pickup,drop}=choice,steps=[];
    let pos=start;
    function visit(target,taking){
      const {pose,station}=target;
      const move=(taking?nav:free).navigate(pos,pose);
      pos=move.end;
      steps.push({move,hand:taking?null:hand});
      const contact=reach(station,pos,hand),above=reach(station,pos,hand,.115);
      const detail={name:part.name,hand,at:station.name,point:station.point,yaw:pos.yaw};
      const add=(title,request,event)=>steps.push({title,request,handling:{...detail,event}});
      if(taking)add('屈肘抬手',{...neutral,...carry(hand)});
      add(taking?'伸手预备':'对准放置点',above);
      add(taking?'对准提手':'降下工件',contact);
      add(hands[hand]+(taking?'抓取':'放下')+part.name,contact,taking?'pick':'place');
      add(taking?'提起工件':'收回手掌',above);
      if(!taking)add('屈肘回收',{...neutral,...carry(hand)});
      add(taking?'持件站稳':'恢复站姿',{...neutral,...(taking?carry(hand):{})});
      part.at=taking?null:station.name;part.hand=taking?hand:null;
    }
    if(src)visit(pickup,true);
    if(drop)visit(drop,false);
    return {steps,end:pos};
  }
  function commit(parts,action,frame){
    const p=parts.find(p=>p.name===action.name),taking=action.event==='pick';
    if(!p)return false;
    const aligned=(point,h)=>frame.grips[h].every((v,i)=>Math.abs(v-point[i])<=.001);
    if(action.event==='pass'){
      if(p.hand!==action.from||!action.grips.every(aligned))return false;
      p.hand=action.hand;return true;
    }
    if(action.hand===2?!paired(action.point,action.yaw).every(aligned):!aligned(action.point,action.hand))return false;
    if(taking?(held(parts)||p.at!==action.at):(p.hand!==action.hand||parts.some(q=>q.at===action.at)))return false;
    p.at=taking?null:action.at;p.hand=taking?action.hand:null;
    return true;
  }
  // Conservative horizontal envelope of a level 560 × 140 mm carrier during walking.
  function collision(layout,grips){
    const [x,y,z]=midpoint(grips);
    const c=Math.abs(grips[1][0]-grips[0][0])/.466,s=Math.abs(grips[1][2]-grips[0][2])/.466;
    const w=c*.28+s*.07,d=s*.28+c*.07;
    if(Math.abs(x)+w>layout.halfX||Math.abs(z)+d>layout.halfZ)return '场地边界';
    return layout.obstacles.find(o=>y-handle<[1.67,.905,.667,.57,.85][o.kind]&&
      Math.abs(x-o.x)<w+o.w/2&&Math.abs(z-o.z)<d+o.d/2)?.name;
  }
  function checkPath(layout,gait,base){
    for(let k=0;k<=8;k++){
      const u=k/8,frame=rig.solve(G.at(gait,u),G.anchor(gait,base,u));
      const hit=collision(layout,frame.grips);
      if(hit)throw Error('双手托架可能碰到'+hit+'，请更换路径');
    }
  }
  const api={routes,checkPath,collision,initial,payload,hands,held,locations,navigation,stations,parse,sequence,carry,reach,commit,handle,passSpan};
  if(typeof module==='object')module.exports=api;else root.Handling=api;
})(globalThis);
