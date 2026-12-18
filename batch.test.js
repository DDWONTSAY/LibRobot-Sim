'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('./sheets'),W=require('./workflow'),D=require('./domain'),B=require('./batch'),M=require('./motion');
const Excel=require('./vendor/exceljs.min.js');
function finish(r){
  r.play();
  for(let i=0;i<1000&&r.status!=='done';i++){
    r.tick(10);
    if(r.status==='check')r.confirm(true);
    else if(r.shortage){D.replenish(r);r.play()}
  }
  assert.equal(r.status,'done');
}
test('three-cycle prediction, ledger, duration, six confirmations and workbook agree',async()=>{
  const p=S.compile(S.example()),r=new W.Runner(p);
  r.configure(3);
  const f=B.forecast(p,3);
  assert.deepEqual([f.demand,f.manual,f.first.cycle,f.mod,f.seconds,f.checks],[6,4,2,51,6.579,6]);
  finish(r);
  assert.deepEqual(r.stock,f.stock);assert.equal(r.completed,3);
  assert.equal(r.elapsed,6.579);assert.equal(B.report(r).approved,6);
  assert.equal(B.report(r).supplied,4);
  assert.ok(r.events.every((e,i)=>!i||e.elapsed>=r.events[i-1].elapsed));
  const wb=new Excel.Workbook();await wb.xlsx.load(await B.workbook(r));
  assert.equal(wb.worksheets.length,5);
  assert.equal(wb.getWorksheet('执行流水').rowCount,r.events.length+1);
  assert.equal(wb.getWorksheet('区域库存').getCell('F3').value,3);
  r.reset();assert.deepEqual(r.stock,D.initial(p.design));assert.equal(r.events.length,0);
  assert.equal(r.cycle,1);assert.equal(r.completed,0);assert.equal(r.target,3);
});
test('pause after the midpoint of a pick never restocks a consumed part',()=>{
  const r=new W.Runner(S.compile(S.example()));
  r.play();r.tick(.6);r.pause();
  assert.equal(r.stock.P1.qty,0);r.play();r.tick(.05);
  assert.equal(r.status,'check');assert.equal(r.events.filter(e=>e.event==='取料').length,2);
  assert.equal(B.report(r).supplied,0);
});
test('shared reserves, automatic feed and BOM reconciliation',()=>{
  const b=S.example(),d=b.design;
  const [z,,q]=d.zones;
  z.mode=q.mode='备用';q.code=z.code;z.qty=q.qty=0;
  d.zones.push({...z,id:'S1',kind:'备用',x:-630,z:300,w:110,d:110,qty:3});
  for(const auto of [false,true]){
    if(auto)q.mode='自动';
    const r=new W.Runner(S.compile(b));r.configure(4);
    const p=B.forecast(r.plan,4);finish(r);
    assert.equal(p.reserve,3);assert.equal(p.auto,auto?4:0);
    assert.equal(p.manual,auto?1:5);assert.equal(p.first.cycle,auto?4:2);
    assert.equal(p.bom[0].difference,4);assert.deepEqual(p.stock,r.stock);
    assert.equal(r.events.filter(e=>e.from==='S1').length,3);
  }
});
test('stop on rejection, preserve prior cycles and clear a held correction at rollover',()=>{
  const r=new W.Runner(S.compile(S.example()));r.configure(3);
  const delta=M.zero();delta.left.thumb=5;M.apply(r,delta,'hold');
  r.play();r.tick(5);r.confirm(true);r.tick(5);r.confirm(true);r.tick(1.04);
  assert.equal(r.cycle,2);assert.equal(r.correction,null);assert.equal(r.status,'shortage');
  D.replenish(r);D.replenish(r);r.play();r.tick(5);r.confirm(false);r.play();r.tick(10);
  assert.equal(r.status,'rejected');assert.equal(r.completed,1);
  assert.equal(r.stock.T1.qty,1);assert.throws(()=>r.configure(2),/复位/);
});
test('invalid counts, incomplete poses and classic plans cannot be repeated',()=>{
  const b=S.example(),p=S.compile(b);
  for(const v of [0,NaN,1.5,'2',1000])assert.throws(()=>B.forecast(p,v));
  b.rows.pop();
  assert.throws(()=>new W.Runner(S.compile(b)).configure(2),/回位/);
  assert.throws(()=>new W.Runner(W.compile(W.sample)).configure(2),/绑定/);
});
test('single-step ends at the cycle boundary, including without confirmation gates',()=>{
  const b=S.example();b.rows.forEach(r=>r.check='');
  const r=new W.Runner(S.compile(b));r.configure(2);
  for(let i=0;i<6;i++){r.play(true);r.tick(10);assert.equal(r.status,'paused')}
  assert.equal(r.elapsed,2.193);assert.equal(r.index,0);assert.equal(r.cycle,2);
});
test('analysis grid columns and aggregate match source rows in the exported workbook',async()=>{
  const b=S.example(),plan=S.compile(b),form=S.formRows(plan);
  assert.deepEqual(form.counts,[2,3,1,0,1,0,3,2]);assert.equal(form.headers.length,16);
  const wb=new Excel.Workbook();await wb.xlsx.load(await S.encode(b));
  const s=wb.getWorksheet('双手作业分析表');
  assert.equal(s.getCell('O12').value,2.193);assert.equal(s.getCell('K6').value,'→');
  assert.equal(s.getCell('E6').border.bottom.style,'thin');
});
