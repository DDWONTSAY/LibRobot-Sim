'use strict';
window.Paper=(()=>{
  const block=(cls,text='')=>el('div',text,cls);
  const time=(n,unit)=>Number((unit==='分钟'?n/60:n).toFixed(6));
  function sketch(d){
    const frame=block('sketch');
    for(const z of d.zones){
      const box=block('',z.id);
      Object.assign(box.style,{left:50+z.x*100/d.station.width+'%',top:(z.z-148)*100/d.station.depth+'%',
        width:z.w*100/d.station.width+'%',height:z.d*100/d.station.depth+'%'});
      frame.append(box);
    }
    return frame;
  }
  const types=['operate','move','wait','hold'];
  function chart(s,h,prev,next){
    const flip=h==='right';
    const col=s=>{const i=types.indexOf(IE.category(s[h]));return (flip?3-i:i)*25+12.5};
    const x=col(s);
    const cell=block('symbolChart');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('preserveAspectRatio','none');
    const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d','M'+(prev?(col(prev)+x)/2:x)+' '+(prev?0:50)+' L'+x+' 50 L'+(next?(col(next)+x)/2:x)+' '+(next?100:50));
    path.setAttribute('stroke','black');path.setAttribute('fill','none');path.setAttribute('vector-effect','non-scaling-stroke');
    svg.append(path);
    const sym=el('span',['●','→','D','▽'][types.indexOf(IE.category(s[h]))]);sym.style.left=x+'%';
    cell.append(svg,sym);return cell;
  }
  function hands(plan,start,end,form){
    const d=plan.design,m=d.meta,section=block('paperHands');
    const top=block('paperTop'),meta=block('formMeta');
    for(const [label,value] of [['作业',plan.name],['工站',m.stationName],['方法',m.method],['版次',plan.revision],['研究者',m.author],['日期',m.date]]){
      meta.append(el('b',label),block('',value||'—'));
    }
    top.append(meta,sketch(d));
    const title=block('formTitle');
    title.append(el('strong','双手作业分析表'),el('span',(plan.mod?plan.mod+' MOD　/　':'')+plan.duration+' 秒'));
    section.append(title,top);
    const table=el('table','','handGrid'),cols=el('colgroup','');
    for(const width of [4,10,12,8,3,3,3,3,3,3,3,3,8,12,7,15]){
      const col=el('col','');col.style.width=width+'%';cols.append(col);
    }
    table.append(cols);
    const head=table.createTHead(),groups=head.insertRow(),labels=head.insertRow();
    for(const [text,width] of [['工序信息',2],['左手',6],['右手',6],['同步作业',2]]){
      const th=el('th',text);th.colSpan=width;groups.append(th);
    }
    form.headers.forEach(t=>labels.append(el('th',t)));
    const body=table.createTBody();
    for(let i=start;i<end;i++){
      const tr=body.insertRow(),s=plan.steps[i].step;
      form.values[i].forEach((v,j)=>{
        if(j<4||j>=12){tr.insertCell().textContent=v;return}
        if(j!==4&&j!==8)return;
        const td=tr.insertCell();td.colSpan=4;td.className='traceGroup';
        const graph=chart(s,j===4?'left':'right',i>start&&plan.steps[i-1].step,i+1<end&&plan.steps[i+1].step);
        for(const x of [25,50,75]){
          const line=el('i','');line.style.left=x+'%';graph.append(line);
        }
        td.append(graph);
      });
    }
    if(end===plan.steps.length){
      const totals=table.createTFoot().insertRow();
      for(const [count,text] of [[4,'动作次数合计'],...form.counts.map(n=>[1,n]),[2,'周期 / 秒'],[1,plan.duration],[1,plan.mod?plan.mod+' MOD':'']]){
        const td=totals.insertCell();td.colSpan=count;td.textContent=text;
      }
    }
    section.append(table);
    return section;
  }
  function sop(plan){
    const d=plan.design,m=d.meta,box=block('paperSop');
    function group(title,value,parent=box){
      const entry=block('sopField');entry.append(el('b',title),block('',String(value||'　')));parent.append(entry);return entry;
    }
    const head=block('sopHead');box.append(el('h2','标准作业指导书　'+plan.name),head);
    for(const k of ['product','stationName','spec','ecn','revision','page'])group(Sheets.metadata[k]||'版次',k==='revision'?plan.revision:m[k],head);
    const body=block('sopBody'),left=block(''),right=block('');body.append(left,right);box.append(body);
    const table=el('table','');
    for(const row of [['代码','物料名称','用量','备注'],...d.bom]){
      const tr=table.insertRow();for(const v of row)tr.insertCell().textContent=v;
    }
    group('物料清单 BOM','',left).lastChild.replaceChildren(table);
    group('使用工具 / 治具',m.tools,left);
    group('作业步骤',plan.steps.map(({step:s},i)=>(i+1)+'. '+s.title+'　'+s.seconds+' 秒\n'+s.note+(s.check?'\n确认　'+s.check:'')).join('\n\n'),left);
    const main=group('作业组装图','',right),pics=group('步骤图','',left);
    d.pictures.forEach((url,i)=>{const img=new Image();img.src=url;(i?pics:main).append(img)});
    for(const k of ['before','during','after'])group(Sheets.metadata[k],m[k],right);
    const sign=block('sopFoot');box.append(sign);
    for(const k of ['created','changed','issued'])group(Sheets.metadata[k],m[k],sign);
    return box;
  }
  function render(book){
    const plan=Sheets.compile(book),paper=block('paper');
    if(!book.hands)paper.append(sop(plan));
    else {
      const form=Sheets.formRows(plan),limit=12;
      for(let i=0;i<plan.steps.length;i+=limit){
        const page=block('sheetPaper');
        page.append(hands(plan,i,Math.min(plan.steps.length,i+limit),form),
          block('paperNote','○ 操作　 → 移动　 D 等待　 ▽ 持住　　'+(plan.mod?'1 MOD = 0.129 秒':'单位　'+plan.design.meta.unit)+'　　　 '+(i/limit+1)+' / '+Math.ceil(plan.steps.length/limit)));
        paper.append(page);
      }
    }
    return paper;
  }
  return {render};
})();
