/* Translate reviewed wrist visits to a constrained, editable simulation plan. */
(function(root){
  'use strict';
  const dep=(name,file)=>typeof module==='object'?require(file):root[name];
  const H=dep('Handling','./handling'),T=dep('BodyControl','./terminal'),W=dep('Wrist','./wrist'),O=dep('Observe','./observe');
  const actions={review:'待判断',pick:'抓取',pass:'交接给',place:'放置',hold:'保持',skip:'跳过'};
  // Observation hand order is left, right. Terminal hand IDs use the reverse order.
  const hands=['左手','右手','双手'];
  const round=v=>Math.round(v*1000)/1000;
  const text=(v,n=64)=>typeof v==='string'&&v.length<=n;
  const time=v=>Number.isFinite(v)&&v>=0&&v<1e8;
  const integer=v=>Number.isInteger(v)&&v>=0&&v<1e8;
  const ok=(v,msg='文件格式或数值无效')=>{if(!v)throw Error(msg)};
  const overlap=(a,b)=>Math.min(a.end,b.end)-Math.max(a.start,b.start);
  function parse(report){
    ok(report?.format==='librobot-observation-1'&&report.unit==='s'&&['demo','file','camera'].includes(report.source),'请选择现场记录或示教草案 JSON');
    const p=report.pose;
    ok(p&&Array.isArray(p.visits)&&p.visits.length,'未找到进区事件，请启用骨架与双腕轨迹并完成进区');
    ok(p.method===(report.source==='demo'?'synthetic':'pose-lite-v1')&&Array.isArray(p.labels)&&p.labels.length===3&&p.labels.every(s=>text(s,32)));
    const name=report.referenceJob||'',revision=report.referenceRevision||'';
    ok(text(name)&&text(revision,24));
    const regions=O.validate(report.regions);
    const visits=[],ends=Array(6).fill(-1);
    let excluded=0;
    for(const v of p.visits){
      const {hand,region,segment,start,end,enabled=true}=v;
      ok([0,1].includes(hand)&&[0,1,2].includes(region)&&integer(segment)&&time(start)&&time(end)&&end>start&&typeof enabled==='boolean','进区时间、段号或手别无效');
      if(!enabled){excluded++;continue}
      visits.push({hand,region,segment,start,end});
    }
    ok(visits.length,'所有进区均已排除，请重新复核');
    visits.sort((a,b)=>a.start-b.start||a.hand-b.hand||a.region-b.region);
    let prev,latest=0;
    for(const v of visits){
      const key=v.hand*3+v.region;
      ok(v.start>=ends[key]&&(!prev||v.segment===prev.segment||v.segment>prev.segment&&v.start>=latest),'进区记录重叠或采样段错序');
      ends[key]=v.end;latest=Math.max(latest,v.end);prev=v;
    }
    const wrists=p.wrists??[];
    ok(Array.isArray(wrists));
    let last=-1;
    for(const f of wrists){
      ok(Array.isArray(f)&&f.length===4&&time(f[0])&&f[0]>last&&integer(f[1])&&f.slice(2).every(q=>q===null||Array.isArray(q)&&q.length===2&&q.every(x=>Number.isFinite(x)&&x>=0&&x<=1)),'双腕坐标或时间轴无效');
      last=f[0];
    }
    const cycles=report.cycles??[];
    ok(Array.isArray(cycles));last=-1;
    for(const c of cycles){ok(time(c.start)&&time(c.end)&&c.end>c.start&&c.start>=last,'周期边界无效');last=c.end}
    return {source:report.source,name,revision,regions,labels:[...p.labels],visits,excluded,wrists,cycles,interrupted:p.interrupted===true};
  }
  function windows(data){
    const list=[],groups=new Map();
    for(const v of data.visits){
      if(!groups.has(v.segment))groups.set(v.segment,[]);
      groups.get(v.segment).push(v);
    }
    function add(title,visits){
      for(let i=0;i<visits.length;i+=32){
        list.push({title:title+(visits.length>32?' · 第 '+(i/32+1)+' 组':''),visits:visits.slice(i,i+32)});
      }
    }
    for(const [segment,items] of groups)add('采样段 '+(segment+1),items);
    let j=0;
    data.cycles.forEach(({start,end},i)=>{
      const events=[];
      while(j<data.visits.length&&data.visits[j].start<end){
        const v=data.visits[j++];
        if(v.start>=start&&v.end<=end)events.push(v);
      }
      if(events.length&&events.every(v=>v.segment===events[0].segment))add('完整周期 '+(i+1),events);
    });
    return list;
  }
  function clip(data,window){
    const {visits,title}=window,segment=visits[0].segment;
    const start=visits[0].start,end=Math.max(...visits.map(v=>v.end));
    const wrists=data.wrists.filter(([t,s])=>s===segment&&t>=start&&t<=end);
    return {...data,cycles:[],title,visits,start,end,segment,wrists};
  }
  function suggest(c){
    const events=c.visits,used=new Set(),rows=[];
    let holding=null,at=null;
    for(let i=0;i<events.length;i++){
      if(used.has(i))continue;
      const a=events[i],matches=[];
      events.forEach((b,j)=>{if(i!==j&&overlap(a,b)>0)matches.push(j)});
      const b=events[matches[0]];
      const pair=matches.length===1&&b.region===a.region&&b.hand!==a.hand&&overlap(a,b)>=.1-1e-6&&
        events.every((v,k)=>k===i||k===matches[0]||overlap(v,b)<=0);
      const refs=[i];
      if(pair){used.add(matches[0]);refs.push(matches[0])}
      let hand=pair?2:a.hand,action='review';
      if(!matches.length||pair){
        if(holding===null){action='pick';holding=hand;at=a.region}
        else if(pair&&holding!==2){action='pass';hand=1-holding;holding=hand}
        else if(hand===holding&&at!==a.region){action='place';holding=null;at=null}
      }
      rows.push({refs,action,hand,region:a.region,seconds:round(a.end-a.start)});
    }
    return rows;
  }
  function draft(c,stations){
    return {clip:c,mapping:c.labels.map(label=>stations.includes(label)?label:''),rows:suggest(c)};
  }
  function save(d,includeWrists=false){
    const {clip:c,mapping,rows}=d;
    return {format:'librobot-teaching-1',mapping:[...mapping],rows:structuredClone(rows),
      evidence:{format:'librobot-observation-1',unit:'s',source:c.source,referenceJob:c.name,referenceRevision:c.revision,
        regions:c.regions,pose:{method:c.source==='demo'?'synthetic':'pose-lite-v1',labels:c.labels,visits:c.visits,interrupted:c.interrupted,...(includeWrists?{wrists:c.wrists}:{})}}};
  }
  function restore(doc){
    ok(doc?.format==='librobot-teaching-1');
    const data=parse(doc.evidence),list=windows(data);
    ok(list.length===1&&data.visits.length<=32,'草案需来自同一采样段，最多 32 条进区记录');
    const c=clip(data,list[0]);
    ok(Array.isArray(doc.mapping)&&doc.mapping.length===3&&doc.mapping.every(v=>text(v,40)));
    ok(Array.isArray(doc.rows)&&doc.rows.length<=32);
    const seen=new Set();
    const rows=doc.rows.map(({refs,action,region,hand,seconds})=>{
      ok(typeof action==='string'&&Object.hasOwn(actions,action)&&[0,1,2].includes(region)&&[0,1,2].includes(hand)&&time(seconds)&&Array.isArray(refs)&&refs.length<=2,'草案动作或参数无效');
      for(const k of refs){ok(integer(k)&&k<c.visits.length&&!seen.has(k),'重复或缺失的进区引用');seen.add(k)}
      return {refs,action,hand,region,seconds};
    });
    return {clip:c,rows,mapping:[...doc.mapping]};
  }
  function commands(d,live){
    const parts=live.parts.map(p=>({...p})),allowed=H.stations(live.layout).map(s=>s.name);
    ok(!H.held(parts),'请先放下已持有的工件');
    const cmds=[],indices=[];
    for(const [i,r] of d.rows.entries()){
      const {hand,region,seconds,action}=r,place=d.mapping[region];
      const check=(v,s)=>ok(v,'第 '+(i+1)+' 步 · '+s);
      if(action==='skip')continue;
      check([0,1,2].includes(hand)&&[0,1,2].includes(region),'手别或观察区无效');
      if(action==='pick'||action==='place')check(allowed.includes(place),'请把观察区关联到当前场景的操作点');
      const held=H.held(parts);
      let cmd;
      if(action==='pick'){
        check(!held,'已经持件，先交接或放置');
        const part=parts.find(p=>p.at===place);
        check(part,place+' 没有可抓取的工件');
        cmd=hands[hand]+'抓取'+part.name;part.hand=hand===2?2:1-hand;part.at=null;
      }else if(action==='pass'){
        check(held&&held.hand!==2&&hand!==2&&held.hand===hand,'交接需从单手换到另一只手');
        cmd='交给'+hands[hand];held.hand=1-hand;
      }else if(action==='place'){
        check(held,'当前未持件');
        check(held.hand===(hand===2?2:1-hand),'放置手与持件手不符，请检查交接');
        check(!parts.some(p=>p.at===place),place+' 已被占用');
        cmd='放到'+place;held.at=place;held.hand=null;
      }else if(action==='hold'){
        check(Number.isFinite(seconds)&&seconds>=.1&&seconds<=30,'保持时间为 0.1 到 30 秒');
        cmd='保持'+round(seconds)+'秒';
      }else check(false,'有未判断的动作，请选择或跳过');
      cmds.push(cmd);indices.push(i);
    }
    ok(cmds.length&&cmds.length<=32,'请选择 1 至 32 个动作');
    ok(!H.held(parts),'结束时仍然持件，请补充放置步骤');
    return {text:cmds.join('，'),indices,parts};
  }
  const snapshot=t=>JSON.stringify([t.origin,t.center.actual,t.parts,t.layout.layout]);
  // Dry-run against a detached terminal. Never command or reset the visible robot.
  async function simulate(d,live,pause=()=>Promise.resolve()){
    ok(live.world&&!live.active&&!live.center.moving,'请先完成或停止当前仿真');
    const plan=commands(d,live),key=snapshot(live),t=new T.Terminal();
    t.world=true;t.layout=live.layout;t.parts=structuredClone(live.parts);
    t.origin=structuredClone(live.origin);t.center.actual=live.center.actual.slice();t.center.target=t.center.actual.slice();
    await pause(0);
    t.start(plan.text);
    const bad=t.steps.find(s=>s.balance.invalid||s.balance.minimum<=0);
    if(bad)throw Error('第 '+(plan.indices[bad.phrase]+1)+' 步 · 姿态支撑预检未通过');
    const durations=d.rows.map(()=>0);
    for(let n=0;t.active&&n<250000;n++){
      const i=plan.indices[t.current.phrase];
      t.tick(.04);durations[i]+=.04;
      if(n%700===699)await pause((t.index+1)/t.steps.length);
    }
    if(t.status!=='done'){
      const reason={contact:'掌心接触校验失败',collision:'托架与场景干涉',fault:'关节反馈超时',running:'超过试跑时长上限'};
      throw Error('第 '+(plan.indices[t.current.phrase]+1)+' 步 · '+(reason[t.status]||'试跑中断'));
    }
    ok(JSON.stringify(t.parts)===JSON.stringify(plan.parts),'工件最终位置与草案不符');
    return {key,text:plan.text,durations:durations.map(round),seconds:round(t.time),steps:t.steps.length,
      finalParts:t.parts.map(p=>({name:p.name,at:p.at})),indices:plan.indices};
  }
  function sample(){
    const regions=O.regions(),track=new W.Track(regions,['工作台','A区','交接位'],true);
    // Each wrist visits a different bin, with a shared interval over the middle zone.
    const knots=[[0,.32,.15,.68,.15],[.4,.2,.45,.68,.15],[1.2,.2,.45,.68,.15],
      [2.2,.45,.68,.55,.68],[3,.45,.68,.55,.68],[4,.32,.15,.80,.45],[5,.32,.15,.80,.45],[5.6,.32,.15,.68,.15]];
    for(let i=0;i<=28;i++){
      const t=i/5,j=Math.max(1,knots.findIndex(k=>k[0]>=t)),a=knots[j-1],b=knots[j];
      const q=a.map((v,k)=>round(v+(b[k]-v)*(t-a[0])/(b[0]-a[0])));
      track.sample(t,0,[null,null,null,null,q.slice(1,3),q.slice(3)],1);
    }
    return {format:'librobot-observation-1',unit:'s',source:'demo',referenceJob:'交接搬运示例',regions,pose:track.report(true)};
  }
  const api={hands,actions,parse,windows,clip,draft,suggest,save,restore,commands,snapshot,simulate,sample};
  if(typeof module==='object')module.exports=api;else root.Teaching=api;
})(globalThis);
