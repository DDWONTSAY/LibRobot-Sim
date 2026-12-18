'use strict';
(function(){
  const dialog=$('studio'),page=$('designPage'),S=Sheets;
  const tabs=['作业表','作业域','物料与表头','机器人','打印预览','零件与装配'];
  let showTree=false;
  let book,books,active,section=0,selected,undo=[],source,refreshMod;
  const tip=(s,err=false)=>{const m=$('bookStatus');m.textContent=s;m.className=err?'bad':''};
  function action(fn){
    return async(...args)=>{
      try{await fn(...args)}
      catch(e){
        tip(e.message,true);
        const i=/第 (\d+) 步/.exec(e.message)?.[1];
        if(i&&section===0){
          const row=$('actionRows')?.children[i-1];
          if(row){row.classList.add('invalid');row.scrollIntoView({block:'nearest'})}
        }
      }
    };
  }
  function button(label,fn,cls=''){
    const b=el('button',label,cls);b.onclick=action(fn);return b;
  }
  function snapshot(){
    undo.push(structuredClone(book));if(undo.length>35)undo.shift();
    $('undoDesign').disabled=false;tip('修改后请检查适配');
  }
  function input(obj,key,choices,change){
    const n=el(choices?'select':'input','');
    if(choices){
      const options=Array.isArray(choices)?choices.map(c=>[c,c]):Object.entries(choices);
      if(obj[key]&&!options.some(c=>c[0]===obj[key]))options.push([obj[key],'⚠ '+obj[key]]);
      for(const [val,text] of options)n.add(new Option(text,val));
    }
    n.value=obj[key]??'';
    n.onchange=()=>{
      snapshot();obj[key]=n.value.trim();change?.(obj[key],n);
    };
    return n;
  }
  function field(parent,label,obj,key,opts,change){
    const l=el('label',label),n=input(obj,key,opts,change);n.setAttribute('aria-label',label);l.append(n);parent.append(l);return n;
  }
  function pane(title,description=''){
    const panel=el('section','','sPane'),bar=el('div','','sBar');
    bar.append(el('h3',title),el('small',description),el('div','','spacer'));
    panel.append(bar);return [panel,bar];
  }
  function makeBook(hands){
    return hands?S.example(layout):S.from(Work.compile(Work.inspection),layout);
  }
  function setBook(next){
    showTree=false;book=books[+next.hands]=next;selected=book.design.zones[0]?.id;
    section=0;undo=[];active=null;render();
  }
  function show(){
    if(!$('trial').hidden||tuning)return;
    if(!$('ie').hidden)$('cellTab').click();
    run.pause();sync();
    if(source!==run.plan){
      source=run.plan;books={};setBook(S.from(run.plan,layout));
    }else render();
    dialog.showModal();
  }
  function render(){
    page.replaceChildren();
    $('taskName').value=book.name;$('taskRev').value=book.revision;
    $('twoBook').setAttribute('aria-pressed',book.hands);
    $('sopBook').setAttribute('aria-pressed',!book.hands);
    $('undoDesign').disabled=!undo.length;
    $('pages').replaceChildren(...[0,1,2,5,3,4].map(i=>{
      const label=tabs[i];
      const b=button(label,()=>{section=i;active=null;render()});
      b.dataset.page=i;b.setAttribute('aria-pressed',section===i);return b;
    }));
    tip(book.hands?'双手同步起步 · 双高注意动作请拆行':'指导书按步骤计时，保留人工确认');
    try{[grid,zones,details,robot,previewPaper,parts][section]()}catch(e){tip(e.message,true)}
  }
  function options(){
    const d=book.design,all=Object.create(null);all['']='—';
    for(const z of d.zones)if(z.kind!=='备用')all[z.id]=z.id+' · '+z.name;
    for(const row of d.bom)if(row[0])all['@'+row[0]]='@'+row[0]+' · '+row[1];
    for(const f of d.fits||[])if(f.output)all['@'+f.output]='@'+f.output+' · '+f.zone+' 产出';
    return all;
  }
  function bind(id){
    if(!active){
      const cells=[...$('actionRows').querySelectorAll('[data-key$=Target]')];
      const matches=cells.filter(n=>n.value===id||(!id.startsWith('@')&&n.value.startsWith('@')&&book.design.zones.some(z=>z.id===id&&n.value==='@'+(Parts.rule(book.design,z.id)?.output||z.code))));
      cells.forEach(n=>n.classList.toggle('linked',matches.includes(n)));
      matches[0]?.scrollIntoView({block:'nearest',inline:'nearest'});
      tip(id+' 关联 '+matches.length+' 个单元格 · 选择目标列可重新绑定');return
    }
    const {i,key}=active;
    snapshot();book.rows[i][key]=id;
    const input=$('actionRows').children[i].querySelector('[data-key='+key+']');
    input.value=id;input.focus();highlight();refreshMod?.();
  }
  function highlight(){
    const value=active&&book.rows[active.i]?.[active.key];
    for(const b of page.querySelectorAll('[data-zone]')){
      const z=book.design.zones.find(q=>q.id===b.dataset.zone);
      b.classList.toggle('chosen',section===1?selected===z.id:z.id===value||value==='@'+(Parts.rule(book.design,z.id)?.output||z.code));
    }
    if($('binding'))$('binding').textContent=active?'第 '+(active.i+1)+' 步 · '+(active.key.startsWith('left')?'左手':'右手')+'目标，点选下方区域或零件':'点区域查看关联，选中目标列后点区域绑定';
  }
  function map(editing){
    const {zones,station:st}=book.design;
    const holder=el('div','','mapHolder'),board=el('div','','zoneMap');
    board.style.aspectRatio=st.width+'/'+st.depth;
    function place(b,z){
      Object.assign(b.style,{left:(50+100*z.x/st.width)+'%',top:100*(z.z-148)/st.depth+'%',width:z.w*100/st.width+'%',height:z.d*100/st.depth+'%'});
    }
    for(const dev of st.items.filter(i=>Layout.extras.includes(i.type))){
      const item=el('span',Layout.types[dev.type].name,'device');place(item,{...dev,...Layout.footprint(dev)});board.append(item);
    }
    for(const z of zones){
      const b=el('button','','zone');
      b.dataset.zone=z.id;b.dataset.kind=z.kind;
      b.title=z.name+' · '+z.x+', '+z.z+' mm';
      b.append(el('b',z.id),el('span',z.code?z.code+' ×'+z.qty:Parts.rule(book.design,z.id)?.output||z.name));
      place(b,z);board.append(b);
      if(!editing){b.onclick=()=>z.kind==='备用'?tip('备用区仅用于调入补料',true):bind(z.id);continue}
      const handle=el('i','◢');b.append(handle);
      b.onpointerdown=e=>{
        if(e.button!==0)return;
        e.preventDefault();b.setPointerCapture(e.pointerId);
        selected=z.id;highlight();
        const start={...z},resize=e.target===handle,box=board.getBoundingClientRect();
        let moving=false;
        b.onpointermove=p=>{
          if(!b.hasPointerCapture(e.pointerId))return;
          const dx=Math.round((p.clientX-e.clientX)*st.width/box.width/5)*5;
          const dz=Math.round((p.clientY-e.clientY)*st.depth/box.height/5)*5;
          if(!moving&&!dx&&!dz)return;
          if(!moving){snapshot();moving=true}
          if(resize){z.w=Math.max(95,start.w+dx*2);z.d=Math.max(95,start.d+dz*2)}
          else{z.x=Math.round(Math.max(-st.width/2,Math.min(st.width/2,start.x+dx)));z.z=Math.max(148,Math.min(148+st.depth,start.z+dz))}
          place(b,z);tip(z.id+' · '+z.x+', '+z.z+' mm · '+z.w+' × '+z.d+' mm');
        };
        b.onlostpointercapture=()=>{b.onpointermove=null;render();checkArea()};
      };
    }
    holder.append(board,el('small','机器人侧在上方  ·  X 向右，Z 向下  ·  '+st.width+' × '+st.depth+' mm'));
    return holder;
  }
  function grid(){
    const [panel,bar]=pane(book.hands?'双手作业表':'作业步骤',book.rows.length+' 道工序');
    refreshMod=null;
    const mod=book.design.meta.unit==='MOD';
    const fields=S.cols(book.hands,mod),keys=Object.keys(fields);
    const unit={unit:book.design.meta.unit};
    field(bar,'单位 ',unit,'unit',book.hands?['MOD','秒','分钟']:['秒','分钟'],u=>{S.convert(book,u);render()});
    const blank=()=>book.hands?{title:'',left:'等待',right:'等待',leftSeconds:mod?'D':1,rightSeconds:mod?'D':1}:{title:'',seconds:1};
    const add=i=>{snapshot();book.rows.splice(i,0,blank());active=null;render();$('actionRows').children[i].querySelector('input').focus()};
    bar.append(button('＋ 新增行',()=>add(book.rows.length)));
    const wrap=el('div','','gridScroll'),table=el('table','','sGrid'),head=table.createTHead().insertRow();
    const labels=Object.values(fields);if(mod)labels.splice(7,0,'本行 MOD');
    for(const k of ['行',...labels,'编辑'])head.append(el('th',k));
    const body=table.createTBody();body.id='actionRows';
    const targetOptions=options();
    for(const [i,r] of book.rows.entries()){
      const tr=body.insertRow();tr.insertCell().textContent=pad(i+1);
      for(const [j,key] of keys.entries()){
        if(mod&&j===7)tr.insertCell().className='rowMod';
        const target=key.endsWith('Target'),act=Work.hands.includes(key);
        const n=input(r,key,act?Work.actions:target?targetOptions:null,()=>{
          if(act&&mod&&!['等待','保持'].includes(r[key])&&['D','H'].includes(r[key+'Seconds'])){r[key+'Seconds']='';tr.querySelector('[data-key='+key+'Seconds]').value=''}
          if(act&&['等待','保持','回位','到胸前','胸前托持'].includes(r[key])){
            if(mod&&['等待','保持'].includes(r[key])){r[key+'Seconds']=({等待:'D',保持:'H'})[r[key]];tr.querySelector('[data-key='+key+'Seconds]').value=r[key+'Seconds']}
            r[key+'Target']='';tr.querySelector('[data-key='+key+'Target]').value='';
          }
          tr.classList.remove('invalid');highlight();
        });
        if(mod&&key.endsWith('Seconds'))n.title='可组合输入，如 M3G1。可用代码 '+Mod.codes.join('、')+'、H、D';
        n.dataset.key=key;n.setAttribute('aria-label','第 '+(i+1)+' 行 '+fields[key]);
        n.onfocus=()=>{
          if(!book.hands)return;
          if(/^(left|right)/.test(key)){
            const col=key.startsWith('left')?'leftTarget':'rightTarget';
            active={i,key:col};
            for(const c of body.querySelectorAll('.binding,.linked'))c.classList.remove('binding','linked');
            tr.querySelector('[data-key='+col+']').classList.add('binding');highlight();
          }
        };
        n.onpaste=action(e=>{
          const text=e.clipboardData.getData('text/plain');
          if(!/[\t\r\n]/.test(text)&&!n.options)return;
          e.preventDefault();
          const matrix=Work.rowsFromText(text.replace(/\r?\n$/,'').replace(/^(?!.*\t)(.*)$/gm,(m)=>m.includes(',')?'"'+m.replaceAll('"','""')+'"':m));
          if(matrix.some(row=>row.length+j>keys.length)||i+matrix.length>200)throw Error('粘贴超出表格范围');
          snapshot();
          matrix.forEach((row,di)=>{
            const dest=book.rows[i+di]??=blank();
            row.forEach((value,dj)=>dest[keys[j+dj]]=value);
          });
          active=null;render();
        });
        n.onkeydown=e=>{
          if(e.key==='Enter'){e.preventDefault();body.children[i+1]?.querySelector('[data-key='+key+']')?.focus()}
        };
        tr.insertCell().append(n);
      }
      tr.insertCell().append(button('＋',()=>add(i+1)),button('删',()=>{snapshot();book.rows.splice(i,1);active=null;render()}));
    }
    wrap.append(table);panel.append(wrap);page.append(panel);
    if(mod){
      const help=el('div','','modLine');
      const result=el('b','');help.append(result,el('span','1 MOD = 0.129 秒   ·   M4 移动   G1 抓取   P2 放置   H 保持   D 等待'));
      const update=()=>{
        for(const [i,r] of book.rows.entries()){
          const cell=body.children[i].querySelector('.rowMod');
          try{
            const t=Mod.timing({...r,leftMod:r.leftSeconds,rightMod:r.rightSeconds});
            cell.textContent=t.mod+' · '+t.seconds+'s';
          }catch{cell.textContent='待核对'}
        }
        try{const p=S.compile(book);result.textContent=p.mod+' MOD  /  '+p.duration+' 秒'}
        catch(e){result.textContent=e.message}
      };
      refreshMod=update;
      table.addEventListener('change',update);update();panel.append(help);
    }
    if(book.hands){
      const [view,top]=pane('关联工位');top.children[1].id='binding';
      top.append(button('编辑作业域 →',()=>{section=1;active=null;render()}));
      const list=el('div','','skuList');
      list.append(el('small','按零件代码关联'));
      for(const [code,name] of book.design.bom)list.append(button('@'+code+'   '+name,()=>bind('@'+code)));
      for(const f of book.design.fits||[])list.append(button('@'+f.output+'   '+f.zone+' 产出',()=>bind('@'+f.output)));
      const pair=el('div','','pair');pair.append(map(false),list);view.append(pair);page.append(view);highlight();
    }
  }
  function checkArea(){
    try{Domain.validate(book.design);tip('区域检查通过 · 运行前还需检查双臂轨迹')}
    catch(e){tip(e.message,true)}
  }
  function zones(){
    const d=book.design,st=d.station;
    const [panel,bar]=pane('作业域','拖动位置，拖右下角调整尺寸');
    for(const kind of Domain.kinds)bar.append(button('＋ '+kind,()=>{
      if(d.zones.length>=48)throw Error('区域已达上限');
      snapshot();let i=1;
      while(d.zones.some(z=>z.id==='Z'+i)||book.rows.some(r=>[r.leftTarget,r.rightTarget].includes('Z'+i)))i++;
      const z={id:'Z'+i,name:kind+i,kind,x:0,z:220,w:120,d:120,code:kind==='装配'?'':d.bom[0]?.[0]||'',qty:kind==='装配'?0:1,mode:'人工'};
      outer:for(let y=210;y<=148+st.depth-60;y+=10)for(let x=60-st.width/2;x<=st.width/2-60;x+=10)
        if(d.zones.every(q=>2*Math.abs(q.x-x)>=q.w+120||2*Math.abs(q.z-y)>=q.d+120)){z.x=Math.round(x);z.z=y;break outer}
      d.zones.push(z);selected=z.id;render();checkArea();
    }));
    const pair=el('div','','pair'),side=el('div','','zoneSide'),tabs=el('div','','zoneTabs');
    pair.append(map(true),side);panel.append(pair);page.append(panel);
    for(const z of d.zones){
      const b=button(z.id,()=>{selected=z.id;render()});b.dataset.zone=z.id;tabs.append(b);
    }
    side.append(tabs);
    const z=d.zones.find(q=>q.id===selected)||d.zones[0];
    if(!z)return;
    selected=z.id;highlight();
    const form=el('div','','sFields');side.append(form);
    for(const [k,label] of Object.entries(S.zoneFields)){
      const opts=k==='kind'?Domain.kinds:k==='mode'?Domain.modes:k==='code'?['',...d.bom.map(q=>q[0])]:null;
      const n=field(form,label,z,k,opts,v=>{
        if(['x','z','w','d','qty'].includes(k))z[k]=v===''?NaN:+v;
        render();checkArea();
      });
      n.id='zone-'+k;if(k==='id')n.readOnly=true;
    }
    const margins=[1,-1].map(s=>Math.floor(st.upper+st.fore-Math.hypot(z.x-s*243,z.z,st.height+110-1398)));
    side.append(el('p','取放高度余量  ·  左 '+margins[0]+' mm    右 '+margins[1]+' mm'),
      button('删除区域',()=>{snapshot();d.zones.splice(d.zones.indexOf(z),1);render();tip('已删除 '+z.id+'，请检查关联或撤销',true)},'danger'));
    panel.append(el('p','备用模式从同代码备用区调入，耗尽后等待人工补料。自动模式会记录仿真补料。普通区域存放一种零件。用于组合的装配区请留空代码，初始数量设为 0。'));
  }
  function parts(){
    PartEditor({book,page,pane,field,input,button,snapshot,render,
      details:()=>{section=2;render()},
      tree:showTree&&book.hands,viewTree:on=>{showTree=on;render()},
      jump:i=>{
        section=0;active=null;render();
        const tr=$('actionRows').children[i];
        if(tr){tr.scrollIntoView({block:'center'});tr.querySelector('input').focus()}
      },
      demo:(type='assembly')=>{
        if(!confirm('在标准工位打开装配示例并替换双手草稿？可撤销。'))return;
        snapshot();showTree=type!=='assembly';book=books[1]=S[type]();selected='T1';render();verify();
      }
    });
  }
  function details(){
    const d=book.design,[base,bar]=pane('物料清单','BOM · 代码用于关联区域与零件');
    bar.append(button('＋ 零件',()=>{snapshot();d.bom.push(['','','1','']);render()}));
    const table=el('table','','sGrid'),head=table.createTHead().insertRow();
    for(const v of ['代码','物料名称','用量','备注',''])head.append(el('th',v));
    for(const row of d.bom){
      const tr=table.insertRow();
      for(let i=0;i<4;i++){
        const cell=input(row,i);
        if(i===0&&Parts.find(d,row[0])){
          cell.readOnly=true;cell.title='请先在零件与装配中移除参数，再改代码';
        }
        tr.insertCell().append(cell);
      }
      tr.insertCell().append(button('删除',()=>{
        if(Parts.find(d,row[0]))throw Error('请先在零件与装配中移除该零件参数');
        snapshot();d.bom.splice(d.bom.indexOf(row),1);render()}));
    }
    const wrap=el('div','','gridScroll');wrap.append(table);base.append(wrap);
    const [info]=pane('表头与现场要求','空白字段留空，耗时单位为'+d.meta.unit),form=el('div','','sFields');
    for(const [k,label] of Object.entries(S.metadata))field(form,label,d.meta,k);
    info.append(form);page.append(base,info);
    const [art,top]=pane('组装与步骤图','首张为组装图 · 最多 8 张 PNG 或 JPEG，每张 1.5 MB');
    const choose=el('input','');choose.type='file';choose.accept='image/jpeg,image/png';choose.hidden=true;
    choose.onchange=action(async()=>{
      const f=choose.files[0];if(!f)return;
      if(d.pictures.length>=8||f.size>1500000||!['image/png','image/jpeg'].includes(f.type))throw Error('请检查图片数量、格式或大小');
      const url=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(f)});
      const test=new Image();test.src=url;await test.decode();
      snapshot();d.pictures.push(url);render();
    });
    top.append(choose,button('＋ 添加图片',()=>choose.click()));
    d.pictures.forEach((url,i)=>{const img=new Image();img.src=url;img.width=110;art.append(img,button('移除',()=>{snapshot();d.pictures.splice(i,1);render()}))});
    page.append(art);
  }
  function robot(){
    const {profile,station}=book.design,[panel,bar]=pane('机器人能力','离线适配检查 · 不向硬件发送指令');
    for(const [name,right,grip] of [['双臂标准型',true,true],['单左臂',false,true],['双臂按压型',true,false]])
      bar.append(button(name,()=>{snapshot();Object.assign(profile,{name,left:true,right,grip,press:true});render()}));
    const form=el('div','','sFields');
    field(form,'配置名称',profile,'name');
    const payload=field(form,'单手负载上限 g',profile,'payload',null,v=>{if(!v)delete profile.payload;else profile.payload=Number(v)});
    payload.type='number';payload.step='any';payload.placeholder='留空不检查';
    for(const [k,label] of Object.entries(S.capabilities).slice(1))
      field(form,label,{[k]:profile[k]?'支持':'关闭'},k,['支持','关闭'],v=>profile[k]=v==='支持');
    for(const [k,label] of Object.entries({upper:'上臂 mm',fore:'前臂 mm',width:'台宽 mm',depth:'台深 mm',height:'台高 mm'}))
      field(form,label,station,k,null,v=>station[k]=+v);
    panel.append(form,el('p','按动作逐一检查左右臂、抓握与按压能力，再根据臂长和目标坐标检查可达性。身体与五指默认自动控制，允许人工微调。'));
    page.append(panel);
  }
  function verify(){
    const plan=S.compile(book),st=plan.design.station;
    const margin=Cell3D.validatePath(plan,st);
    tip(plan.warnings?.join(' · ')||('适配通过 · '+plan.duration+' 秒 · '+(plan.hasHands?'最小余量 '+(margin*1000).toFixed(1)+' mm':'文字 SOP')),!!plan.warnings?.length);
    return plan;
  }
  function previewPaper(){page.append(Paper.render(book))}
  async function importFile(f){
    if(!f)return;
    if(f.size>16000000)throw Error('文件超过 16 MB');
    const data=/\.xlsx$/i.test(f.name)?await S.decode(await f.arrayBuffer()):S.from(Work.parse(await f.text(),f.name.slice(0,60)),layout);
    setBook(data);verify();
  }
  window.openDesign=action(async file=>{show();if(file)await importFile(file)});
  $('studioTab').onclick=()=>window.openDesign();
  $('sheetLink').onclick=()=>{editor.close();show()};
  $('closeStudio').onclick=()=>dialog.close();
  $('openBook').onclick=()=>$('bookFile').click();
  $('bookFile').onchange=action(async e=>{const f=e.target.files[0];e.target.value='';await importFile(f)});
  $('undoDesign').onclick=()=>{if(undo.length){book=books[+book.hands]=undo.pop();active=null;render()}};
  $('taskName').onchange=e=>{snapshot();book.name=e.target.value};
  $('taskRev').onchange=e=>{snapshot();book.revision=e.target.value};
  $('newBook').onclick=()=>{if(confirm('用示例替换当前表格草稿？'))setBook(makeBook(book.hands))};
  for(const h of [true,false])$(h?'twoBook':'sopBook').onclick=()=>{if(h!==book.hands)setBook(books[+h]||makeBook(h))};
  $('verifyBook').onclick=action(verify);
  $('useBook').onclick=action(()=>{
    const plan=verify();
    if(run.events.length&&!confirm('加载将替换当前作业和本轮执行记录，是否继续？'))return;
    loadPlan(plan);source=plan;dialog.close();
  });
  $('xlsx').onclick=action(async()=>{
    const name=book.hands?'双手作业':'标准作业指导书';
    download(await S.encode(book),name+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    tip('已生成 '+name+' 工作簿');
  });
  $('printBook').onclick=action(async()=>{
    section=4;render();if(!page.querySelector('.paper'))return;
    await Promise.all([...page.querySelectorAll('img')].map(n=>n.decode()));
    window.print();
  });
})();
