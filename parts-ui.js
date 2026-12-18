'use strict';
window.PartEditor=(()=>{
  let selected;
  const P=Parts;
  // Orthographic, centre section and plan view use the same scale.
  function diagram(canvas,a){
    const ctx=canvas.getContext('2d');
    canvas.width=1040;canvas.height=450;ctx.scale(2,2);
    const h=a.h,depth=P.depth(a);
    const k=Math.min(155/a.w,140/h,140/depth);
    function label(x,y,value,color='#b6c9db'){
      ctx.fillStyle=color;ctx.font='14px Segoe UI, Microsoft YaHei';ctx.textAlign='center';ctx.fillText(value,x,y);
    }
    function render(p,level){
      const w=p.w*k,l=P.depth(p)*k,t=p.h*k,r=p.bore*k/2;
      const y=180-level*k-t;
      ctx.fillStyle=p.color;ctx.strokeStyle='#10171f';ctx.lineWidth=1.5;
      function block(x,width){ctx.fillRect(x,y,width,t);ctx.strokeRect(x,y,width,t)}
      if(p.shape==='圆环'){
        block(125-w/2,w/2-r);block(125+r,w/2-r);
      }else block(125-w/2,w);
      ctx.beginPath();
      if(p.shape==='长方体')ctx.rect(393-w/2,110-l/2,w,l);
      else{
        ctx.arc(393,110,w/2,0,2*Math.PI);
        if(p.shape==='圆环'){ctx.moveTo(393+r,110);ctx.arc(393,110,r,0,2*Math.PI)}
      }
      ctx.fill('evenodd');ctx.stroke();
    }
    for(const {p,level} of P.layers(a))render(p,level);
    ctx.strokeStyle='#a8becc';ctx.lineWidth=1;ctx.setLineDash([5,5]);
    for(const [x,y,u,v] of [[125,32,125,193],[393,28,393,192],[295,110,491,110],[28,180,222,180]]){
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
    }
    label(125,21,'中心剖面');label(393,21,'俯视');
    label(125,211,'总高 '+Number(h.toFixed(6))+' mm');
    label(393,211,(P.layers(a)[0].p.shape==='长方体'?a.w+' × '+depth:'Ø '+a.w)+' mm');
  }
  let focus;
  function drawTree(graph,book,button,jump){
    graph.replaceChildren();
    const d=book.design;
    if(!d.fits?.length){graph.append(el('p','可先载入多级装配示例，或在下方建立装配关系。'));return}
    try{
      const {order,items}=P.catalog(d);
      const consumed=new Set(order.flatMap(q=>[q.base,q.top]));
      const roots=order.filter(q=>!consumed.has(q.code));
      if(!items.has(focus))focus=roots[0].code;
      const tree=el('div','','branchList'),view=el('div','','partPreview'),summary=el('div','','productInfo');
      graph.append(tree,view,summary);
      const names=new Map(d.bom.map(([code,name])=>[code,name]));
      let plan,failure;
      try{plan=Sheets.compile(book)}catch(e){failure=e.message}
      function select(code){
        focus=code;
        for(const n of tree.querySelectorAll('button'))n.setAttribute('aria-pressed',n.dataset.node===code);
        const p=items.get(code),canvas=el('canvas','');
        diagram(canvas,p);
        view.replaceChildren(canvas,el('div',p.layers?p.base+' + '+p.top+'  →  '+code+'　·　'+p.mode:code+' · '+names.get(code),'partResult'));
        summary.replaceChildren(el('small',p.layers?'第 '+p.stage+' 级装配　/　'+p.zone:'原料　/　'+names.get(code)),el('h3',code));
        const values=el('div','','productMetrics');
        for(const [name,v] of [['重量',p.mass+' g'],['总高',p.h+' mm'],['原料',P.layers(p).length+' 件']]){
          const block=el('small',name);block.append(el('strong',v));values.append(block);
        }
        summary.append(values);
        if(failure){summary.append(el('p',failure,'fitBad'));return}
        const hits=plan.steps.flatMap((f,i)=>{
          const move=f.moves.find(m=>m.output===code||m.delta<0&&m.code===code||m.consumed?.some(c=>c.code===code));
          return move?[{f,i,move}]:[];
        });
        summary.append(el('small','作业表定位　·　单轮 '+(plan.mod?plan.mod+' MOD / ':'')+plan.duration+' s'));
        for(const {f,i,move} of hits){
          const link=button('第 '+(i+1)+' 步　'+(move.output===code?'形成':'取用')+'　'+f.step.title+' ↗',()=>jump(i));
          link.dataset.jump=i+1;summary.append(link);
        }
        if(!hits.length)summary.append(el('small','作业表尚未取用'));
      }
      function branch(p,role,seen){
        const li=el('li',''),btn=button('',()=>select(p.code));
        btn.dataset.node=p.code;
        const badge=el('span',p.layers?p.zone:role);
        if(!p.layers)badge.style.color=p.color;
        btn.append(badge,el('b',p.code),el('small',p.layers?p.mode+' · '+p.mass+' g':names.get(p.code)));
        li.append(btn);
        if(p.layers&&!seen.has(p.code)){
          seen.add(p.code);
          const ul=el('ul','');
          ul.append(branch(items.get(p.base),'底件',seen),branch(items.get(p.top),'配件',seen));
          li.append(ul);
        }
        return li;
      }
      const ul=el('ul','');
      for(const p of roots)ul.append(branch(p,'',new Set()));
      tree.append(ul);select(focus);
    }catch(e){graph.replaceChildren(el('p',e.message,'fitBad'))}
  }
  return function({book,page,pane,field,input,button,snapshot,render,demo,details,tree,viewTree,jump}){
    const d=book.design,lib=d.parts||[],fits=d.fits||[];
    const [panel,bar]=pane('零件库',lib.length+' / '+d.bom.length+' 项已定义 · 尺寸 mm，单重 g');
    page.append(panel);
    bar.append(button('编辑 BOM',details));
    if(book.hands){
      const sample=button('载入装配示例',()=>demo());sample.id='assemblyDemo';
      const multi=button('多级装配示例',()=>demo('multistage'));multi.id='multiDemo';
      const chest=button('胸前装配示例',()=>demo('chest'));chest.id='chestDemo';
      const toggle=button(tree?'返回零件库':'装配工艺树',()=>viewTree(!tree),'primary');toggle.id='toggleTree';
      bar.append(sample,multi,chest,toggle);
    }
    const codes=d.bom.map(r=>r[0]).filter(Boolean);
    if(!codes.length){panel.append(el('p','请在物料与表头中先添加零件代码与名称。'));return}
    if(!codes.includes(selected))selected=codes[0];
    const graph=el('div','','processTree');
    if(tree){
      panel.querySelector('h3').textContent='装配工艺树';
      panel.append(graph);
    }
    const body=el('div','','partBody'),list=el('div','','partList'),edit=el('div','','partEdit'),preview=el('div','','partPreview');
    if(!tree)panel.append(body);body.append(list,edit,preview);
    for(const [code,name] of d.bom){
      if(!code)continue;
      const p=P.find(d,code),btn=button('',()=>{selected=code;render()});
      btn.dataset.part=code;btn.setAttribute('aria-pressed',code===selected);
      const dot=el('span','');dot.style.backgroundColor=p?.color||'#637080';
      btn.append(dot,el('b',code),el('span',name),el('small',p?.shape||'未定义'));list.append(btn);
    }
    const p=P.find(d,selected);
    const title=el('div','','partTitle');
    title.append(el('b',selected+' · '+d.bom.find(r=>r[0]===selected)[1]),el('div','','spacer'));
    edit.append(title);
    const canvas=el('canvas',''),result=el('div','','partResult');
    preview.append(canvas,result);
    const outputs=[];
    function update(){
      if(tree)drawTree(graph,book,button,jump);
      canvas.hidden=true;result.className='partResult';
      for(const [f,out] of outputs){
        try{
          const m=P.measure(d,f);
          out.textContent=(m.clearance===null?'叠高 '+m.height:'直径间隙 '+m.clearance)+' mm · '+m.mass+' g';
          out.className='fitOk';
        }catch(e){out.textContent=e.message;out.className='fitBad'}
      }
      try{
        if(!p){result.textContent='定义尺寸后可预览轮廓';return}
        P.profile(p);
        const f=fits.find(f=>[f.base,f.top].includes(selected));
        if(f){
          diagram(canvas,P.item(d,f.output));
          result.textContent=f.zone+'　'+f.base+' + '+f.top+'  →  '+f.output+'　·　垂直向下';
        }else{
          diagram(canvas,p);
          result.textContent='单件　'+p.code+'　·　'+p.mass+' g';
        }
        canvas.hidden=false;
      }catch(e){result.classList.add('fitBad');result.textContent=e.message}
    }
    if(!p){
      edit.append(el('p','未定义时显示通用占位件。加入零件库后，可编辑外形并建立装配关系。'),
        button('＋ 定义零件',()=>{
          snapshot();(d.parts??=[]).push({code:selected,shape:'长方体',w:60,d:40,h:30,bore:0,mass:null,color:'#50B4EF'});render();
        },'primary'));
    }else{
      title.append(button('移除参数',()=>{
        if(fits.some(f=>[f.base,f.top].includes(selected)))throw Error('请先删除关联的装配关系');
        snapshot();lib.splice(lib.indexOf(p),1);render();
      }));
      const form=el('div','','partForm');edit.append(form);
      field(form,'形状',p,'shape',P.shapes,()=>{if(p.shape!=='长方体')p.d=0;if(p.shape!=='圆环')p.bore=0;render()});
      const color=field(form,'标识色',p,'color',null,update);color.type='color';
      for(const key of ['w',p.shape==='长方体'?'d':p.shape==='圆环'?'bore':null,'h','mass'].filter(Boolean)){
        const n=field(form,key==='w'?(p.shape==='长方体'?'宽 mm':'外径 mm'):P.fields[key],p,key,null,v=>{p[key]=Number(v);update()});
        n.type='number';n.step='any';n.min='0.001';n.id='part-'+key;
      }
      edit.append(el('small','关联区域　'+(d.zones.filter(z=>z.code===selected).map(z=>z.id).join('、')||'尚未绑定')));
    }
    if(book.hands){
      const [panel2,bar2]=pane('装配关系','台面先放底件再放配件，手中装配由托持手保留组合件');
      page.append(panel2);
      const zones=d.zones.filter(z=>z.kind==='装配'&&!z.code&&!z.qty).map(z=>z.id);
      bar2.append(button('＋ 装配关系',()=>{
        const zone=zones.find(z=>!P.rule(d,z));
        if(!zone)throw Error('请在作业域新增空白装配区，零件代码留空且初始数量为 0');
        if(lib.length<2)throw Error('请先定义至少两种零件的参数');
        const a=p||lib[0],b=lib.find(q=>q!==a);
        let i=1;while(codes.includes('A'+i)||fits.some(f=>f.output==='A'+i))i++;
        snapshot();(d.fits??=[]).push({zone,base:a.code,top:b.code,mode:a.shape==='圆环'&&b.shape==='圆柱'?'插接':'叠放',output:'A'+i});render();
      }));
      if(fits.length){
        const table=el('table','','sGrid fitTable'),head=table.createTHead().insertRow(),rows=table.createTBody();
        for(const text of [...Object.values(P.links),'名义尺寸与组合重量',''])head.append(el('th',text));
        for(const f of fits){
          const tr=rows.insertRow(),undoName=f.output;
          for(const [key,label] of Object.entries(P.links)){
            const opts=key==='zone'?zones:key==='mode'?P.modes:key==='output'?null:
              [...lib.map(q=>q.code),...fits.filter(q=>q!==f&&q.output).map(q=>q.output)];
            const n=input(f,key,opts,key==='output'?()=>{
              const prev=undoName;
              if(f.output&&prev&&!codes.includes(f.output)&&!fits.some(q=>q!==f&&q.output===f.output)){
                for(const q of fits)for(const input of ['base','top'])if(q[input]===prev)q[input]=f.output;
                for(const r of book.rows)for(const hand of ['leftTarget','rightTarget'])if(r[hand]==='@'+prev)r[hand]='@'+f.output;
              }
              render();
            }:update);n.setAttribute('aria-label',label);tr.insertCell().append(n);
          }
          outputs.push([f,tr.insertCell()]);
          tr.insertCell().append(button('删除',()=>{if(fits.some(q=>q!==f&&[q.base,q.top].includes(f.output)))throw Error('请先解除下游装配关系');snapshot();fits.splice(fits.indexOf(f),1);render()}));
        }
        const scroll=el('div','','gridScroll');scroll.append(table);panel2.append(scroll);
      }
      panel2.append(el('p','插接按圆环孔径和圆柱外径检查，叠放按矩形包络检查。组合转运时，依次用「到装配位」「抓取」绑定 @组合代码，再移至下游装配区放置。'),
        el('p','胸前装配时，底件手选「胸前托持」，配件手选「到胸前」，目标留空。下一行底件手「保持」，配件手「手中装配」绑定 @组合代码。组合件可继续补装，或移至对应装配区「暂存」入队。'));
    }
    update();
  };
})();
