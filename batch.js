/* Repeated cycles share stock. The forecast reads the same ordered moves and reserve priorities as the runner. */
(function(root){
  'use strict';
  const node=typeof module==='object',D=node?require('./domain'):root.Domain;
  const Parts=node?require('./parts'):root.Parts;
  const seconds=n=>Number(n.toFixed(4));
  function validate(plan,count){
    if(!Number.isInteger(count)||count<1||count>999)throw Error('循环次数须为 1 至 999 的整数');
    if(count===1)return;
    if(!plan.hasHands||!plan.design)throw Error('请先在作业设计中绑定双手作业与区域');
    const last=plan.steps.at(-1).after;
    if([last.left,last.right].some(h=>h.position!=='home'||h.part))
      throw Error('连续作业前，请在末尾放下零件并让双手回位');
  }
  function forecast(plan,count){
    validate(plan,count);
    const d=plan.design;
    if(!plan.hasHands||!d)throw Error('当前作业没有物料区域');
    const stock=D.initial(d),zones=new Map(d.zones.map(z=>[z.id,z]));
    const byZone=d.zones.filter(z=>z.kind==='料位').map(z=>({
      id:z.id,name:z.name,code:z.code,mode:z.mode,initial:z.qty,demand:0,reserve:0,auto:0,manual:0,first:null
    }));
    const pulls=new Map(byZone.map(z=>[z.id,z]));
    const products=Parts.catalog(d).order.map(p=>({code:p.code,zone:p.zone,stage:p.stage,made:0,taken:0}));
    const byOutput=new Map(products.map(p=>[p.zone,p]));
    const moves=plan.steps.flatMap((f,i)=>f.moves.map(m=>({...m,step:i+1})));
    let first=null;
    for(let i=1;i<=count;i++){
      for(const m of moves){
        const bin=stock[m.id];
        const product=byOutput.get(m.id);
        if(product||m.delta===1){
          const made=Parts.apply(d,bin,m);
          if(made){
            product.made++;
            for(const {code} of m.consumed||[])byOutput.get(Parts.item(d,code).zone).taken++;
          }
          else if(m.delta<0)product.taken++;
          continue;
        }
        const row=pulls.get(m.id),z=zones.get(m.id);
        row.demand++;
        if(bin.qty){bin.qty--;continue}
        const src=D.reserve(d,stock,z);
        if(src){stock[src.id].qty--;row.reserve++}
        else if(z.mode==='自动')row.auto++;
        else{
          row.manual++;
          row.first??=i;
          first??={cycle:i,step:m.step,zone:z.id,code:z.code};
        }
      }
    }
    const sum=(key,code)=>byZone.reduce((n,z)=>n+(!code||z.code===code?z[key]:0),0);
    const bom=d.bom.map(([code,name,qty])=>{
      const expected=Number(qty)*count,planned=sum('demand',code);
      return {code,name,expected,planned,difference:planned-expected};
    });
    return {count,seconds:seconds(plan.duration*count),mod:plan.mod?plan.mod*count:null,
      checks:count*plan.steps.filter(f=>f.step.check).length,
      demand:sum('demand'),reserve:sum('reserve'),auto:sum('auto'),manual:sum('manual'),
      first,byZone,bom,stock,products};
  }
  function report(r,count=r.target){
    const plan=forecast(r.plan,count);
    const stock=r.stock;
    const ledger=r.plan.design.zones.map(z=>({id:z.id,kind:z.kind,name:z.name,code:stock[z.id].code||plan.stock[z.id].code,
      initial:z.qty,base:stock[z.id].base,current:stock[z.id].qty,expected:plan.stock[z.id].qty}));
    const products=plan.products.map(p=>({...p,current:stock[p.zone].qty,
      actualMade:r.events.filter(e=>e.event==='组合形成'&&e.code===p.code).length,
      actualTaken:r.events.filter(e=>e.event==='组合取用'&&e.code===p.code).length}));
    return {plan,ledger,products,cycle:r.cycle,completed:r.completed,elapsed:r.elapsed,
      approved:r.events.filter(e=>e.event==='人工通过').length,
      supplied:r.events.filter(e=>e.event==='补料').length};
  }
  async function workbook(r,count=r.target){
    const Excel=node?require('./vendor/exceljs.min.js'):root.ExcelJS;
    const wb=new Excel.Workbook(),{plan:p,ledger,products,completed,elapsed,approved,supplied}=report(r,count);
    function sheet(name,rows){
      const s=wb.addWorksheet(name,{views:[{state:'frozen',ySplit:1}],pageSetup:{fitToPage:true,fitToWidth:1,fitToHeight:0,orientation:'landscape'}});
      s.addRows(rows);
      for(const col of s.columns){
        col.width=Math.max(14,Math.min(50,col.values.reduce((n,v)=>Math.max(n,String(v??'').length*2+4),0)));
      }
      s.eachRow((row,i)=>{
        row.height=24;
        row.font={name:'Microsoft YaHei',size:10,bold:i===1,color:{argb:i===1?'FFFFFFFF':'FF17334C'}};
        row.fill={type:'pattern',pattern:'solid',fgColor:{argb:i===1?'FF23455F':i%2?'FFEFF5FA':'FFFFFFFF'}};
        row.alignment={vertical:'middle',horizontal:'center',wrapText:true};
        row.border={bottom:{style:'thin',color:{argb:'FFCCD8E3'}}};
      });
    }
    sheet('批次概览',[['项目','值'],['作业',r.plan.name],['版次',r.plan.revision],['状态',r.status],
      ['计划循环',count],['完成循环',completed],['总 MOD',p.mod??'—'],['计划秒数',p.seconds],['已执行秒数',elapsed],
      ['应确认',p.checks],['已通过',approved],['已补料（件）',supplied],['说明','离线仿真，时间不含等候人工处理']]);
    sheet('备料计划',[['料位','名称','代码','补料方式','初始','需取','备用调入','仿真自动','需人工','首缺轮次'],
      ...p.byZone.map(z=>[z.id,z.name,z.code,z.mode,z.initial,z.demand,z.reserve,z.auto,z.manual,z.first??'—'])]);
    sheet('BOM 核对',[['零件','名称','BOM 需求','计划抓取','差额'],...p.bom.map(z=>[z.code,z.name,z.expected,z.planned,z.difference])]);
    sheet('区域库存',[['区域','名称','类型','代码','初始','当前','预计期末','待装底件'],...ledger.map(z=>[z.id,z.name,z.kind,z.code,z.initial,z.current,z.expected,z.base||''])]);
    if(products.length)sheet('组合流转',[['层级','装配区','组合代码','计划产出','计划取用','实际产出','实际取用','当前结存'],
      ...products.map(q=>[q.stage,q.zone,q.code,q.made,q.taken,q.actualMade,q.actualTaken,q.current])]);
    sheet('执行流水',[['轮次','工序号','工序','本轮秒数','累计秒数','事件','零件','来源','去向','数量','操作区余量','记录时间'],
      ...r.events.map(e=>[e.cycle,e.step,e.title,e.seconds,e.elapsed,e.event,e.code||'',e.from||'',e.to||e.zone||'',e.qty??'',e.remaining??'',e.at])]);
    return wb.xlsx.writeBuffer();
  }
  const api={validate,forecast,report,workbook};
  if(node)module.exports=api;else root.Batch=api;
})(globalThis);
