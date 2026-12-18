'use strict';
const PoseUI=(()=>{
  const by=id=>document.getElementById(id);
  const canvas=by('skeleton'),g=canvas.getContext('2d'),colors=['#60d7ff','#ffac50'];
  const fields=[...document.querySelectorAll('#bindings input')];
  let cancelLoad=null,page=0,worker=null,track=null,busy=false,last=-1,issue='',pendingSegment=0;
  function clear(){g.clearRect(0,0,canvas.width,canvas.height)}
  function halt(){
    cancelLoad?.();cancelLoad=null;
    worker?.terminate();worker=null;busy=false;clear();
  }
  function reset(){
    halt();page=0;track=null;last=-1;issue='';
    by('interactions').hidden=true;
    by('poseState').textContent=by('track').checked?'等待开始':'本机识别 · 可选';
  }
  function labels(){return fields.map((f,i)=>f.value.trim()||names[i])}
  function render(body=null,index=track.frames.length-1){
    if(canvas.width!==view.width||canvas.height!==view.height){canvas.width=view.width;canvas.height=view.height}
    clear();
    const w=canvas.width,h=canvas.height,scale=Math.max(1,w/720);
    g.lineCap='round';g.lineJoin='round';
    function line(a,b,color,width=2){
      if(!a||!b)return;
      g.beginPath();g.moveTo(a[0]*w,a[1]*h);g.lineTo(b[0]*w,b[1]*h);
      g.strokeStyle='#091728bb';g.lineWidth=(width+2)*scale;g.stroke();
      g.strokeStyle=color;g.lineWidth=width*scale;g.stroke();
    }
    if(body){
      for(const [a,b] of [[0,1],[6,7],[0,6],[1,7],[6,8],[7,9],[8,10],[9,11],[0,2],[1,3],[2,4],[3,5]])
        line(body[a],body[b],a<6&&b>=2&&b<6?colors[a%2]:'#dbecff');
      for(const p of body)if(p){
        g.beginPath();g.arc(p[0]*w,p[1]*h,3*scale,0,2*Math.PI);g.fillStyle='#fff';g.fill();
      }
    }
    const f=track.frames[index];
    if(!f)return;
    f.wrists.forEach((p,i)=>{
      if(!p)return;
      for(let k=index;k>0;k--){
        const a=track.frames[k],b=track.frames[k-1];
        if(a.cut||!b.wrists[i]||f.time-b.time>2.4)break;
        g.globalAlpha=1-(f.time-b.time)/2.6;line(a.wrists[i],b.wrists[i],colors[i],3);
      }
      g.globalAlpha=1;
      const x=p[0]*w,y=p[1]*h;
      g.beginPath();g.arc(x,y,9*scale,0,Math.PI*2);g.fillStyle=colors[i];g.fill();
      g.strokeStyle='#0d1d29';g.lineWidth=2*scale;g.stroke();
      g.fillStyle='#0d1d29';g.font='bold '+12*scale+'px Arial';g.textAlign='center';g.textBaseline='middle';
      g.fillText(i?'R':'L',x,y+scale);
    });
  }
  function seek(t){
    clear();if(!track||active())return;
    const frames=track.frames;
    let lo=0,hi=frames.length;
    while(lo<hi){const m=(lo+hi)>>1;if(frames[m].time<=t+.001)lo=m+1;else hi=m}
    if(lo&&t-frames[lo-1].time<.3)render(null,lo-1);
  }
  function update(){
    if(!track)return;
    const n=track.frames.length,items=track.visits;
    by('quality').replaceChildren(...track.seen.map((v,i)=>{
      const s=document.createElement('span');
      s.textContent=(i?'R 右腕':'L 左腕')+'  '+(n?Math.round(100*v/n)+'%':'—')+' 可见';return s;
    }));
    by('qualityNote').textContent=issue||('已分析 '+n+' 帧 · 多人跳过 '+track.multi+' 帧 · '+items.length+' 次进区，排除 '+items.filter(v=>v.enabled===false).length+' 次'+
      (n>5&&!track.seen.some(Boolean)?'。未见清晰手腕，请检查构图。':''));
    const rows=by('visits');rows.replaceChildren();
    const pages=Math.ceil(items.length/60),end=items.length-page*60;
    by('visitPages').hidden=pages<2||active();
    by('pageNum').textContent=(page+1)+' / '+pages;
    by('older').disabled=page>=pages-1;by('newer').disabled=!page;
    for(const v of items.slice(Math.max(0,end-60),end).reverse()){
      const row=rows.insertRow(),name=track.labels[v.region];
      const check=document.createElement('input');check.type='checkbox';
      check.setAttribute('aria-label','计入 '+sec(v.start)+' 的进区记录');
      check.disabled=active();check.checked=v.enabled!==false;
      check.onchange=()=>{v.enabled=check.checked;dirty=true;update()};
      row.insertCell().append(check);row.style.opacity=check.checked?1:.5;
      for(const value of [v.hand?'右腕':'左腕',names[v.region]+(name!==names[v.region]?' / '+name:''),sec(v.start),sec(v.end),sec(v.end-v.start)])
        row.insertCell().textContent=value;
      row.cells[1].style.color=colors[v.hand];
      if(mode==='file'&&!active()){
        const b=document.createElement('button');b.textContent=sec(v.start);
        b.onclick=()=>{video.currentTime=v.start;view.scrollIntoView({block:'center'})};
        row.cells[3].replaceChildren(b);
      }
    }
    by('wristCSV').disabled=!items.length;
  }
  function fail(){
    halt();issue='模型未能运行，已停止骨架采样。请使用新版桌面程序或本机站点。区域分析继续。';
    by('poseState').textContent='骨架不可用';update();
  }
  function enable(boxes){
    if(!by('track').checked)return;
    track=new Wrist.Track(boxes,labels(),mode==='demo');
    by('interactions').hidden=false;by('method').textContent=track.demo?'示例 · 预设轨迹':'本机模型 · 腕部估计';
    update();
    if(track.demo){by('poseState').textContent='示例轨迹';return}
    by('poseState').textContent='加载本机模型…';
    return new Promise(resolve=>{
      let timer,current;
      cancelLoad=()=>{clearTimeout(timer);resolve()};
      function abort(){if(current&&worker!==current)return;fail();resolve()}
      try{
        current=worker=new Worker('pose-worker.js');
        timer=setTimeout(abort,15000);
        current.onerror=abort;
        current.onmessage=({data})=>{
          if(worker!==current)return;
          if(data.error){abort();return}
          if(data.ready){
            clearTimeout(timer);cancelLoad=null;by('poseState').textContent='模型就绪';resolve();return;
          }
          busy=false;
          if(pendingSegment!==session.segment)return;
          track.sample(data.time,pendingSegment,data.body,data.count);
          if(status==='run'||mode==='file')render(data.body);
          by('poseState').textContent=data.count>1?'多人 · 跳过':data.count?'检测到单人':'等待单人入镜';
        };
        current.postMessage({});
      }catch{abort()}
    });
  }
  function feed(t,segment){
    if(!track||issue||busy||t-last<.19)return;
    last=t;
    if(track.demo){
      const body=Wrist.demo(t);
      track.sample(t,segment,body,1);render(body);return;
    }
    if(!worker)return;
    const current=worker;
    busy=true;pendingSegment=segment;
    const width=Math.min(view.width,720);
    createImageBitmap(view,{resizeWidth:width,resizeHeight:Math.round(width*view.height/view.width)}).then(image=>{
      if(current===worker)current.postMessage({image,time:t},[image]);
      else image.close();
    }).catch(()=>{if(worker===current)fail()});
  }
  function finish(){
    if(!track)return;
    if(mode==='camera'||cancelLoad)halt();else{worker?.terminate();worker=null}
    by('poseState').textContent=issue?'骨架不可用':'已结束';update();
  }
  by('older').onclick=()=>{page++;update()};
  by('newer').onclick=()=>{page--;update()};
  by('wristCSV').onclick=()=>save('wrist-visits.csv',track.csv(),'text/csv;charset=utf-8');
  by('track').onchange=()=>{by('poseState').textContent=by('track').checked?'下次分析启用':'下次分析关闭'};
  return {enable,reset,finish,clear,update,seek,feed,fields,labels,halt,
    report:()=>track?{...track.report(by('savePoints').checked),interrupted:!!issue}:undefined};
})();
