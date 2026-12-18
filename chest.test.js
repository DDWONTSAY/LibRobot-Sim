const test=require('node:test'),assert=require('node:assert/strict');
const S=require('./sheets'),W=require('./workflow'),V=require('./workcell3d');
const B=require('./batch'),C=require('./cell-check'),M=require('./motion'),Parts=require('./parts');

test('chest assembly stays in hand through replenishment, confirmation and rejection',()=>{
  const plan=S.compile(S.chest()),r=new W.Runner(plan);
  r.configure(3);r.play();r.tick(99);
  assert.equal(r.status,'check');
  assert.equal(r.current.after.left.part,'A01');
  assert.equal(r.current.after.right.part,'');
  assert.equal(r.stock.T1.qty,0);
  assert.equal(r.stock.P1.qty,2);
  assert.equal(r.stock.P2.qty,2);
  assert.equal(r.stock.P3.qty,3);
  r.confirm(false);r.play();r.tick(99);
  assert.equal(r.status,'rejected');
  assert.equal(r.completed,0);
  assert.equal(r.events.filter(e=>e.event==='组合形成').length,1);
  r.reset();r.play();
  for(let i=0;i<6;i++){
    r.tick(99);
    assert.equal(r.status,'check');r.confirm(true);
  }
  r.tick(99);
  assert.equal(r.status,'done');
  const report=B.report(r);
  assert.deepEqual(r.stock,report.plan.stock);
  assert.deepEqual(report.products.map(p=>[p.made,p.taken,p.actualMade,p.actualTaken,p.current]),[[3,3,3,3,0],[3,0,3,0,3]]);
  assert.equal(r.events.filter(e=>e.event==='取料').length,9);
  assert.equal(r.stock.T2.queued,3);
  assert.equal(r.stock.T1.qty,0);
  assert.equal(r.stock.P3.qty,0);
});

test('pose and part layers meet continuously and the supporting wrist stays still',()=>{
  const plan=S.compile(S.chest()),d=plan.design,cfg=d.station;
  assert.ok(V.validatePath(plan,cfg)>0);
  const pose=(f,t)=>M.coordinate(V,f,t,cfg).arms;
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b);
  for(const [i,f] of plan.steps.entries()){
    if(i)for(const h of [0,1]){
      const a=pose(plan.steps[i-1],1)[h],b=pose(f,0)[h];
      a.wrist.forEach((x,j)=>near(x,b.wrist[j]));
      assert.equal(a.holding,b.holding);
      if(a.holding)a.object.forEach((x,j)=>near(x,b.object[j]));
    }
    if(!f.join)continue;
    const [holder,top]=pose(f,.5-1e-8),[out,empty]=pose(f,.5);
    assert.equal(empty.holding,false);
    assert.equal(out.code,f.join.output);
    const a=Parts.item(d,holder.code),b=Parts.item(d,top.code),c=Parts.item(d,out.code);
    const bottom=out.object[1]-c.h/2000;
    near(holder.object[1]-a.h/2000,bottom);
    near(top.object[1]-b.h/2000,bottom+c.layers.at(-1).level/1000);
    for(const j of [0,2])near(top.object[j],out.object[j]);
  }
  const wrist=pose(plan.steps[2],1)[0].wrist;
  for(const f of plan.steps.slice(3,8))for(const t of [0,.25,.5,.75,1]){
    const arm=pose(f,t)[0];
    assert.ok(arm.holding);arm.wrist.forEach((x,j)=>near(x,wrist[j]));
  }
  assert.deepEqual([...C.scan(plan,cfg)].flatMap(row=>row.hits),[]);
});

test('chest assembly requires matching profiles, hold, position and combined payload',async()=>{
  for(const [edit,msg] of [
    [b=>b.rows[3].left='等待',/托持/],
    [b=>b.rows[2].left='保持',/托持/],
    [b=>b.rows[3].rightTarget='@B01',/需托持/],
    [b=>b.design.profile.payload=200,/负载/],
    [b=>b.rows[9].leftTarget='T1',/移动到/]
  ]){
    const b=S.chest();edit(b);assert.throws(()=>S.compile(b),msg);
  }
  const book=S.chest();
  const loaded=S.compile(await S.decode(await S.encode(book)));
  assert.deepEqual(loaded.steps.map(f=>f.after),S.compile(book).steps.map(f=>f.after));
  assert.deepEqual(W.parse(JSON.stringify(W.documentOf(loaded))).steps.map(f=>f.moves),loaded.steps.map(f=>f.moves));
});

test('queued units can be retrieved once and cannot be picked while already held',()=>{
  const book=S.chest();
  const add=(title,left,leftTarget='')=>book.rows.push({title,left,leftTarget,right:'等待',leftSeconds:1,rightSeconds:1});
  add('移向队列','到装配位','@B01');add('取成品','抓取','T2');
  const plan=S.compile(book),r=new W.Runner(plan);
  r.play();r.tick(99);r.confirm(true);r.tick(99);r.confirm(true);r.tick(99);
  assert.equal(r.stock.T2.qty,0);
  assert.equal(r.current.after.left.part,'B01');
  assert.equal(B.report(r).products[1].actualTaken,1);
  add('重复取件','抓取','T2');assert.throws(()=>S.compile(book),/空手/);
});
