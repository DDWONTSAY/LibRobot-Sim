'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const P=require('./parts'),S=require('./sheets'),W=require('./workflow'),C=require('./workcell3d'),B=require('./batch');
const Excel=require('./vendor/exceljs.min.js');
function invalid(change,why){
  const b=S.assembly();change(b.design,b);
  assert.throws(()=>S.compile(b),why);
}
test('profiles, mass limits, footprints, association keys and order are checked',()=>{
  invalid(d=>d.parts[0].bore=40,/轴径/);
  invalid(d=>d.parts[1].h=30,/轴长/);
  invalid(d=>d.parts[0].shape='长方体',/尺寸/);
  invalid(d=>d.parts[1].mass=251,/第 2 步.*负载/);
  invalid(d=>d.parts[1].color='#123',/颜色/);
  invalid(d=>d.parts[0].w=160,/T1 容不下/);
  invalid(d=>d.parts[1].code='D1',/重复/);
  invalid(d=>d.fits[0].output='D1',/组合代码/);
  invalid(d=>d.fits[0].zone='P1',/独立装配区/);
  invalid(d=>d.fits.push({...d.fits[0],output:'A02'}),/独立装配区/);
  invalid(d=>{d.zones[0].code='E1';d.zones[2].code='D1'},/第 4 步.*先放入底件/);
  invalid(d=>d.zones[2].code='D1',/第 7 步.*等待配件/);
  invalid((d,b)=>b.rows.splice(4),/缺少配件/);
  const old=S.example();old.design.profile.payload=200;
  assert.throws(()=>S.compile(old),/缺少单重/);
});
test('vertical insertion and stacking use the right contact heights and nominal gap',()=>{
  const b=S.assembly(),d=b.design,f=d.fits[0];
  const p=S.compile(b),m=P.measure(d,f);
  assert.equal(m.mass,207);assert.equal(m.height,72);assert.equal(m.clearance,2);
  assert.equal(p.mod,28);assert.equal(p.duration,3.612);assert.ok(C.validatePath(p)>0);
  const y=(p,i,h)=>Math.round(1000*C.handPose(p.steps[i],h,.5).object[1]);
  assert.equal(y(p,1,'left'),934);assert.equal(y(p,3,'left'),934);
  assert.equal(y(p,1,'right'),952);assert.equal(y(p,6,'right'),952);
  f.mode='叠放';
  assert.throws(()=>S.compile(b),/落入/);
  Object.assign(d.parts[0],{shape:'长方体',d:72,bore:0});
  const stack=S.compile(b);
  assert.equal(y(stack,6,'right'),988);assert.equal(P.measure(d,f).height,108);
  d.parts[1].h=90;assert.throws(()=>S.compile(b),/总高/);
  d.parts[1].w=90;assert.throws(()=>S.compile(b),/矩形包络/);
});
test('reject and reset preserve the distinction between a base, an assembled pair and a finished cycle',async()=>{
  const r=new W.Runner(S.compile(S.assembly()));
  r.configure(3);r.play();r.tick(10);
  assert.equal(r.status,'check');assert.deepEqual(r.stock.T1,{code:'A01',qty:0,base:'D1'});
  const wb=new Excel.Workbook();await wb.xlsx.load(await B.workbook(r));
  assert.equal(wb.getWorksheet('区域库存').getCell('H3').value,'D1');
  r.confirm(true);r.tick(10);assert.equal(r.stock.T1.qty,1);
  r.confirm(false);assert.equal(r.status,'rejected');assert.equal(r.completed,0);
  r.play();r.tick(20);assert.equal(r.stock.T1.qty,1);
  r.reset();assert.deepEqual(r.stock.T1,{code:'',qty:0});
});
test('multi-cycle simulation agrees with forecast and does not double-count partial moves',()=>{
  const p=W.compile(W.documentOf(S.compile(S.assembly()))),r=new W.Runner(p);
  r.configure(3);r.play();
  for(let i=0;i<150&&r.status!=='done';i++){
    r.tick(.13);
    if(r.status==='check')r.confirm(true);
    else if(r.status==='running'){r.pause();r.play()}
  }
  assert.equal(r.status,'done');assert.equal(r.elapsed,10.836);
  assert.deepEqual(r.stock,B.forecast(p,3).stock);assert.deepEqual(r.stock.T1,{code:'A01',qty:3});
  const made=r.events.filter(e=>e.event==='组合形成');
  assert.deepEqual(made.map(e=>e.remaining),[1,2,3]);
  assert.equal(made[0].from,'D1 + E1');assert.equal(made[0].seconds,2.7735);
  assert.equal(B.report(r).approved,6);
});
test('XLSX profiles round-trip, old jobs run, missing relationship worksheets fail closed',async()=>{
  const source=S.assembly(),b=await S.decode(await S.encode(source));
  assert.deepEqual(b.design.parts,source.design.parts);
  assert.deepEqual(b.design.fits,source.design.fits);assert.equal(b.design.profile.payload,250);
  assert.equal(S.compile(b).mod,28);
  for(const [file,mod] of [['assembly',28],['two-hand-MOD',17],['SOP',undefined]]){
    const plan=S.compile(await S.decode(fs.readFileSync('samples/'+file+'.xlsx')));
    assert.equal(plan.mod,mod);
  }
  const wb=new Excel.Workbook();await wb.xlsx.load(await S.encode(source));
  wb.removeWorksheet(wb.getWorksheet('装配关系').id);
  await assert.rejects(S.decode(await wb.xlsx.writeBuffer()),/装配关系/);
});
