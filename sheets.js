/* Versioned workbook schema shared by the grid and XLSX input/output. */
(function(root){
'use strict';
const node=typeof module==='object';
const W=node?require('./workflow'):root.Work,D=node?require('./domain'):root.Domain,L=node?require('./station-model'):root.Layout;
const Parts=node?require('./parts'):root.Parts;
const Mod=node?require('./mod'):root.Mod;
const Excel=node?require('./vendor/exceljs.min.js'):root.ExcelJS;
const metadata={product:'适用产品（编号）',stationName:'工站名称',spec:'规范编号',ecn:'ECN 编号',page:'页次',method:'方法',author:'研究者',date:'日期',total:'标注总耗时（可空）',tools:'使用工具 / 治具',before:'作业前',during:'作业中',after:'作业后',created:'制作日',changed:'修订日',issued:'发行日'};
const zoneFields={id:'区域编号',name:'名称',kind:'类型',x:'中心 X',z:'中心 Z',w:'宽 mm',d:'深 mm',code:'零件代码',qty:'初始数量',mode:'补料方式'};
const capabilities={name:'机器人名称',left:'左臂',right:'右臂',grip:'抓握',press:'按压'};
const cols=(hands,mod=false)=>hands?{title:'工序',left:'左手动作',leftTarget:'左手目标',leftSeconds:mod?'左 MOD':'左时长',right:'右手动作',rightTarget:'右手目标',rightSeconds:mod?'右 MOD':'右时长',leftText:'左手说明',rightText:'右手说明',note:'备注',check:'确认项'}:{title:'工序',seconds:'时长',note:'作业步骤',check:'确认项'};
const times=hands=>hands?['leftSeconds','rightSeconds']:['seconds'];
const factor=unit=>unit==='分钟'?60:1;
const round=v=>Number(v.toFixed(9));
function from(plan,station=L.standard(),demo=false){
  const design=structuredClone(plan.design||D.create(station));
  if(!plan.design&&!plan.hasHands){design.zones=[];design.bom=[]}

  if(demo){design.meta.unit='MOD';design.meta.method='原方案 · 示例编码'}
  const rows=plan.steps.map(({step:s,after},index)=>{
    const r={...s};
    if(plan.hasHands){
      for(const [i,h] of W.hands.entries()){
        const place=after[h].position;
        r[h+'Seconds']??=s.seconds;
        r[h+'Target']??=['等待','保持','回位'].includes(s[h])?'':(place==='bin'?'P':'T')+(i+1);
      }
    }
    if(demo)[r.leftSeconds,r.rightSeconds]=[['M4','M4'],['G1','G1'],['M4','M4'],['P2','H'],['D','P2'],['M4','M4']][index];
    else if(plan.mod){r.leftSeconds=s.leftMod;r.rightSeconds=s.rightMod}
    else for(const k of times(plan.hasHands))r[k]=round(r[k]/factor(design.meta.unit));
    return r;
  });
  return {name:plan.name,revision:plan.revision,hands:plan.hasHands,design,rows};
}
function convert(book,unit){
  if(book.design.meta.unit==='MOD'||unit==='MOD'){
    for(const r of book.rows){
      let timing;
      if(unit!=='MOD'){
        try{timing=Mod.timing({...r,leftMod:r.leftSeconds,rightMod:r.rightSeconds})}catch{/* keep any existing manual values */}
      }
      for(const h of W.hands){
      const k=h+'Seconds';
      if(unit==='MOD'){
        r[h+'Backup']=r[k]*factor(book.design.meta.unit);r[k]=r[h+'Mod']??({等待:'D',保持:'H'}[r[h]]||'');
      }else{
        r[h+'Mod']=r[k];const n=timing?.[k]??r[h+'Backup'];r[k]=n?round(n/factor(unit)):'';
      }
      }
    }
    book.design.meta.total='';book.design.meta.unit=unit;return;
  }
  const mul=factor(book.design.meta.unit)/factor(unit);
  for(const r of book.rows)for(const k of times(book.hands))if(r[k]!=='')r[k]=round(+r[k]*mul);
  const meta=book.design.meta;
  if(meta.total)meta.total=round(+meta.total*mul);
  meta.unit=unit;
}
function compile(book){
  const {name,revision,design,hands,rows}=book;
  const scale=factor(design.meta.unit);
  const steps=rows.map((s,i)=>{
    const a=Object.fromEntries(Object.keys(cols(hands)).map(k=>[k,String(s[k]??'').trim()]));
    if(hands&&design.meta.unit==='MOD'){
      a.leftMod=a.leftSeconds;a.rightMod=a.rightSeconds;return a;
    }
    for(const k of times(hands)){
      const n=Number(a[k])*scale;
      if(!(n>=.0999999&&n<=3600.000001&&Math.abs(n-Math.round(n*1000)/1000)<1e-6))throw Error('第 '+(i+1)+' 步 · '+cols(hands)[k]+' 请使用 0.1 至 3600 秒，精度 0.001 秒');
      a[k]=Math.round(n*1000)/1000;
    }
    if(hands)a.seconds=Math.max(a.leftSeconds,a.rightSeconds);
    return a;
  });
  const plan=W.compile({name,revision,design,steps});
  const total=design.meta.total;
  if(String(total??'').trim()&&!(Math.abs(Number(total)*scale-(plan.mod??plan.duration))<.00001))
    throw Error('标注总耗时与计算周期 '+plan.duration+' 秒不符，请核对单位或留空');
  return plan;
}
function addSheet(wb,name,headers,rows){
  const s=wb.addWorksheet(name,{views:[{state:'frozen',ySplit:1}],pageSetup:{fitToPage:true,fitToWidth:1,fitToHeight:0,orientation:'landscape'}});
  s.addRows([headers,...rows]);
  for(const col of s.columns){
    col.width=Math.min(55,Math.max(15,...col.values.filter(Boolean).map(v=>String(v).length*2+5)));
    col.alignment={vertical:'middle',wrapText:true};
  }
  s.eachRow((row,i)=>{
    row.height=i===1?30:32;
    row.eachCell({includeEmpty:true},cell=>{
      const line={style:'thin',color:{argb:'FF9CABB9'}};
      cell.border={top:line,right:line,bottom:line,left:line};
      cell.font={name:'Microsoft YaHei',size:11,bold:i===1,color:{argb:i===1?'FFFFFFFF':'FF192C42'}};
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:i===1?'FF23394D':i%2?'FFEEF5F9':'FFFFFFFF'}};
    });
  });
  return s;
}
// Same rows for the printed form and the Excel report. Input stays on the original worksheet.
function formRows(plan){
  const ie=node?require('./ie'):root.IE;
  const symbols=['○','→','D','▽'],types=['operate','move','wait','hold'];
  const unit=plan.design.meta.unit,scale=factor(unit);
  const headers=['序号','工序','左手说明',unit,...symbols,...symbols.slice().reverse(),unit,'右手说明','用时 / 秒','备注与确认'];
  const values=plan.steps.map(({step:s},i)=>{
    const text=h=>[s[h+'Text']||s[h],s[h+'Target']].filter(Boolean).join(' ');
    const val=h=>plan.mod?s[h+'Mod']+' · '+s[h+'Count']:Number((s[h+'Seconds']/scale).toFixed(6));
    const marks=h=>types.map((t,j)=>t===ie.category(s[h])?['●','→','D','▽'][j]:'');
    return [i+1,s.title,text('left'),val('left'),...marks('left'),...marks('right').reverse(),val('right'),text('right'),s.seconds,
      [s.note,s.check&&'确认 · '+s.check].filter(Boolean).join('\n')];
  });
  const counts=Array.from({length:8},(_,i)=>values.filter(row=>row[i+4]).length);
  return {headers,values,counts};
}
function handReport(wb,plan){
  const {headers,values,counts}=formRows(plan),m=plan.design.meta;
  const sheet=wb.addWorksheet('双手作业分析表',{views:[{state:'frozen',ySplit:5,xSplit:2}],
    pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:5'}});
  [7,16,21,13,5,5,5,5,5,5,5,5,13,21,13,34].forEach((w,i)=>sheet.getColumn(i+1).width=w);
  function merged(row,segments){
    let start=1;
    for(const [width,v] of segments){
      if(width>1)sheet.mergeCells(row,start,row,start+width-1);
      sheet.getCell(row,start).value=v;start+=width;
    }
  }
  merged(1,[[16,'双手作业分析表']]);
  merged(2,[[3,'作业　'+plan.name],[5,'工站　'+(m.stationName||'—')],[5,'方法　'+(m.method||'—')],[3,'版次　'+plan.revision]]);
  merged(3,[[3,'研究者　'+(m.author||'—')],[5,'日期　'+(m.date||'—')],[5,'周期　'+plan.duration+' 秒'],[3,plan.mod?plan.mod+' MOD　·　1 MOD = 0.129 秒':'计时单位　'+m.unit]]);
  merged(4,[[2,'工序信息'],[6,'左手'],[6,'右手'],[2,'同步作业']]);
  sheet.addRows([headers,...values]);
  const last=sheet.rowCount+1;
  merged(last,[[4,'动作次数合计'],...counts.map(n=>[1,n]),[2,'周期 / 秒'],[1,plan.duration],[1,plan.mod?plan.mod+' MOD':'']]);
  merged(last+1,[[16,'○ 操作　　→ 移动　　D 等待　　▽ 持住　　　请在「双手作业」中编辑，重新导入并导出以更新本表。']]);
  const line={style:'thin',color:{argb:'FF738699'}};
  sheet.eachRow((row,i)=>{
    row.height=i===1?36:i<=5||i>=last?27:Math.max(38,18*String(row.getCell(16).value).split('\n').reduce((n,l)=>n+Math.ceil(l.length/16),0)+8);
    row.eachCell({includeEmpty:true},(c,j)=>{
      const title=i===1||i===4;
      c.border={top:line,right:line,bottom:line,left:line};
      c.font={name:'Microsoft YaHei',size:i===1?16:10,bold:i<=5||i===last,color:{argb:title?'FFFFFFFF':'FF16273B'}};
      c.fill={type:'pattern',pattern:'solid',fgColor:{argb:title?'FF22394F':i<=5||i===last?'FFE6EFF6':'FFFFFFFF'}};
      c.alignment={vertical:'middle',horizontal:j===16&&i>5&&i<last?'left':'center',wrapText:true};
    });
  });
}
async function encode(book){
  const plan=compile(book);
  const wb=new Excel.Workbook(),{design:d,hands}=book,fields=cols(hands,book.design.meta.unit==='MOD');
  const page=addSheet(wb,hands?'双手作业':'标准作业指导书',Object.values(fields),book.rows.map(r=>Object.keys(fields).map(k=>r[k]??'')));
  if(hands)for(const col of ['B','E'])page.dataValidations.add(col+'2:'+col+'201',{type:'list',formulae:['"'+W.actions.join(',')+'"'],showErrorMessage:true});
  if(hands)handReport(wb,plan);
  if(plan.mod){
    const summary=plan.steps.map(({step:s,end})=>[s.title,s.leftMod,s.leftCount,s.rightMod,s.rightCount,s.mod,s.seconds,end]);
    summary.push(['合计','','','','',plan.mod,plan.duration,plan.duration]);
    const analysis=addSheet(wb,'MOD 计算快照',['工序','左手代码','左手 MOD','右手代码','右手 MOD','本行 MOD','用时 (秒)','累计 (秒)'],summary);
    analysis.getRow(summary.length+1).font={bold:true,color:{argb:'FF026A59'}};
    analysis.addRow(['表格变更后，请重新导入软件计算，快照不作为输入。']);
  }
  const extended=d.parts?.length||d.fits?.length||d.profile.payload!==undefined;
  const tree=Parts.catalog(d).order;
  const multi=tree.some(p=>p.stage>1);
  const info=[['格式',multi?'LibRobot/3':extended?'LibRobot/2':'LibRobot/1'],['作业',book.name],['版次',book.revision],['时间单位',d.meta.unit],...Object.entries(metadata).map(([k,label])=>[label,d.meta[k]??''])];
  addSheet(wb,'表头',['字段','值'],info);
  addSheet(wb,'BOM',['代码','物料名称','用量','备注'],d.bom);
  if(extended){
    const profiles=(d.parts||[]).map(p=>[p.code,p.shape,p.w,p.shape==='长方体'?p.d:'',p.h,p.shape==='圆环'?p.bore:'',p.mass,p.color]);
    const lib=addSheet(wb,'零件库',Object.values(Parts.fields),profiles);
    const fit=addSheet(wb,'装配关系',Object.values(Parts.links),(d.fits||[]).map(f=>Object.keys(Parts.links).map(k=>f[k])));
    for(const [sheet,range,list] of [[lib,'B2:B201',Parts.shapes],[fit,'D2:D49',Parts.modes]])
      sheet.dataValidations.add(range,{type:'list',formulae:['"'+list.join(',')+'"'],showErrorMessage:true});
  }
  if(multi){
    addSheet(wb,'装配工艺树快照',['层级','装配区','底件','配件','方式','产出','高度 mm','重量 g','形成步骤','取用步骤'],
      tree.map(p=>[p.stage,p.zone,p.base,p.top,p.mode,p.code,p.h,p.mass,
        plan.steps.flatMap((f,i)=>f.moves.some(m=>m.output===p.code)?[i+1]:[]).join('、'),
        plan.steps.flatMap((f,i)=>f.moves.some(m=>m.delta<0&&m.code===p.code||m.consumed?.some(c=>c.code===p.code))?[i+1]:[]).join('、')]));
  }
  addSheet(wb,'作业域',Object.values(zoneFields),d.zones.map(z=>Object.keys(zoneFields).map(k=>z[k])));
  addSheet(wb,'设备',['项目','配置'],[...Object.entries(capabilities).map(([k,label])=>[label,k==='name'?d.profile[k]:d.profile[k]?'是':'否']),['工位 JSON',JSON.stringify(d.station)],['单手上限 g',d.profile.payload??'']]);
  const art=addSheet(wb,'配图',['首图为组装图，其余为步骤图'],[]);
  for(const [i,pic] of d.pictures.entries()){
    const id=wb.addImage({base64:pic,extension:pic.startsWith('data:image/png')?'png':'jpeg'});
    art.addImage(id,{tl:{col:0,row:i*13+1},ext:{width:300,height:240}});
  }
  addSheet(wb,'填表说明',['LibRobot  ·  模板 1'],[['MOD 示例 M4、G1、M3P2。H 保持，D 等待。双高注意动作须拆行。1 MOD = 0.129 秒。'],['目标填写区域编号或 @零件代码。抓取前先到料位，放置前先到装配位。'],['等待、保持、回位不填写目标。备用区仅用于补料。'],['区域类型为料位、装配、备用。补料方式为人工、备用、自动。'],['零件库中长方体填深度，圆环填孔径。颜色用 #RRGGBB。装配区初始留空，先放底件再放配件。'],['多级装配可将组合代码用作下级底件或配件。先到装配位再抓取，目标可填 @组合代码。工艺树快照仅供查阅。'],['请保留各工作表和表头。用软件的打印预览生成双手作业分析表或指导书。']]);
  return wb.xlsx.writeBuffer();
}
async function decode(bytes){
  if(bytes.byteLength>16000000)throw Error('工作簿超过 16 MB');
  const wb=new Excel.Workbook();
  await wb.xlsx.load(bytes);
  function read(name,fields){
    const sheet=wb.getWorksheet(name);
    if(!sheet||sheet.rowCount>201||sheet.columnCount>40)throw Error('缺少或超出模板范围 · '+name);
    const rows=[];
    for(let i=1;i<=sheet.rowCount;i++){
      const row=sheet.getRow(i),vals=fields.map((_,c)=>{
        const v=row.getCell(c+1).value;
        if(v instanceof Date)return v.toISOString().slice(0,10);
        if(v&&typeof v==='object')throw Error(name+' 第 '+i+' 行请粘贴为值');
        return String(v??'').trim();
      });
      if(i===1&&vals.some((s,k)=>s!==fields[k]))throw Error(name+' 表头不匹配');
      if(i>1&&vals.some(Boolean))rows.push(vals);
    }
    return rows;
  }
  const info=Object.fromEntries(read('表头',['字段','值']));
  if(!['LibRobot/1','LibRobot/2','LibRobot/3'].includes(info['格式'])||!['MOD','秒','分钟'].includes(info['时间单位']))throw Error('模板版本或时间单位无效');
  const hands=!!wb.getWorksheet('双手作业'),fields=cols(hands,info['时间单位']==='MOD');
  const obj=(keys,r)=>Object.fromEntries(Object.keys(keys).map((k,i)=>[k,r[i]]));
  const rows=read(hands?'双手作业':'标准作业指导书',Object.values(fields)).map(r=>obj(fields,r));
  const dev=Object.fromEntries(read('设备',['项目','配置']));
  const d=D.create(L.parse(JSON.parse(dev['工位 JSON'])));
  for(const [k,label] of Object.entries(capabilities)){
    if(k!=='name'&&!['是','否'].includes(dev[label]))throw Error('请核对设备能力 · '+label);
    d.profile[k]=k==='name'?dev[label]:dev[label]==='是';
  }
  if(dev['单手上限 g'])d.profile.payload=Number(dev['单手上限 g']);
  if(info['格式']!=='LibRobot/1'||wb.getWorksheet('零件库')||wb.getWorksheet('装配关系')){
    d.parts=read('零件库',Object.values(Parts.fields)).map(r=>{
      const p=obj(Parts.fields,r);
      for(const k of ['w','d','h','bore','mass'])p[k]=Number(p[k]);
      return p;
    });
    d.fits=read('装配关系',Object.values(Parts.links)).map(r=>obj(Parts.links,r));
  }
  d.meta.unit=info['时间单位'];
  if(!hands&&d.meta.unit==='MOD')throw Error('文字 SOP 请使用秒或分钟');
  for(const [k,label] of Object.entries(metadata))d.meta[k]=info[label]??'';
  d.bom=read('BOM',['代码','物料名称','用量','备注']);
  d.zones=read('作业域',Object.values(zoneFields)).map(r=>{
    const z=obj(zoneFields,r);
    for(const k of ['x','z','w','d','qty'])z[k]=z[k]===''?NaN:+z[k];
    return z;
  });
  for(const entry of wb.getWorksheet('配图')?.getImages()||[]){
    const img=wb.getImage(entry.imageId);
    d.pictures.push('data:image/'+img.extension+';base64,'+img.buffer.toString('base64'));
  }
  return {name:info['作业'],revision:info['版次'],hands,design:d,rows};
}
function example(station){return from(W.compile(W.sample),station,true)}
function assembly(){
  const design=D.create(L.standard());
  design.meta={unit:'MOD',product:'定位组件 A01',method:'垂直插接 · 示例编码',stationName:'AS-01'};
  design.profile.payload=250;
  design.bom=[['D1','定位套','1','底件'],['E1','导向销','1','配件']];
  design.parts=[
    {code:'D1',shape:'圆环',w:96,d:0,h:36,bore:42,mass:125,color:'#50B4EF'},
    {code:'E1',shape:'圆柱',w:40,d:0,h:72,bore:0,mass:82,color:'#FF904B'}
  ];
  design.zones=design.zones.filter(z=>z.id!=='T2');
  for(const z of design.zones){
    if(z.id==='T1')Object.assign(z,{name:'插接工位',x:0,z:335});
    else z.qty=3;
  }
  design.fits=[{zone:'T1',base:'D1',top:'E1',mode:'插接',output:'A01'}];
  const rows=[
    ['双手伸向料位','到料位','P1','M4','到料位','P2','M4'],
    ['抓取套与销','抓取','P1','G1','抓取','P2','G1'],
    ['移送定位套','到装配位','T1','M4','保持','','H'],
    ['放置底件','放置','T1','P2','保持','','H','确认定位套就位，孔口朝上'],
    ['左手退出','回位','','M4','保持','','H'],
    ['销对准孔位','等待','','D','到装配位','T1','M4'],
    ['垂直插接','等待','','D','放置','T1','P5','确认配件插入并就位'],
    ['右手回位','等待','','D','回位','','M4']
  ].map(([title,left,leftTarget,leftSeconds,right,rightTarget,rightSeconds,check=''])=>
    ({title,left,leftTarget,leftSeconds,right,rightTarget,rightSeconds,check}));
  return {name:'定位套与导向销装配',revision:'A',hands:true,design,rows};
}
function multistage(){
  const book=assembly(),d=book.design;
  book.name='定位组件 · 插接与加盖';
  d.meta.product='带盖定位组件 B01';d.meta.method='两级装配 · 示例编码';
  Object.assign(d.zones.find(z=>z.id==='T1'),{x:80,z:310});
  d.bom.push(['F1','防护盖','1','顶盖']);
  d.parts.push({code:'F1',shape:'圆柱',w:36,d:0,h:18,bore:0,mass:15,color:'#4BDEAB'});
  d.zones.push({id:'P3',name:'防护盖',kind:'料位',x:-240,z:236,w:112,d:112,code:'F1',qty:3,mode:'人工'},
    {id:'T2',name:'加盖工位',kind:'装配',x:-80,z:310,w:150,d:150,code:'',qty:0,mode:'人工'});
  d.fits.push({zone:'T2',base:'A01',top:'F1',mode:'叠放',output:'B01'});
  const steps=[
    ['移至组合与盖料位','到装配位','@A01','M4','到料位','@F1','M4'],
    ['取半成品与盖','抓取','@A01','G1','抓取','@F1','G1'],
    ['转运定位组件','到装配位','T2','M4','保持','','H'],
    ['放入定位组件','放置','T2','P2','保持','','H'],
    ['左手让位','回位','','M4','保持','','H'],
    ['对准销顶','等待','','D','到装配位','T2','M4'],
    ['放置防护盖','等待','','D','放置','T2','P2','确认防护盖居中且就位'],
    ['双手就绪','等待','','D','回位','','M4']
  ];
  for(const [title,left,leftTarget,leftSeconds,right,rightTarget,rightSeconds,check=''] of steps)
    book.rows.push({title,left,leftTarget,leftSeconds,right,rightTarget,rightSeconds,check});
  return book;
}
function chest(){
  const book=multistage();
  book.name='胸前装配 · 托持与单手补装';
  Object.assign(book.design.meta,{unit:'秒',method:'胸前插接与加盖 · 每步 1 秒仅供回放'});
  book.design.zones.find(z=>z.id==='T2').name='带盖组件暂存队列';
  book.rows=[
    ['双手伸向料位','到料位','到料位','P1','P2'],
    ['抓取套与销','抓取','抓取','P1','P2'],
    ['双手带至胸前','胸前托持','到胸前'],
    ['右手插入导向销','保持','手中装配','','@A01','确认左手仍托持定位组件'],
    ['右手伸向防护盖','保持','到料位','','P3'],
    ['单手取盖','保持','抓取','','P3'],
    ['右手带盖至胸前','保持','到胸前'],
    ['保持托持并加盖','保持','手中装配','','@B01','确认防护盖已居中'],
    ['移至暂存区','到装配位','回位','T2'],
    ['组合件入队','暂存','等待','T2'],
    ['左手回位','回位','等待']
  ].map(([title,left,right,leftTarget='',rightTarget='',check=''])=>
    ({title,left,right,leftTarget,rightTarget,leftSeconds:1,rightSeconds:1,check,note:'示意轨迹，每步 1 秒仅供回放。'}));
  return book;
}
const api={chest,multistage,assembly,formRows,example,from,compile,convert,encode,decode,cols,times,capabilities,zoneFields,metadata};
if(node)module.exports=api;else root.Sheets=api;
})(globalThis);
