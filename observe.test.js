'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),O=require('./observe');
const study=(trigger=2)=>new O.Study(O.regions(),.12,trigger);
test('frame comparison is spatially isolated, validated and normalized',()=>{
  const a=new Uint8Array(40000),b=a.slice();
  for(let i=0;i<10000;i++)if(i%100<40)b[i*4]=255;
  assert.deepEqual(O.regions().map(r=>O.difference(a,b,100,r)).slice(0,2),[1,0]);
  for(const patch of [{x:-1},{w:NaN},{y:.99},{h:0}])
    assert.throws(()=>O.validate([Object.assign(O.regions()[0],patch),...O.regions().slice(1)]));
  assert.throws(()=>study(3));assert.throws(()=>new O.Study(O.regions(),0));
});
test('a transient is suppressed and hysteresis preserves a continuous event',()=>{
  const s=study();
  [0,.15,0,.13,.14,.1,.08,.04,0].forEach((v,i)=>s.sample(i/10,[0,0,v]));
  assert.equal(s.mask,0);assert.deepEqual(s.events,[0,0,1]);
  assert.equal(s.summary().total.output,.4);assert.equal(s.markers[0].time,.4);
});
test('manual corrections recompute overlap, candidate cycles, gaps and MOD deviation',()=>{
  const s=study(-1);
  for(let i=0;i<=40;i++)s.sample(i/10,[+(i<20),+(i>=10&&i<30),+(i>=30)]);
  assert.equal(s.markers.length,0);
  for(const t of [0,4,2])assert.ok(s.mark(t));
  assert.equal(s.mark(2.01),false);
  const a=s.report(2.193);assert.equal(a.cycles.length,2);assert.equal(a.delta,-.193);
  assert.equal(a.total.both,1);assert.equal(a.total.quiet,.1);
  s.markers[1].enabled=false;assert.equal(s.summary().mean,4);
  s.sample(9,[0,0,0]);assert.equal(s.mark(6),false);s.mark();
  s.breakNext=true;s.sample(9.2,[0,0,0]);s.mark();
  const b=s.report();assert.equal(b.gaps,2);assert.equal(b.total.seconds,4);assert.equal(b.cycles.length,1);
  assert.equal(O.csv(b).split('\r\n').length,3);assert.equal(b.markers.length,5);
});
