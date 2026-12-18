/* Fixed-view activity measurement. Time is in source seconds. No frames enter the report. */
(function(root){
  'use strict';
  const round=n=>Math.round(n*1000)/1000;
  const regions=()=>[
    {x:.08,y:.25,w:.22,h:.48},{x:.70,y:.25,w:.22,h:.48},{x:.39,y:.55,w:.22,h:.29}
  ];
  function validate(boxes){
    if(!Array.isArray(boxes)||boxes.length!==3)throw Error('需要三个区域');
    return boxes.map(({x,y,w,h})=>{
      if(![x,y,w,h].every(Number.isFinite)||x<0||y<0||w<.03||h<.03||x+w>1.000001||y+h>1.000001)throw Error('请在画面内框选至少 3% 宽高的区域');
      return {x,y,w,h};
    });
  }
  function difference(base,frame,width,box){
    const height=frame.length/(4*width);
    if(base.length!==frame.length||!Number.isInteger(height))throw Error('画幅变化，请重新采集');
    const x0=Math.floor(box.x*width),x1=Math.min(width,Math.ceil((box.x+box.w)*width));
    const y0=Math.floor(box.y*height),y1=Math.min(height,Math.ceil((box.y+box.h)*height));
    let n=0;
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const i=4*(y*width+x);
      if(Math.abs(base[i]-frame[i])+Math.abs(base[i+1]-frame[i+1])+Math.abs(base[i+2]-frame[i+2])>=105)n++;
    }
    return n/((x1-x0)*(y1-y0));
  }
  class Study{
    constructor(boxes,threshold=.12,trigger=2){
      if(!(threshold>=.02&&threshold<=.9)||![-1,0,1,2].includes(trigger))throw Error('请检查阈值和触发区');
      this.boxes=validate(boxes);this.threshold=threshold;this.trigger=trigger;
      this.markers=[];this.runs=[];this.scores=[0,0,0];this.events=[0,0,0];
      this.last=null;this.mask=0;this.segment=0;this.pending=[null,null,null];this.frames=0;
    }
    sample(t,scores){
      if(!Number.isFinite(t)||t<0||this.last!==null&&t<=this.last)return;
      if(scores.length!==3||!scores.every(n=>n>=0&&n<=1))throw Error('区域数据无效');
      const gap=this.last!==null&&(this.breakNext||t-this.last>.65);
      this.breakNext=false;
      if(gap){this.mask=0;this.pending.fill(null);this.segment++}
      if(this.last!==null&&!gap){
        const prev=this.runs.at(-1);
        if(prev&&prev.mask===this.mask&&prev.segment===this.segment)prev.end=t;
        else this.runs.push({start:this.last,end:t,mask:this.mask,segment:this.segment});
      }
      this.last=t;this.scores=scores;this.frames++;
      scores.forEach((q,i)=>{
        const bit=1<<i,on=!!(this.mask&bit),next=q>=(on ? .65 : 1)*this.threshold;
        if(on===next){this.pending[i]=null;return}
        if(this.pending[i]===null){this.pending[i]=t;return}
        if(t-this.pending[i]<.09)return;
        this.mask^=bit;this.pending[i]=null;
        if(next){this.events[i]++;if(i===this.trigger)this.mark(t,'区域触发',this.segment)}
      });
    }
    mark(t=this.last,source='人工',segment){
      if(!Number.isFinite(t)||this.last===null||t>this.last+.001||t<0)return false;
      segment??=Math.abs(t-this.last)<.001?this.segment:this.runs.find(r=>r.start<=t&&t<=r.end)?.segment;
      if(segment==null||this.markers.some(m=>Math.abs(m.time-t)<.075))return false;
      this.markers.push({time:t,source,segment,enabled:true});
      this.markers.sort((a,b)=>a.time-b.time);return true;
    }
    summary(standard=null){
      const totals=()=>({seconds:0,left:0,right:0,output:0,both:0,quiet:0});
      const accumulate=(s,dt,m)=>{
        s.seconds+=dt;
        if(m&1)s.left+=dt;if(m&2)s.right+=dt;if(m&4)s.output+=dt;
        if((m&3)===3)s.both+=dt;
        if(!m)s.quiet+=dt;
      };
      const clean=s=>Object.fromEntries(Object.entries(s).map(([k,v])=>[k,round(v)]));
      const total=totals(),cycles=[],points=this.markers.filter(m=>m.enabled);
      for(const r of this.runs)accumulate(total,r.end-r.start,r.mask);
      let j=0;
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i];
        if(a.segment!==b.segment)continue;
        const sum=totals();
        while(j<this.runs.length&&this.runs[j].end<=a.time)j++;
        for(let k=j;k<this.runs.length&&this.runs[k].start<b.time;k++){
          const r=this.runs[k];
          accumulate(sum,Math.min(r.end,b.time)-Math.max(r.start,a.time),r.mask);
        }
        cycles.push({start:round(a.time),end:round(b.time),...clean(sum),delta:standard?round(b.time-a.time-standard):null});
      }
      const mean=cycles.length?round(cycles.reduce((n,c)=>n+c.seconds,0)/cycles.length):null;
      return {total:clean(total),mean,standard,delta:standard&&mean!==null?round(mean-standard):null,cycles};
    }
    report(standard){
      return {format:'librobot-observation-1',unit:'s',regions:this.boxes,threshold:this.threshold,trigger:this.trigger,
        frames:this.frames,gaps:this.segment,events:[...this.events],markers:this.markers.map(m=>({...m,time:round(m.time)})),
        runs:this.runs.map(r=>({...r,start:round(r.start),end:round(r.end)})),...this.summary(standard)};
    }
  }
  function csv(report){
    const rows=[['候选周期','开始秒','结束秒','周期秒','左区变化秒','右区变化秒','出料区变化秒','左右重叠秒','三区静默秒','标准秒','偏差秒']];
    report.cycles.forEach((c,i)=>rows.push([i+1,c.start,c.end,c.seconds,c.left,c.right,c.output,c.both,c.quiet,report.standard,c.delta]));
    const t=report.total;
    rows.push(['全段有效采样','','',t.seconds,t.left,t.right,t.output,t.both,t.quiet,report.standard,'']);
    return '\ufeff'+rows.map(r=>r.join(',')).join('\r\n');
  }
  const api={Study,difference,regions,validate,csv};
  if(typeof module==='object')module.exports=api;else root.Observe=api;
})(globalThis);
