/* Optional BOM profiles in mm/g. All assembly placements are vertical, centred on one zone. */
(function(root){
'use strict';
const shapes=['长方体','圆柱','圆环'],modes=['插接','叠放'];
const fields={code:'零件代码',shape:'形状',w:'宽或外径 mm',d:'深 mm',h:'高 mm',bore:'孔径 mm',mass:'单重 g',color:'颜色 HEX'};
const links={zone:'装配区',base:'底件',top:'配件',mode:'方式',output:'组合代码'};
const find=(d,code)=>d?.parts?.find(p=>p.code===code);
const rule=(d,id)=>d?.fits?.find(f=>f.zone===id);
const need=(condition,msg)=>{if(!condition)throw Error(msg)};
const valid=n=>Number.isFinite(n)&&n>=.001&&n<=1000000;
const depth=p=>p.shape==='长方体'||p.layers?p.d:p.w;
const round=n=>Number(n.toFixed(6));
function profile(p){
  const at=p.code+' · ';
  need(shapes.includes(p.shape)&&valid(p.w)&&valid(depth(p))&&valid(p.h)&&p.h<=120,at+'请检查形状与尺寸，高度须在 0.001 至 120 mm 之间');
  need(valid(p.mass),at+'单重须在 0.001 至 1000000 g 之间');
  need(typeof p.color==='string'&&/^#[0-9a-f]{6}$/i.test(p.color),at+'颜色请使用 #RRGGBB');
  if(p.shape==='圆环')need(valid(p.bore)&&p.bore<p.w,at+'孔径必须大于零且小于外径');
}
function footprint(z,p){
  need(p.w<=z.w&&depth(p)<=z.d,z.id+' 容不下 '+p.code+'，需要 '+p.w+' × '+depth(p)+' mm');
}
// Resolve a DAG once per compiled plan. Draft edits always rebuild from their current values.
const compiled=new WeakMap();
function layers(p){return p?.layers||(p?[{p,level:0}]:[])}
function catalog(d){
  const items=new Map((d.parts||[]).map(p=>[p.code,p])),recipes=new Map(),path=[],order=[];
  for(const f of d.fits||[]){
    need(f?.output&&!recipes.has(f.output)&&!items.has(f.output),'组合代码为空、无效或重复 · '+f?.output);
    recipes.set(f.output,f);
  }
  function visit(code){
    if(items.has(code))return items.get(code);
    const f=recipes.get(code);
    need(f,'未定义零件或上游组合 · '+code);
    need(!path.includes(code),'装配循环引用 · '+[...path,code].join(' → '));
    path.push(code);
    const a=visit(f.base),b=visit(f.top);
    path.pop();
    const m=combine(f,a,b);
    const bottom=layers(a),top=layers(b);
    need(bottom.length+top.length<=200,code+' 的展开零件数超过 200，请检查装配关系');
    const item={code,shape:'组合件',w:a.w,d:depth(a),h:m.height,mass:m.mass,
      stage:1+Math.max(a.stage||0,b.stage||0),zone:f.zone,base:f.base,top:f.top,
      surface:b.surface||b,clearance:m.clearance,mode:f.mode,
      layers:[...bottom,...top.map(({p,level})=>({p,level:round(level+m.offset)}))]};
    items.set(code,item);order.push(item);return item;
  }
  for(const code of recipes.keys())visit(code);
  return {items,order};
}
function prepare(d){compiled.set(d,catalog(d))}
function item(d,code){
  if(!d||!code)return;
  return compiled.get(d)?.items.get(code)||find(d,code)||(d.fits?.length?catalog(d).items.get(code):undefined);
}
function measure(d,f){
  return combine(f,item(d,f.base),item(d,f.top));
}
function combine(f,a,b){
  const at=(f.zone||'装配区')+' · ';
  need(a&&b,at+'请先为底件和配件建立零件参数');
  need(a!==b&&modes.includes(f.mode),at+'请选择两种不同的零件和装配方式');
  if(!a.layers)profile(a);
  if(!b.layers)profile(b);
  const insert=f.mode==='插接';
  if(insert){
    need(a.shape==='圆环'&&b.shape==='圆柱',at+'插接需要圆环底件与圆柱配件');
    need(a.bore>b.w,at+'孔径 '+a.bore+' mm 必须大于轴径 '+b.w+' mm');
    need(b.h>=a.h,at+'本示例模型要求轴长不小于底件高度');
  }else{
    need(b.w<=a.w&&depth(b)<=depth(a),at+'配件超出底件的矩形包络');
    const support=a.surface||a;
    if(a.layers)need(b.w<=support.w&&depth(b)<=depth(support),at+'配件超出半成品顶部支承面');
    if(support.shape==='圆环'){
      const foot=layers(b)[0].p;
      const span=foot.shape==='长方体'?Math.hypot(foot.w,foot.d):foot.w;
      need(span>support.bore,at+'配件会落入底件孔内，不能直接叠放');
    }
    need(a.h+b.h<=120,at+'叠放总高不能超过 120 mm');
  }
  return {a,b,offset:insert?0:a.h,height:insert?b.h:round(a.h+b.h),mass:round(a.mass+b.mass),
    clearance:insert?round(a.bore-b.w):null};
}
function validate(d,codes){
  need((d.parts===undefined||Array.isArray(d.parts)&&d.parts.length<=200)&&
    (d.fits===undefined||Array.isArray(d.fits)&&d.fits.length<=48),'零件库或装配关系格式错误');
  const parts=new Set(),used=new Set(),outputs=new Set();
  if(d.profile.payload!==undefined)need(valid(d.profile.payload),'请检查单手负载上限 g');
  for(const p of d.parts||[]){
    need(codes.has(p?.code)&&!parts.has(p.code),'零件代码重复或不在 BOM 中 · '+p?.code);
    parts.add(p.code);profile(p);
    for(const z of d.zones)if(z.code===p.code)footprint(z,p);
  }
  for(const f of d.fits||[]){
    const z=d.zones.find(z=>z.id===f?.zone);
    need(z?.kind==='装配'&&!z.code&&!z.qty&&!used.has(z.id),'请选择未绑定零件、库存为零的独立装配区 · '+f?.zone);
    need(typeof f.output==='string'&&/^[\p{L}\d_.-]{1,24}$/u.test(f.output)&&!codes.has(f.output)&&!outputs.has(f.output),'组合代码为空、无效或重复 · '+f.output);
    used.add(z.id);outputs.add(f.output);
  }
  for(const p of catalog(d).order)footprint(d.zones.find(z=>z.id===p.zone),p);
}
function checkPick(d,code,at){
  if(d.profile.payload===undefined)return;
  const p=item(d,code);
  need(p,at+code+' 缺少单重，无法检查负载');
  need(p.mass<=d.profile.payload,at+code+' 单重 '+p.mass+' g 超过单手负载上限 '+d.profile.payload+' g');
}
// Compile, replay, batch forecasts and preview all apply this same stock transition.
function apply(d,bin,m,at=''){
  const f=rule(d,m.id);
  if(m.holder)return f; // Both inputs were already picked. Output stays in hand.
  if(m.queue){
    need(!bin.base,at+m.id+' 尚有待装底件');
    bin.code=m.code;bin.qty++;bin.queued=(bin.queued||0)+1;return;
  }
  if(f&&m.delta<0){
    need(!bin.base&&bin.qty>0&&bin.code===f.output&&m.code===f.output,at+m.id+' 尚无可取的 '+f.output+'，请先完成上游装配');
    if(bin.queued===bin.qty){
      bin.queued--;
      if(!bin.queued)delete bin.queued;
    }
    bin.qty--;return;
  }
  if(!f){
    need(!bin.qty||bin.code===m.code,at+m.id+' 已有不同零件');
    bin.code=m.code;bin.qty+=m.delta;return;
  }
  if(!bin.base){
    need(m.code===f.base,at+m.id+' 请先放入底件 '+f.base);
    bin.base=m.code;bin.code=f.output;return;
  }
  need(m.code===f.top,at+m.id+' 等待配件 '+f.top);
  delete bin.base;bin.qty++;return f;
}
const api={catalog,prepare,item,layers,shapes,modes,fields,links,depth,profile,find,rule,measure,validate,checkPick,footprint,apply};
if(typeof module==='object')module.exports=api;else root.Parts=api;
})(globalThis);
