'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Wrist=require('./wrist'),O=require('./observe'),IE=require('./ie'),Work=require('./workflow');
const labels=['D1','E1','装配盘'],plan=Work.compile(Work.sample);
function setup(){
  const t=new Wrist.Track(O.regions(),labels),s=new O.Study(O.regions(),.12,-1);
  for(let i=0;i<=50;i++)s.sample(i/10,[0,0,0]);
  for(const p of [0,1,3,5])s.mark(p);
  return {t,r:{...s.report(plan.duration),source:'file',referenceJob:plan.name,referenceRevision:plan.revision}};
}
const body=(left,right=null)=>[null,null,null,null,left,right];
const a=[.2,.4],b=[.85,.4],out=[.5,.2];
test('wrists are anatomical and two observations confirm an entry independently',()=>{
  const {t}=setup();t.sample(0,0,body(b,a),1);
  assert.equal(t.visits.length,0);
  t.sample(.2,0,body(b,a),1);t.sample(.4,0,body(out,a),1);t.sample(.6,0,body(b,null),1);
  assert.equal(t.visits.length,2);assert.deepEqual(t.seen,[4,3]);
  assert.deepEqual(t.visits.map(v=>[v.hand,v.region,v.end]),[[0,1,.6],[1,0,.4]]);
  assert.equal(t.report().wrists,undefined);assert.equal(t.report(true).wrists.length,4);
  t.labels=['=danger','+cmd','@a'];assert.match(t.csv(),/'=danger/);
});
test('unknown, multiple people, visual loss, delayed frames and segment breaks sever trails',()=>{
  const {t}=setup();
  for(const [time,count=1,seg=0] of [[0],[.2],[.4,2],[.6],[.8,0],[1],[1.2,1,1],[2,1,1],[2.2,1,1],[2.1,1,1]])
    t.sample(time,seg,body(a),count);
  assert.equal(t.multi,1);assert.equal(t.frames.length,9);
  assert.deepEqual(t.visits.map(v=>[v.start,v.end]),[[0,.2],[2,2.2]]);
});
test('IE recomputes times, rejects wrong plans and never overwrites MOD or timing',()=>{
  const {t,r}=setup();t.sample(0,0,body(a),1);t.sample(.2,0,body(a),1);
  r.pose=t.report(true);r.mean=999;
  const study=new IE.Study(plan),orig=study.report();
  study.field=Wrist.compare(r,plan);
  const next=study.report();
  assert.equal(next.observation.mean,1.667);assert.equal(next.observation.median,2);
  assert.equal(next.observation.pose.areas[0].entries[0],1);
  assert.equal(next.observation.pose.wrists,undefined);
  assert.deepEqual(orig.after,next.after);assert.match(IE.reportCSV(next),/现场记录来源/);
  const rejected=structuredClone(r);rejected.pose.visits[0].enabled=false;
  const revised=Wrist.compare(rejected,plan);
  assert.equal(revised.pose.excluded,1);assert.equal(revised.pose.areas[0].entries[0],0);
  for(const patch of [{referenceJob:'unrelated'},{referenceRevision:'X'},{standard:900},{cycles:[]},
    {cycles:[{start:0,end:1,seconds:7}]},{pose:{...r.pose,seen:[0,0]}}])
    assert.throws(()=>Wrist.compare({...r,...patch},plan));
});
test('synthetic example gives repeated independent wrist visits without any person',()=>{
  const t=new Wrist.Track(O.regions(),labels,true);
  for(let i=0;i<36;i++)t.sample(i*.2,0,Wrist.demo(i*.2),1);
  assert.deepEqual(t.visits.map(v=>v.region),[0,1,0,1]);assert.equal(t.report().method,'synthetic');
});
