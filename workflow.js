/* Offline SOP reader and deterministic two-hand scheduler. */
(function(root) {
  'use strict';
  const Mod=typeof module==='object'?require('./mod'):root.Mod;
  const D=typeof module==='object'?require('./domain'):root.Domain;
  const Batch=typeof module==='object'?require('./batch'):root.Batch;
  const actions=['等待','保持','到料位','抓取','到装配位','放置','按压','回位','胸前托持','到胸前','手中装配','暂存'];
  const hands=['left','right'];
  const titles={left:'左手',right:'右手'};
  const columns=['工序','时长秒','左手','右手','作业说明','确认项'];
  const sample={name:'双件配套装盘',revision:'A01',steps:[
    ['双手取位',2,'到料位','到料位','两手分别移到对应颜色的料盒上方。'],
    ['同步抓取',1.5,'抓取','抓取','夹取蓝色件和橙色件。','核对两侧物料颜色和数量'],
    ['移送至托盘',2.5,'到装配位','到装配位','双手平移到中央托盘的两个定位槽。'],
    ['左手放件',1.5,'放置','保持','先放入蓝色件，右手保持夹持。'],
    ['右手放件',1.5,'等待','放置','右手放入橙色件。','确认两件分别落入对应槽位'],
    ['双手回位',2,'回位','回位','双手离开托盘，回到初始位置。']
  ].map(([title,seconds,left,right,note,check=''])=>({title,seconds,left,right,note,check}))};
  const inspection={name:'来料外观检查',revision:'B01',steps:[
    {title:'核对料号',seconds:3,note:'将实物标签与本批工单逐项核对。',check:'料号、批次与工单一致'},
    {title:'外观检查',seconds:5,note:'按工位样件检查外观，记录发现的异常。',check:'外观检查通过'},
    {title:'记录结果',seconds:2,note:'将本批检查结果填入现场检验记录。',check:'检验记录已填写'}
  ]};
  function fail(message){throw new Error(message)}
  function field(v,label,max=120,required=false) {
    if(typeof v!=='string'||v.length>max||(required&&!v.trim())) fail(label+'应为'+(required?'非空':'')+'文本，最多 '+max+' 字');
    return v.trim();
  }
  // CSV handles UTF-8 BOM, escaped quotes, CRLF, quoted line breaks and Excel TSV paste.
  function rowsFromText(text) {
    const separator=text.split(/\r?\n/,1)[0].includes('\t')?'\t':',';
    let quoted=false, closed=false, value='', row=[];
    const rows=[];
    for(let i=0;i<=text.length;i++){
      const c=text[i]??'\n';
      if(quoted){
        if(c==='"'){
          if(text[i+1]==='"'){value+='"';i++}
          else {quoted=false;closed=true}
        } else value+=c;
      } else if(c===separator||c==='\n'||c==='\r'){
        row.push(value.trim()); value='';closed=false;
        if(c!==separator){
          if(row.some(Boolean)) rows.push(row);
          row=[];
          if(c==='\r'&&text[i+1]==='\n') i++;
        }
      } else if(c==='"'&&!value&&!closed) quoted=true;
      else if(closed||c==='"') fail('表格引号格式错误，请检查第 '+(rows.length+1)+' 行');
      else value+=c;
    }
    if(quoted) fail('表格中存在未闭合的引号');
    return rows;
  }
  function parse(text,name='导入作业',revision='01'){
    if(typeof text!=='string'||text.length>512000) fail('文件为空或超过 500 KB');
    // A trailing tab is a real (empty) confirmation cell in a pasted worksheet.
    text=text.replace(/^\uFEFF/,'').replace(/^[ \r\n]+|[ \r\n]+$/g,'');
    if(text.startsWith('{')||text.startsWith('[')){
      let raw;
      try {raw=JSON.parse(text)} catch {fail('JSON 格式错误，请检查引号、括号和逗号')}
      return compile(raw);
    }
    const [headers,...rows]=rowsFromText(text);
    if(!headers || !['工序','时长秒'].every(k=>headers.includes(k))) fail('表头必须包含「工序」和「时长秒」');
    if(headers.includes('左手')!==headers.includes('右手')) fail('请同时提供左手和右手两列');
    if(new Set(headers).size!==headers.length||headers.some(k=>!columns.includes(k))) fail('表头重复或无法识别，请使用模板中的列名');
    const steps=rows.map((row,i)=>{
      if(row.length!==headers.length) fail('第 '+(i+1)+' 步列数与表头不一致');
      const [title,duration,left,right,note,check]=columns.map(k=>row[headers.indexOf(k)]);
      return {title,seconds:/^\d+(\.\d+)?$/.test(duration)?Number(duration):NaN,left,right,note,check};
    });
    return compile({name,revision,steps});
  }
  function initial(){
    return {position:'home',part:'bin'};
  }
  function advance(previous,action,label) {
    const state={...previous};
    switch(action) {
      case '到料位': state.position='bin';break;
      case '到装配位':state.position='tray';break;
      case '回位':state.position='home';break;
      case '抓取':
        if(state.position==='home'||state.part!==state.position) fail(label+'抓取前需先到有物料的位置');
        state.part='hand';break;
      case '放置':
        if(state.part!=='hand'||state.position==='home') fail(label+'放置前需先抓取并移到目标位置');
        state.part=state.position;break;
      case '按压':
        if(state.position!=='tray'||state.part==='hand') fail(label+'按压前需空手到装配位');
        break;
      case '等待':case '保持':break;
      default:fail(label+'无法识别动作「'+action+'」');
    }
    return state;
  }
  function compile(raw) {
    if(!raw||!Array.isArray(raw.steps)||!raw.steps.length||raw.steps.length>200) fail('请提供 1 至 200 个工序');
    const name=field(raw.name,'作业名称',60,true);
    const revision=field(raw.revision??'01','版本',24,true);
    const hasHands=raw.steps.some(s=>s?.left!==undefined||s?.right!==undefined);
    const design=raw.design?D.validate(structuredClone(raw.design)):null;
    if(!hasHands&&design?.fits?.length)fail('装配关系需要双手作业与放置步骤');
    if(design)D.prepareParts(design);
    const precision=design?1000:100;
    const state={left:initial(),right:initial()};
    if(design)state.left.part=state.right.part='';
    const waiting={left:0,right:0};
    let duration=0;
    const steps=raw.steps.map((s,i)=>{
      const prefix='第 '+(i+1)+' 步 · ';
      if(!s||typeof s!=='object'||Array.isArray(s)) fail(prefix+'工序格式无效');
      if(Object.keys(s).some(k=>!['title','seconds','left','right','note','check'].includes(k)&&!(design&&hasHands&&(/^(left|right)(Target|Seconds|Text|Mod|Count)$/.test(k)||k==='mod')))) fail(prefix+'存在未知字段，请对照模板');
      const mod=design?.meta.unit==='MOD'&&hasHands?Mod.timing(s,prefix):null;
      if(mod)s={...s,...mod};
      const title=field(s.title,prefix+'工序',60,true),seconds=s.seconds;
      if(!Number.isFinite(seconds)||seconds<.1||seconds>3600||Math.abs(seconds*precision-Math.round(seconds*precision))>1e-7) fail(prefix+'时长应为 0.1 至 3600 秒，最多'+(design?'三':'两')+'位小数');
      const step={title,seconds,...mod,note:field(s.note??'',prefix+'作业说明',500),check:field(s.check??'',prefix+'确认项',200)};
      const before={...state};
      for(const hand of hands){
        const action=hasHands?field(s[hand],prefix+titles[hand],20,true):'等待';
        if(hasHands) step[hand]=action;
        if(design&&hasHands){
          const label=prefix+titles[hand],time=s[hand+'Seconds']??seconds;
          if(!actions.includes(action))fail(label+'未知动作');
          if(!Number.isFinite(time)||time<.1||time>seconds||Math.abs(time*precision-Math.round(time*precision))>1e-7)fail(label+'用时无效');
          step[hand+'Seconds']=time;
          step[hand+'Target']=field(s[hand+'Target']??'',label+'目标',25);
          step[hand+'Text']=field(s[hand+'Text']??'',label+'说明',160);
          state[hand]=D.bind(step,hand,state[hand],design,label);
          if(action!=='等待')waiting[hand]+=seconds-time;
        }else state[hand]=advance(state[hand],action,prefix+titles[hand]);
        if(action==='等待') waiting[hand]+=seconds;
      }
      const join=design&&hasHands?D.assemble(step,state,design,prefix):null;
      const start=duration;
      duration=Math.round((duration+seconds)*1000)/1000;
      return {step,before,after:{...state},start,end:duration,...(join?{join}:{})};
    });
    const plan={name,revision,steps,duration,waiting,hasHands};
    if(design){
      plan.design=design;
      if(hasHands)D.simulate(plan);
      if(hasHands&&design.meta.unit==='MOD')plan.mod=steps.reduce((n,f)=>n+f.step.mod,0);
    }
    return plan;
  }
  function documentOf(plan) {
    return {name:plan.name,revision:plan.revision,steps:plan.steps.map(x=>x.step),...(plan.design?{design:structuredClone(plan.design)}:{})};
  }
  function csv(plan, spreadsheet=true) {
    const quote=v=>{
      const t=String(v);
      return '"'+(spreadsheet && /^[=+@-]/.test(t)?"'":'')+t.replaceAll('"','""')+'"';
    };
    const pick=arr=>plan.hasHands?arr:[arr[0],arr[1],arr[4],arr[5]];
    return [pick(columns),...plan.steps.map(({step:s})=>pick([s.title,s.seconds,s.left,s.right,s.note,s.check]))]
      .map(row=>row.map(quote).join(',')).join('\r\n');
  }
  class Runner {
    constructor(plan){this.plan=plan;this.target=1;this.reset()}
    get canConfigure(){return this.status==='ready'&&this.events.every(e=>e.event==='料位移动')}
    configure(count){
      if(!this.canConfigure)fail('先保存记录并复位，再修改批次');
      Batch.validate(this.plan,count);this.target=count;
    }
    reset(){
      this.index=0;this.offset=0;this.status='ready';this.once=false;this.events=[];this.correction=null;
      this.cycle=1;this.completed=0;
      this.shortage=null;this.stock=this.plan.design&&this.plan.hasHands?D.initial(this.plan.design):null;
    }
    get current(){return this.plan.steps[this.index]}
    get time(){return this.current.start+this.offset}
    get elapsed(){return +((this.cycle-1)*this.plan.duration+this.time).toFixed(4)}
    record(event){
      this.events.push({cycle:this.cycle,elapsed:this.elapsed,step:this.index+1,title:this.current.step.title,event,seconds:+this.time.toFixed(3),at:new Date().toISOString()});
    }
    play(once=false){
      if(['check','done','running','rejected','shortage'].includes(this.status)) return;
      this.once=once;this.status='running';this.record(once?'单步':'播放');D.prepare(this);
    }
    pause(){if(this.status==='running'){this.status='paused';this.record('暂停')}}
    tick(dt){
      if(this.status!=='running'||!Number.isFinite(dt)||dt<=0) return;
      while(dt>0 && this.status==='running'){
        const remaining=this.current.step.seconds-this.offset;
        D.transfer(this,dt+1e-9<remaining?this.offset+dt:this.current.step.seconds);
        if(dt+1e-9<remaining){this.offset+=dt;return}
        dt-=remaining;this.offset=this.current.step.seconds;
        if(this.current.step.check){this.status='check';this.record('等待确认');return}
        this.next();
      }
    }
    confirm(ok){
      if(this.status!=='check') return;
      this.record(ok?'人工通过':'人工驳回');
      if(ok) this.next();
      else this.status='rejected';
    }
    next(){
      this.record('工序完成');
      if(this.index===this.plan.steps.length-1){
        this.completed++;
        if(this.completed===this.target){this.status='done';return}
        this.cycle++;this.index=0;this.offset=0;this.correction=null;
        this.record('进入下一轮');
      }else{this.index++;this.offset=0}
      this.status=this.once?'paused':'running';
      if(!this.once)D.prepare(this);
    }
  }
  const api={actions,hands,titles,sample,inspection,compile,parse,rowsFromText,csv,documentOf,Runner};
  if(typeof module!=='undefined') module.exports=api;else root.Work=api;
})(globalThis);
