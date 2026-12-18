'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const W=require('./workflow'),S=require('./sheets'),D=require('./domain'),M=require('./mod'),IE=require('./ie'),C=require('./workcell3d');
const book=()=>S.example();
test('integer MOD and concurrent timing preserve all milliseconds through IE, reload and execution',()=>{
  const b=book(),p=S.compile(b);
  assert.equal(M.ms,129);assert.equal(M.parse('m3 g1').count,4);
  assert.deepEqual(p.steps.map(f=>f.step.mod),[4,1,4,2,2,4]);
  assert.equal(p.mod,17);assert.equal(p.duration,2.193);
  assert.equal(IE.analyze(p).standard,2.193);
  assert.equal(IE.analyze(p).hands.left.wait,.258);
  assert.equal(W.compile(W.documentOf(p)).duration,2.193);
  const r=new W.Runner(p);r.play();r.tick(999);
  assert.equal(r.time,.645);assert.equal(r.status,'check');
  assert.deepEqual(IE.suggestions(p),[]);
  assert.throws(()=>IE.edit(p,3,'C'),/均需注意/);
  assert.throws(()=>IE.edit(p,3,'S',.1),/MOD/);
  b.rows[0].leftSeconds='M3';
  assert.equal(IE.analyze(S.compile(b)).hands.left.wait,.387);
  b.rows[1].leftSeconds='G8';assert.throws(()=>S.compile(b),/第 2 步/);
});
test('declared totals checked, MOD input survives switching units, no inferred motion codes',()=>{
  const b=book();b.design.meta.total='26';assert.throws(()=>S.compile(b),/总耗时/);
  S.convert(b,'分钟');assert.equal(S.compile(b).duration,2.193);S.convert(b,'秒');assert.equal(S.compile(b).steps[1].step.seconds,.129);
  S.convert(b,'MOD');assert.equal(S.compile(b).duration,2.193);
  const legacy=S.from(W.compile(W.sample));S.convert(legacy,'分钟');assert.equal(S.compile(legacy).duration,11);
  S.convert(legacy,'MOD');assert.throws(()=>S.compile(legacy),/代码/);
});
test('stable area and part IDs follow coordinates, ability checks and reach block invalid targets',()=>{
  const b=book(),d=b.design;
  b.rows[0].leftTarget='@D1';d.zones[0].name='新位置';d.zones[0].x=450;
  const p=S.compile(b);assert.deepEqual(C.handPose(p.steps[0],'left',1,d.station).point,[.45,1.115,.335]);
  d.profile.grip=false;assert.throws(()=>S.compile(b),/抓握/);
  d.profile.grip=true;d.profile.right=false;assert.throws(()=>S.compile(b),/右手/);
  d.profile.right=true;d.zones[0].x=608;d.zones[0].z=530;
  assert.throws(()=>C.validatePath(S.compile(b),d.station),/几何/);
  d.zones[0].x=0;d.zones[0].z=370;assert.throws(()=>S.compile(b),/重叠/);
  d.zones.shift();assert.throws(()=>S.compile(b),/重新绑定/);
});
test('manual shortage, reserve depletion, automatic supply and confirmations protect inventory',()=>{
  for(const mode of D.modes){
    const b=book(),d=b.design;Object.assign(d.zones[0],{qty:0,mode});
    if(mode==='备用')d.zones.push({...d.zones[0],id:'S1',kind:'备用',x:-630,z:300,w:110,d:110,qty:1});
    const r=new W.Runner(S.compile(b));r.play();r.tick(5);
    if(mode==='人工'){
      assert.equal(r.status,'shortage');assert.equal(r.time,.516);
      r.play();r.confirm(true);r.tick(5);assert.equal(r.status,'shortage');
      D.replenish(r);D.replenish(r);r.play();r.tick(2);
    }
    if(mode==='备用')assert.equal(r.stock.S1.qty,0);
    assert.equal(r.status,'check');assert.equal(r.stock.P1.qty,0);
    const events=r.events.filter(e=>e.event==='补料');assert.equal(events.length,1);
    assert.equal(events[0].from,mode==='备用'?'S1':mode==='自动'?'仿真自动':'人工');
    r.confirm(true);
    for(let i=0;i<300;i++)r.tick(.01);
    assert.equal(r.status,'check');assert.equal(r.stock.T1.qty,1);
    assert.equal(r.stock.T2.qty,1);assert.equal(r.stock.T2.code,'E1');
    assert.equal(r.events.filter(e=>e.event==='取料').length,2);
    r.confirm(true);r.tick(2);assert.equal(r.status,'done');
    r.reset();assert.equal(r.stock.T1.qty,0);
  }
});
test('XLSX round trip retains MOD, images, references and SOP',async()=>{
  for(const b of [book(),S.from(W.compile(W.inspection))]){
    b.design.meta.spec='TEST-01';
    b.design.pictures.push('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=');
    if(b.hands)b.rows[0].rightTarget='@E1';
    const revived=await S.decode(await S.encode(b));
    assert.equal(S.compile(revived).duration,S.compile(b).duration);
    assert.equal(revived.design.meta.spec,'TEST-01');
    assert.deepEqual(revived.design.pictures,b.design.pictures);
    if(b.hands)assert.equal(revived.rows[0].rightTarget,'@E1');
  }
});
test('two cycles retain source and destination counts without silently duplicating parts',()=>{
  const b=book();b.rows.push(...structuredClone(b.rows));
  for(const z of b.design.zones.filter(z=>z.kind==='料位'))z.qty=2;
  const p=S.compile(b),r=new W.Runner(p);
  r.play();for(let i=0;i<5;i++){r.tick(50);r.confirm(true)}
  assert.equal(r.status,'done');assert.deepEqual(Object.values(r.stock).map(z=>z.qty),[0,2,0,2]);
  assert.equal(IE.analyze(p).materials.length,8);
});
