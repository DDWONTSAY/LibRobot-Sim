'use strict';
(function(){
  const dialog=$('layout'),stage=$('layoutStage'),overlay=$('overlay');
  const camera={yaw:.26,pitch:.66,zoom:1,edit:true,top:false};
  const names={x:'横向 X',z:'前向 Z',width:'宽度',depth:'深度',height:'高度',upper:'上臂',fore:'前臂'};
  const fields={},undo=[],redo=[];
  let draft,selected,viewport,dragState,notice='',version=0;
  const current=()=>draft.items[selected];
  const snapshot=()=>({config:structuredClone(draft),selected});
  const clearNotice=()=>{notice='';version++};
  const push=before=>{
    if(JSON.stringify(before.config)===JSON.stringify(draft))return;
    undo.push(before);if(undo.length>80)undo.shift();
    redo.length=0;
  };
  function update(fn){
    clearNotice();
    const before=snapshot();
    fn();push(before);refresh();
  }
  function restore(from,to){
    if(!from.length)return;
    clearNotice();
    to.push(snapshot());
    const next=from.pop();
    draft=next.config;selected=next.selected;refresh();
  }
  const point=(x,z)=>viewport.project(x,draft.height+18,z);
  function projectBack(e){
    const r=stage.getBoundingClientRect();
    const [ox,oy]=point(0,0);
    const [a,b]=point(1000,0),[c,d]=point(0,1000);
    const dx=e.clientX-r.left-ox,dy=e.clientY-r.top-oy;
    const det=(a-ox)*(d-oy)-(b-oy)*(c-ox);
    return [1000*(dx*(d-oy)-dy*(c-ox))/det,1000*(dy*(a-ox)-dx*(b-oy))/det];
  }
  function rect(x,z,w,d){
    return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>point(x+i*w/2,z+j*d/2).join(',')).join(' ');
  }
  const color=p=>({left:'#71caff',right:'#ff985d',tray:'#ccbbff'})[p.type]||'#bccedc';
  function render(result){
    viewport.draw(run.plan.design?Work.compile(Work.sample).steps[0]:run.plan.steps[0],0,camera,draft);
    const board=rect(0,Layout.near+draft.depth/2,draft.width,draft.depth);
    let shapes='<defs><clipPath id="boardClip"><polygon points="'+board+'"/></clipPath></defs><g clip-path="url(#boardClip)">';
    if($('ranges').checked){
      const r=Layout.radius(draft);
      for(const s of [-1,1]){
        const c=s<0?'#ff9045':'#57c4ff';
        const arc=Array.from({length:100},(_,i)=>{
          const t=i*Math.PI/50;
          return point(s*243+r*Math.cos(t),r*Math.sin(t)).join(',');
        });
        shapes+='<polygon points="'+arc.join(' ')+'" fill="'+c+'" fill-opacity=".14" stroke="'+c+'" stroke-width="2" stroke-dasharray="6 4"/>';
      }
    }
    shapes+='</g>';
    const other=$('reference').value!==''?draft.items[Number($('reference').value)]:null;
    if(other){
      const line=[current(),other].map(p=>point(p.x,p.z).join(',')).join(' ');
      shapes+='<polyline points="'+line+'" stroke="#162132" stroke-width="3"/><polyline points="'+line+'" stroke="#f2f6fd" stroke-width="1.5" stroke-dasharray="5 3"/>';
    }
    draft.items.forEach((p,i)=>{
      const {w,d}=Layout.footprint(p),active=selected===i;
      const c=result.bad.has(p)?'#ff4e53':active?'#fff':color(p);
      shapes+='<polygon points="'+rect(p.x,p.z,w,d)+'" stroke="'+c+'" stroke-width="'+(active?2.6:1.3)+'" fill="'+c+'" fill-opacity="'+(active ? .13 : .04)+'"/>';
      const label=$('objectLabels').children[i];
      const [x,y]=point(p.x,p.z);
      label.style.left=x+'px';label.style.top=y+'px';label.style.setProperty('--tone',c);
      label.classList.toggle('picked',active);
    });
    overlay.innerHTML=shapes;
  }
  function choose(index){
    selected=index;clearNotice();refresh();
  }
  function makeFields(parent,keys){
    for(const key of keys){
      const input=el('input',''),label=el('label',names[key]);
      const [min,max]=Layout.limits[key]||(key==='x'?[-1100,1100]:[148,1148]);
      input.id='dim-'+key;input.type='number';input.step='1';input.min=min;input.max=max;
      input.required=true;input.title=min+' – '+max+' mm';fields[key]=input;
      label.append(input);$(parent).append(label);
      input.onchange=()=>{
        if(!input.checkValidity()){
          notice=names[key]+'应为 '+min+' 至 '+max+' mm 的整数，已还原';
          refresh();return;
        }
        update(()=>{(Layout.limits[key]?draft:current())[key]=input.valueAsNumber});
      };
      input.onkeydown=e=>{if(e.key==='Enter')input.blur()};
    }
  }
  makeFields('coordinates',['x','z']);
  makeFields('tableDims',['width','depth','height']);
  makeFields('armDims',['upper','fore']);
  function refresh(){
    if(!dialog.open)return;
    const item=current(),removable=Layout.extras.includes(item.type);
    $('undoLayout').disabled=!undo.length;$('redoLayout').disabled=!redo.length;
    $('turn').disabled=$('removeDevice').disabled=!removable;
    $('perspective').setAttribute('aria-pressed',!camera.top);
    $('overhead').setAttribute('aria-pressed',camera.top);
    const {w,d}=Layout.footprint(item);
    $('sizeInfo').textContent=w+' × '+d+' mm · '+item.angle+'°';
    for(const [k,field] of Object.entries(fields))field.value=(Layout.limits[k]?draft:item)[k];
    if($('objectList').children.length!==draft.items.length || !dragState){
      $('objectList').replaceChildren();$('objectLabels').replaceChildren();
      const reference=$('reference').value;
      $('reference').replaceChildren(new Option('不测量',''));
      draft.items.forEach((p,i)=>{
        const count=draft.items.slice(0,i).filter(o=>o.type===p.type).length;
        const name=Layout.types[p.type].name+(count?' '+(count+1):'');
        if(i!==selected)$('reference').add(new Option(name,String(i)));
        const b=el('button',name);
        b.style.setProperty('--tone',color(p));
        b.onclick=()=>choose(i);
        $('objectList').append(b);
        const tag=el('span',name);tag.dataset.index=i;$('objectLabels').append(tag);
      });
      $('reference').value=reference;
      if($('reference').selectedIndex<0)$('reference').selectedIndex=0;
    }
    const other=$('reference').value!==''?draft.items[Number($('reference').value)]:null;
    const distance=other&&Layout.measure(item,other);
    $('centerGap').textContent=distance?distance.center.toFixed(1):'—';
    $('edgeGap').textContent=distance?distance.gap.toFixed(1):'—';
    const result=Layout.inspect(draft);
    [...$('objectList').children].forEach((b,i)=>{
      b.setAttribute('aria-pressed',selected===i);
      b.classList.toggle('invalid',result.bad.has(draft.items[i]));
    });
    $('reachValues').replaceChildren();
    for(const t of result.targets){
      const col=el('div',t.name+'余量');
      col.append(el('strong',t.margin.toFixed(1)+' mm',t.margin<0?'fail':t.side));
      $('reachValues').append(col);
    }
    const ok=!result.issues.length;
    $('reachStatus').textContent=ok?'布局检查通过':result.issues.length+' 项需调整';
    $('reachStatus').className=ok?'pass':'fail';
    const locked=!!run.plan.design&&!run.plan.starter||run.status!=='ready'||!$('trial').hidden;
    const message=notice||(run.plan.design&&!run.plan.starter?'当前使用独立作业域，请在「作业设计」中编辑区域和臂长。':'')||result.issues.join(' · ')||(locked?'当前任务已有进度或正在试算。请返回原作业，保存记录并复位后再应用。':'色带为取放高度的水平可达范围。仅检查矩形占地和臂展，未检测运动干涉。');
    $('layoutIssues').textContent=message;
    $('layoutIssues').className=notice||!ok||locked?'warning':'';
    $('applyLayout').disabled=locked||!ok;
    $('exportLayout').disabled=!ok;
    render(result);
  }
  function setCamera(top){
    Object.assign(camera,{top,pitch:top?Math.PI/2-.0001:.66,yaw:top?0:.26});
    $('layoutHelp').textContent=top?'拖动设备调整位置 · X 向右 / Z 向下':'拖动设备调整位置 · 拖动空白处旋转视角';
    refresh();
  }
  $('perspective').onclick=()=>setCamera(false);
  $('overhead').onclick=()=>setCamera(true);
  $('ranges').onchange=refresh;
  $('reference').onchange=refresh;
  $('layoutTab').onclick=()=>{
    if(run.plan.design&&!run.plan.starter&&$('trial').hidden){window.openDesign();document.querySelector('#pages [data-page="1"]').click();return}
    run.pause();sync();
    dialog.showModal();
    if(!viewport)viewport=Cell3D.station($('design'));
    $('perspective').disabled=!viewport.is3d;
    draft=structuredClone(layout);selected=draft.items.findIndex(o=>o.type==='left');
    $('reference').replaceChildren(new Option('双槽托盘',String(draft.items.findIndex(o=>o.type==='tray'))));
    undo.length=redo.length=0;clearNotice();
    try{$('remember').checked=!!localStorage.getItem(layoutKey)}catch{$('remember').disabled=true}
    setCamera(!viewport.is3d);
  };
  dialog.onclose=()=>{dragState=null;version++};
  $('exitLayout').onclick=()=>dialog.close();
  $('undoLayout').onclick=()=>restore(undo,redo);
  $('redoLayout').onclick=()=>restore(redo,undo);
  $('resetLayout').onclick=()=>update(()=>{draft=Layout.standard();selected=2});
  $('turn').onclick=()=>update(()=>{current().angle=(current().angle+90)%360});
  $('removeDevice').onclick=()=>update(()=>{draft.items.splice(selected,1);selected=0});
  $('place').onclick=()=>{
    const next=Layout.vacant(draft,$('equipment').value);
    if(!next){notice='台面空间不足或设备已达上限，请扩大工作台或移除设备。';refresh();return}
    update(()=>{selected=draft.items.push(next)-1});
  };
  $('applyLayout').onclick=()=>{
    try{
      const checked=Layout.parse(draft);
      if(Layout.inspect(checked).issues.length||run.status!=='ready'||!$('trial').hidden)return;
      const updated=run.plan.starter?startPlan(checked):run.plan;
      const margin=Cell3D.validatePath(updated,checked);
      if(!$('remember').disabled){
        try{
          if($('remember').checked)localStorage.setItem(layoutKey,JSON.stringify(checked));
          else localStorage.removeItem(layoutKey);
        }catch{
          $('remember').disabled=true;$('remember').checked=false;
          notice='无法写入本地偏好，请导出 JSON 或再次点击仅应用于本次会话。';refresh();return;
        }
      }
      layout=checked;minimumMargin=margin;
      if(run.plan.starter){const count=run.target;loadPlan(updated);run.configure(count)}
      $('margin').textContent='采样最小伸展余量 '+(margin*1000).toFixed(1)+' mm';
      $('space').textContent=(scene.is3d?'3D':'2D')+' 工位 · '+layout.width+' mm';
      preview=null;
      sync();dialog.close();
    }catch(e){notice=e.message;refresh()}
  };
  $('exportLayout').onclick=()=>json(Layout.parse(draft),'librobot-station.json');
  $('importLayout').onclick=()=>$('layoutFile').click();
  $('layoutFile').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';
    if(!f)return;
    const id=++version;
    try{
      if(f.size>65536)throw new Error('文件最大为 64 KB');
      const text=await f.text();
      if(id!==version)return;
      const config=Layout.parse(JSON.parse(text));
      update(()=>{draft=config;selected=0});
    }catch(error){
      notice='未导入 · '+(error instanceof SyntaxError?'JSON 文件格式错误':error.message);refresh();
    }
  };
  stage.onpointerdown=e=>{
    if(e.button!==0||dragState||e.target.closest('.layoutTools'))return;
    const [x,z]=projectBack(e);
    const hit=e.target.closest('[data-index]');
    const index=hit?Number(hit.dataset.index):draft.items.findIndex(p=>{
      const {w,d}=Layout.footprint(p);
      return Math.abs(x-p.x)<=w/2&&Math.abs(z-p.z)<=d/2;
    });
    if(index<0&&camera.top)return;
    clearNotice();
    if(index>=0)selected=index;
    dragState={index,before:snapshot(),x,z,px:e.clientX,py:e.clientY,yaw:camera.yaw,pitch:camera.pitch};
    stage.setPointerCapture(e.pointerId);refresh();
  };
  stage.onpointermove=e=>{
    const g=dragState;if(!g||!stage.hasPointerCapture(e.pointerId))return;
    if(g.index<0){
      camera.yaw=g.yaw-(e.clientX-g.px)*.007;
      camera.pitch=Math.min(1.4,Math.max(.25,g.pitch+(e.clientY-g.py)*.007));
    }else{
      const [x,z]=projectBack(e),original=g.before.config.items[g.index];
      const unit=$('snap').checked?10:1;
      const snap=v=>Math.round(v/unit)*unit;
      current().x=Math.max(-1100,Math.min(1100,snap(original.x+x-g.x)));
      current().z=Math.max(148,Math.min(1148,snap(original.z+z-g.z)));
    }
    refresh();
  };
  stage.onlostpointercapture=()=>{
    if(!dragState)return;
    push(dragState.before);dragState=null;refresh();
  };
  new ResizeObserver(refresh).observe(stage);
})();
