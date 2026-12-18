/* Geometry in millimetres. A zone has a stable key and holds one SKU. */
(function(root){
'use strict';
const L=typeof module==='object'?require('./station-model'):root.Layout;
const Parts=typeof module==='object'?require('./parts'):root.Parts;
const sides=['left','right'],sideName=['左手','右手'];
const kinds=['料位','装配','备用'],modes=['人工','备用','自动'];
const need=(ok,msg)=>{if(!ok)throw new Error(msg)};
const integer=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
function create(station){
  const zones=[];
  for(const [i,s] of [1,-1].entries()){
    const loc=L.locations(station,s);
    for(const k of ['bin','tray']){
      const src=k==='bin',id=(src?'P':'T')+(i+1),[x,,z]=loc[k];
      zones.push({id,name:sideName[i]+(src?'料盒':'放置区'),kind:src?'料位':'装配',x:Math.round(x*1000),z:Math.round(z*1000),
        w:src?200:154,d:src?200:154,code:src?(i?'E1':'D1'):'',qty:+src,mode:'人工'});
    }
  }
  return {station:structuredClone(station),zones,profile:{name:'双臂 · 标准型',left:true,right:true,grip:true,press:true},
    meta:{unit:'秒'},bom:[['D1','蓝色件','1',''],['E1','橙色件','1','']],pictures:[]};
}
function resolve(d,key,label=''){
  const matches=d.zones.filter(z=>key?.startsWith('@')?(z.kind==='料位'?z.code:Parts.rule(d,z.id)?.output)===key.slice(1):z.id===key);
  need(matches.length===1,label+(matches.length?'该零件有多个料位，请指定区域':'未找到关联目标 '+(key||'（空）')+'，请重新绑定'));
  return matches[0];
}
function validate(d){
  need(d&&Array.isArray(d.zones)&&d.zones.length<=48,'最多 48 个区域');
  const st=L.parse(d.station);
  d.station=st;
  for(const q of st.items.filter(z=>L.extras.includes(z.type)))need(L.inside(st,q),'附加设备超出台面');
  const p=d.profile;
  need(typeof p?.name==='string'&&p.name.trim()&&['left','right','grip','press'].every(k=>typeof p[k]==='boolean'),'请检查机器人能力配置');
  const codes=new Set(),ids=new Set();
  need(Array.isArray(d.bom)&&d.bom.length<=200,'请检查 BOM');
  const key=v=>typeof v==='string'&&/^[\p{L}\d_.-]{1,24}$/u.test(v);
  for(const row of d.bom){
    need(Array.isArray(row)&&key(row[0])&&!codes.has(row[0])&&String(row[1]||'').trim()&&integer(+row[2],1,99999),'BOM 代码重复、名称为空或用量无效 · '+row[0]);
    codes.add(row[0]);
  }
  for(const [i,z] of d.zones.entries()){
    need(!['home','__proto__','constructor','prototype'].includes(z.id)&&key(z.id)&&!ids.has(z.id)&&typeof z.name==='string'&&z.name.trim()&&kinds.includes(z.kind)&&modes.includes(z.mode),'第 '+(i+1)+' 区编号重复或属性不完整');
    ids.add(z.id);
    need(integer(z.x,-1100,1100)&&integer(z.z,148,1148)&&integer(z.w,95,st.width)&&integer(z.d,95,st.depth)&&
      Math.abs(z.x)*2+z.w<=st.width&&z.z>=148+z.d/2&&z.z+z.d/2<=148+st.depth,z.id+' 尺寸或坐标越界，区域至少 95 × 95 mm');
    need(integer(z.qty,0,99999)&&(!z.code||codes.has(z.code))&&(z.code||(!z.qty&&z.kind==='装配')),z.id+' 请检查 BOM 关联和库存');
    for(const q of d.zones.slice(0,i).concat(st.items.filter(v=>L.extras.includes(v.type)).map(v=>({...v,...L.footprint(v)}))))
      need(2*Math.abs(q.x-z.x)>=q.w+z.w||2*Math.abs(q.z-z.z)>=q.d+z.d,z.id+' 与 '+(q.id||L.types[q.type].name)+' 重叠');
  }
  need(['秒','分钟','MOD'].includes(d.meta?.unit),'时间单位应为 MOD、秒或分钟');
  need(Array.isArray(d.pictures)&&d.pictures.length<=8&&d.pictures.every(pic=>typeof pic==='string'&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(pic)&&pic.length<=2200000),'作业图仅支持本地 PNG / JPEG');
  Parts.validate(d,codes);
  return d;
}
function bind(step,h,state,d,label){
  const action=step[h],key=step[h+'Target'],p=d.profile;
  need(action==='等待'||p[h],label+p.name+' 未启用此手臂');
  if(['放置','抓取','保持'].includes(action))need(p.grip,label+'当前机器人不支持抓握');
  if(action==='按压')need(p.press,label+'当前机器人不支持按压');
  const a={...state};
  if(action==='到胸前'||action==='胸前托持'){
    need(!key&&state.part,label+action+'需先抓取零件，目标留空');
    a.position=(action==='胸前托持'?'$base-':'$top-')+h;
    return a;
  }
  if(action==='手中装配')return a; // Check both hands together once bound.
  if(action==='回位'||action==='等待'||action==='保持'){
    need(!key,label+action+'无需目标，请清空关联');
    if(action==='回位')a.position='home';
    return a;
  }
  const z=resolve(d,key,label);
  need(z.kind!=='备用',label+'备用区仅用于补料');
  if(['到料位','到装配位'].includes(action)){
    need(z.kind===(action==='到料位'?'料位':'装配'),label+'动作与区域类型不匹配');
    a.position=z.id;
  }else{
    need(state.position===z.id,label+'请先移动到 '+z.id);
    if(action==='抓取'){
      const code=z.kind==='料位'?z.code:Parts.rule(d,z.id)?.output;
      need(!state.part&&code,label+'请空手在料位或已产出组合件的装配区抓取');
      Parts.checkPick(d,code,label);a.part=code;delete a.formed;
    }else if(action==='暂存'){
      need(state.part&&Parts.rule(d,z.id)?.output===state.part,label+'请将组合件暂存至对应装配区');
      a.part='';
    }else if(action==='放置'){
      need(state.part&&z.kind==='装配'&&(!z.code||z.code===state.part),label+'请将持有的零件放至匹配的装配区');
      const part=Parts.item(d,state.part);
      if(part)Parts.footprint(z,part);
      a.part='';
    }else need(action==='按压'&&!state.part&&z.kind==='装配',label+'需空手在装配区按压');
  }
  if(!a.part)delete a.formed;
  return a;
}
function assemble(step,state,d,label){
  const hand=sides.find(h=>step[h]==='手中装配');
  if(!hand)return;
  const holder=hand==='left'?'right':'left';
  const id=resolve(d,step[hand+'Target'],label).id,fit=Parts.rule(d,id);
  need(fit,label+'手中装配需绑定装配关系，可填 @组合代码');
  need(step[holder]==='保持'&&state[holder].position==='$base-'+holder&&state[hand].position==='$top-'+hand,
    label+'底件手需先「胸前托持」并保持，配件手需先「到胸前」');
  need(state[holder].part===fit.base&&state[hand].part===fit.top,label+'需托持 '+fit.base+' 并装入 '+fit.top);
  Parts.checkPick(d,fit.output,label);
  // A combination retrieved from a pad was already counted at pickup.
  const consumed=[holder,hand].filter(h=>state[h].formed).map(h=>({hand:h,code:state[h].part}));
  state[holder].part=fit.output;
  state[holder].formed=true;
  state[hand].part='';
  delete state[hand].formed;
  return {id,hand,holder,consumed,output:fit.output,at:step[hand+'Seconds']/2,delta:0};
}
function initial(d){return Object.fromEntries(d.zones.map(z=>[z.id,{code:z.code,qty:z.qty}]))}
function moves(frame){
  if(frame.join)return [frame.join];
  return sides.flatMap(h=>{
    const action=frame.step[h];
    if(!['抓取','放置','暂存'].includes(action))return [];
    const pick=action==='抓取';
    return [{hand:h,id:frame.after[h].position,code:(pick?frame.after:frame.before)[h].part,delta:pick?-1:1,
      at:frame.step[h+'Seconds']/2,...(action==='暂存'?{queue:true}:{})}];
  }).sort((a,b)=>a.at-b.at);
}
function simulate(plan){
  const d=plan.design,stock=initial(d);
  const warnings=[],made=new Set();
  for(const [i,f] of plan.steps.entries()){
    const at='第 '+(i+1)+' 步 · ';
    need(f.after.left.position==='home'||f.after.left.position!==f.after.right.position,at+'双手占用同一区域');
    for(const role of ['$base-','$top-'])need(!sides.every(h=>f.after[h].position===role+h),at+'双手不能同时占用同一胸前位置');
    f.design=d;f.stock=structuredClone(stock);f.moves=moves(f);
    for(const m of f.moves){
      const bin=stock[m.id];
      if(m.delta<0&&!bin.qty&&!Parts.rule(d,m.id)){
        const z=resolve(d,m.id),other=reserve(d,stock,z);
        if(other)stock[other.id].qty--;
        else if(z.mode!=='自动')warnings.push(at+m.id+' 缺料，需人工补料');
        bin.qty++;f.stock[m.id].qty++;
        if(other)f.stock[other.id].qty--;
      }
      const output=Parts.apply(d,bin,m,at);
      if(output){made.add(m.id);m.output=output.output}
    }
  }
  for(const f of d.fits||[]){
    need(!stock[f.zone].base,f.zone+' 缺少配件 '+f.top+'，请补全装配步骤');
    need(made.has(f.zone),f.zone+' 未执行装配，请检查放置目标');
  }
  plan.warnings=warnings;
}
function reserve(d,stock,z){
  return z.mode==='备用'&&d.zones.find(q=>q.kind==='备用'&&q.code===z.code&&stock[q.id].qty>0);
}
function supply(r,z,source){
  const bin=r.stock[z.id];
  if(source)r.stock[source.id].qty--;
  bin.qty++;
  r.record('补料');
  Object.assign(r.events.at(-1),{from:source?.id||z.mode==='自动'&&'仿真自动'||'人工',to:z.id,code:z.code,qty:1,remaining:bin.qty});
}
function prepare(r){
  if(!r.stock)return;
  for(const m of r.current.moves){
    if(m.delta>=0||m.at<=r.offset||r.stock[m.id].qty)continue;
    need(!Parts.rule(r.plan.design,m.id),m.id+' 缺少上游组合件');
    const z=resolve(r.plan.design,m.id),other=reserve(r.plan.design,r.stock,z);
    if(other||z.mode==='自动')supply(r,z,other);
    else{r.shortage=z.id;r.status='shortage';r.record('等待补料');r.events.at(-1).zone=z.id;return}
  }
}
function replenish(r){
  if(r.status!=='shortage')return;
  supply(r,resolve(r.plan.design,r.shortage));
  r.shortage=null;r.status='paused';prepare(r);
}
function transfer(r,end){
  if(!r.stock)return;
  for(const m of r.current.moves){
    if(m.at<=r.offset||m.at>end)continue;
    const bin=r.stock[m.id];
    const fit=Parts.apply(r.plan.design,bin,m);
    const time={seconds:+(r.current.start+m.at).toFixed(4),elapsed:+((r.cycle-1)*r.plan.duration+r.current.start+m.at).toFixed(4)};
    if(m.delta){
      r.record(m.delta<0?(Parts.rule(r.plan.design,m.id)?'组合取用':'取料'):m.queue?'暂存':'放料');
      Object.assign(r.events.at(-1),time,{code:m.code,qty:1,
        from:m.delta<0?m.id:m.hand,to:m.delta<0?m.hand:m.id,remaining:bin.base?1:fit?undefined:bin.qty});
    }
    if(fit){
      for(const {code,hand} of m.consumed||[]){
        r.record('组合取用');
        Object.assign(r.events.at(-1),time,{code,from:hand,to:fit.output,qty:1});
      }
      r.record('组合形成');
      Object.assign(r.events.at(-1),time,{code:fit.output,from:fit.base+' + '+fit.top,to:m.holder||m.id,qty:1,remaining:m.holder?undefined:bin.qty});
    }
  }
}
const api={prepareParts:Parts.prepare,create,kinds,modes,resolve,validate,bind,assemble,simulate,initial,reserve,prepare,replenish,transfer};
if(typeof module==='object')module.exports=api;else root.Domain=api;
})(globalThis);
