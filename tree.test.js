'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const P=require('./parts'),S=require('./sheets'),W=require('./workflow'),C=require('./workcell3d'),B=require('./batch'),IE=require('./ie');
const Excel=require('./vendor/exceljs.min.js');
test('component dimensions, load, timing and geometry propagate irrespective of row order',()=>{
  const book=S.multistage();book.design.fits.reverse();
  const p=S.compile(book),a=P.item(p.design,'B01');
  assert.deepEqual([a.stage,a.mass,a.h,p.mod,IE.analyze(p).standard],[2,222,90,53,6.837]);
  assert.deepEqual(a.layers.map(l=>l.level),[0,0,72]);
  assert.ok(C.validatePath(p)>0);
  assert.equal(C.handPose(p.steps[9],'left',.5).object[1].toFixed(3),'0.952');
  assert.equal(C.handPose(p.steps[14],'right',.5).object[1].toFixed(3),'0.997');
  const d=book.design;
  d.profile.payload=206;assert.throws(()=>S.compile(book),/第 10 步.*207 g/);
  d.profile.payload=250;d.parts[2].w=44;assert.throws(()=>S.compile(book),/支承面/);
  d.parts[2].w=36;d.fits[1].base='B01';assert.throws(()=>S.compile(book),/循环引用/);
  d.fits[1].base='X1';assert.throws(()=>S.compile(book),/X1/);
});
test('three levels, a subassembly used as a top, and a shared recipe remain bounded',()=>{
  const d=S.multistage().design;
  d.parts.push({code:'PL',shape:'长方体',w:110,d:105,h:20,mass:40,color:'#ffffff'});
  d.fits.unshift({zone:'T3',base:'PL',top:'B01',mode:'叠放',output:'C01'});
  const q=P.catalog(d).items.get('C01');
  assert.deepEqual([q.stage,q.mass,q.h],[3,262,110]);
  assert.deepEqual(q.layers.map(l=>l.level),[0,20,20,92]);
  d.fits.push({zone:'T4',base:'PL',top:'A01',mode:'叠放',output:'C02'});
  assert.equal(P.catalog(d).items.get('C02').mass,247);
});
test('cannot consume unfinished parts or substitute automatic supply',()=>{
  const b=S.multistage();b.design.zones[1].mode='自动';
  b.rows=b.rows.slice(8);assert.throws(()=>S.compile(b),/尚无可取/);
  const c=S.multistage();
  const bin={code:'A01',qty:1,base:'D1'};
  assert.throws(()=>P.apply(c.design,bin,{id:'T1',delta:-1,code:'A01'}),/尚无可取/);
  assert.equal(bin.qty,1);
});
test('3 cycles use 9 raw parts, 3 transfers and 9 confirmations with zero intermediate stock',async()=>{
  const p=S.compile(await S.decode(fs.readFileSync('samples/multistage.xlsx'))),r=new W.Runner(p);
  r.configure(3);r.play();
  const forecast=B.forecast(p,3);
  assert.deepEqual([forecast.demand,forecast.manual,forecast.seconds],[9,0,20.511]);
  assert.ok(forecast.bom.every(a=>!a.difference));
  for(let i=0;i<9;i++){r.tick(10);assert.equal(r.status,'check');r.confirm(true)}
  r.tick(10);assert.equal(r.completed,3);assert.deepEqual(r.stock,forecast.stock);
  assert.deepEqual(B.report(r).products.map(q=>[q.actualMade,q.actualTaken,q.current]),[[3,3,0],[3,0,3]]);
  assert.equal(r.events.filter(e=>e.event==='补料').length,0);
  const wb=new Excel.Workbook();await wb.xlsx.load(await B.workbook(r));
  assert.equal(wb.getWorksheet('组合流转').getCell('G2').value,3);
  const reload=S.compile(await S.decode(await S.encode(S.from(p))));
  assert.equal(B.forecast(reload,3).stock.T2.qty,3);
  r.reset();r.play();r.tick(20);r.confirm(true);r.tick(20);r.confirm(false);
  assert.equal(r.stock.T1.qty,1);assert.equal(r.stock.T2.qty,0);assert.equal(r.status,'rejected');
});
