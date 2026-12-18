/* Coordinates use the input image, not the mirrored view of the operator. */
(function(root){
  'use strict';
  const round=n=>Math.round(n*1000)/1000;
  const inside=([x,y],r)=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h;
  const gap=.55;
  class Track{
    constructor(boxes,labels,demo=false){
      this.boxes=boxes;this.labels=labels;this.demo=demo;
      this.frames=[];this.visits=[];this.seen=[0,0];this.multi=0;
      this.slots=Array.from({length:6},()=>({}));
    }
    sample(time,segment,body,count){
      const prev=this.frames.at(-1);
      if(prev&&time<=prev.time)return;
      const cut=!prev||segment!==prev.segment||time-prev.time>gap;
      if(count>1)this.multi++;
      const wrists=[4,5].map(i=>count===1?body?.[i]??null:null);
      const frame={time,segment,wrists,cut};
      this.frames.push(frame);
      wrists.forEach((p,hand)=>{
        if(p)this.seen[hand]++;
        this.boxes.forEach((box,region)=>{
          const i=3*hand+region;
          if(cut||!p)this.slots[i]={};
          const slot=this.slots[i];
          if(!p)return;
          if(!inside(p,box)){
            slot.start=null;
            // Require two good samples outside before counting a new visit.
            if(slot.out)this.slots[i]={};
            else slot.out=true;
            return;
          }
          slot.out=false;
          if(slot.visit)slot.visit.end=time;
          else if(slot.start!=null){
            slot.visit={hand,region,segment,start:slot.start,end:time};
            this.visits.push(slot.visit);
          }else slot.start=time;
        });
      });
    }
    report(includePoints=false){
      const data={method:this.demo?'synthetic':'pose-lite-v1',labels:this.labels,frames:this.frames.length,
        seen:[...this.seen],multiple:this.multi,visits:this.visits.map(v=>({...v,start:round(v.start),end:round(v.end)}))};
      if(includePoints)data.wrists=this.frames.map(f=>[round(f.time),f.segment,...f.wrists.map(p=>p&&p.map(round))]);
      return data;
    }
    csv(){
      const rows=[['来源','计入','手别','观察区','关联物料或位置','段号','开始秒','结束秒','观察时长秒']];
      for(const v of this.visits)rows.push([this.demo?'示例':'模型估计',v.enabled===false?'否':'是',v.hand?'右手':'左手',['左区','右区','出料区'][v.region],
        this.labels[v.region],v.segment+1,round(v.start),round(v.end),round(v.end-v.start)]);
      const cell=s=>'"'+String(s).replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"';
      return '\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n');
    }
  }
  // Deterministic input for the animation. Real video always uses the worker.
  function demo(t){
    const arms=[0,1].map(i=>{
      const u=t%4-(i ? .88 : .42);
      const amount=Math.max(0,Math.min(1,(u+.28)/.48,(1.85-u)/.48));
      const sign=i?1:-1;
      return [[.5+sign*.105,.06],[.5+sign*(.18+amount*.08),.17+amount*.025],
        [.5+sign*(.14+.17*amount),.14+.325*amount]];
    });
    return [0,1,2].flatMap(j=>arms.map(a=>a[j]));
  }
  function compare(report,plan){
    const fail=()=>{throw Error('记录内容无效，请重新导出现场分析 JSON')};
    if(report?.format!=='librobot-observation-1'||report.unit!=='s'||!['file','camera','demo'].includes(report.source)||
      !Array.isArray(report.cycles)||!Number.isFinite(report.total?.seconds)||report.total.seconds<=0)fail();
    if(report.referenceJob&&report.referenceJob!==plan.name||report.referenceRevision&&report.referenceRevision!==plan.revision)
      throw Error('作业名称或版次不符，请打开对应的原作业');
    if(report.standard!=null&&(!Number.isFinite(report.standard)||Math.abs(plan.duration-report.standard)>.00051))
      throw Error('记录中的标准周期与当前原作业不同，请核对版本及单位');
    if(!report.cycles.length)throw Error('至少需要两个同段标记形成一个周期');
    let last=0,total=0;
    const values=report.cycles.map(({start,end,seconds})=>{
      if(![start,end,seconds].every(Number.isFinite)||seconds<=0||start<last||Math.abs(end-start-seconds)>.0011)fail();
      total+=seconds;last=end;return seconds;
    }).sort((a,b)=>a-b);
    if(total>report.total.seconds+.0011*values.length)fail();
    const n=values.length;
    const result={source:report.source,linked:!!(report.referenceJob&&report.referenceRevision),cycles:n,
      mean:round(total/n),median:round((values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2),
      min:values[0],max:values.at(-1),standard:plan.duration,delta:round(total/n-plan.duration)};
    const p=report.pose;
    if(p){
      if(p.method!==(report.source==='demo'?'synthetic':'pose-lite-v1')||
        !Number.isInteger(p.frames)||p.frames<0||!Array.isArray(p.labels)||p.labels.length!==3||
        !p.labels.every(s=>typeof s==='string'&&s.length<=32)||!Array.isArray(p.visits)||
        !Array.isArray(p.seen)||p.seen.length!==2||p.seen.some(k=>!Number.isInteger(k)||k<0||k>p.frames))fail();
      const zones=(plan.design||plan.plan?.design)?.zones||[];
      const areas=p.labels.map(label=>{
        const z=zones.find(z=>z.id===label);
        return {label,entries:[0,0],seconds:[0,0],...(z?{zone:z.name,code:z.code}: {})};
      });
      const ends=Array(6).fill(0);
      let excluded=0;
      for(const {hand,region,start,end,enabled=true} of p.visits){
        const key=hand*3+region;
        if(![0,1].includes(hand)||![0,1,2].includes(region)||![start,end].every(Number.isFinite)||
          start<ends[key]||end<=start)fail();
        const a=areas[region];ends[key]=end;
        if(typeof enabled!=='boolean')fail();
        if(!enabled){excluded++;continue}
        a.entries[hand]++;a.seconds[hand]=round(a.seconds[hand]+end-start);
        if(a.seconds[hand]>report.total.seconds+.0011*a.entries[hand]||a.entries[hand]*2>p.seen[hand])fail();
      }
      result.pose={frames:p.frames,seen:p.seen,areas,excluded,interrupted:p.interrupted===true};
    }
    return result;
  }
  const api={Track,demo,compare,gap};
  if(typeof module==='object')module.exports=api;else root.Wrist=api;
})(globalThis);
