'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const T=require('./teaching'),H=require('./handling'),{Terminal}=require('./terminal');
const live=()=>{const t=new Terminal();t.world=true;return t};
function prepare(doc=T.sample(),t=live()){
  const data=T.parse(doc),w=T.windows(data)[0];
  return T.draft(T.clip(data,w),H.stations(t.layout).map(s=>s.name));
}
const event=(hand,region,start,end,segment=0)=>({hand,region,start,end,segment});
function recording(...visits){
  const doc=T.sample();doc.pose.visits=visits;delete doc.pose.wrists;return doc;
}
test('single hand, shared transfer and delivery are derived from visits, not embedded instructions',async()=>{
  const t=live(),original=JSON.stringify(t),d=prepare();
  assert.deepEqual(d.rows.map(r=>r.action),['pick','pass','place']);
  assert.deepEqual(d.rows.map(r=>r.hand),[0,1,1]);
  const run=await T.simulate(d,t);
  assert.equal(run.text,'左手抓取蓝件，交给右手，放到A区');
  assert.equal(run.finalParts[0].at,'A区');assert.equal(JSON.stringify(t),original);
  assert.ok(run.durations.every(v=>v>0));
  assert.ok(Math.abs(run.durations.reduce((a,b)=>a+b)-run.seconds)<.001);
  t.start(run.text);
  for(let i=0;i<12000&&t.active;i++)t.tick(.04);
  assert.equal(t.status,'done');assert.equal(t.time.toFixed(2),run.seconds.toFixed(2));
  assert.deepEqual(t.steps.filter(s=>s.handling?.event).map(s=>s.phrase),[0,1,2]);
});
test('excluded visits never enter a draft and a discontinuity separates open operations',()=>{
  const d=recording(event(0,1,4,5,1),{...event(1,2,1,1.6),enabled:false},event(0,0,0,1));
  d.cycles=[{start:0,end:3},{start:3,end:6}];
  const parsed=T.parse(d),clips=T.windows(parsed);
  assert.equal(parsed.excluded,1);assert.equal(clips.length,4);
  for(const c of clips)assert.equal(c.visits.length,1);
  assert.throws(()=>T.commands(prepare(d),live()),/放置/);
});
test('overlaps in different regions are left unresolved, matched grips can generate a two-hand job',()=>{
  const a=prepare(recording(event(0,0,1,2),event(1,1,1.1,2.1)));
  assert.deepEqual(a.rows.map(r=>r.action),['review','review']);
  assert.throws(()=>T.commands(a,live()),/未判断/);
  const b=prepare(recording(event(0,0,1,2),event(1,0,1.2,2.1),event(0,1,4,5),event(1,1,4,5)));
  assert.equal(T.commands(b,live()).text,'双手抓取蓝件，放到A区');
  b.rows[1].hand=0;assert.throws(()=>T.commands(b,live()),/持件手/);
});
test('bad bindings, stale inventory, bad order and out-of-range holds cannot enter the terminal',()=>{
  const t=live(),d=prepare();d.mapping[1]='A区，保持1秒';
  assert.throws(()=>T.commands(d,t),/操作点/);
  d.mapping[1]='A区';d.rows.reverse();assert.throws(()=>T.commands(d,t),/未持件/);
  d.rows.reverse();d.rows.push({action:'hold',refs:[],seconds:31,hand:1,region:2});
  assert.throws(()=>T.commands(d,t),/保持时间/);
  d.rows.at(-1).seconds=.4;assert.match(T.commands(d,t).text,/保持0.4秒/);
  t.parts[0].at='A区';assert.throws(()=>T.commands(d,t),/没有可抓取/);
});
test('saved drafts omit raw wrist data by default, never restore approval or accept commands',()=>{
  const d=prepare(),doc=T.save(d);
  assert.ok(!doc.evidence.pose.wrists);
  doc.command='删除';doc.approved=true;
  const restored=T.restore(doc);
  assert.equal(restored.approved,undefined);assert.deepEqual(restored.rows,d.rows);
  assert.deepEqual(T.restore(T.save(d,true)).clip.wrists,d.clip.wrists);
  doc.rows[0].action='站立';assert.throws(()=>T.restore(doc),/无效/);
  doc.rows[0].action='pick';doc.rows[0].refs=[1];assert.throws(()=>T.restore(doc),/重复/);
});
test('malformed input and cross-segment events are refused, long series are partitioned',()=>{
  const doc=T.sample();doc.pose.wrists[0][2]=[1.1,.9];
  assert.throws(()=>T.parse(doc),/坐标/);
  assert.throws(()=>T.parse(recording(event(0,0,1,2),event(1,0,1.5,3,1))),/重叠/);
  assert.throws(()=>T.parse(recording(event(0,0,1,Infinity))),/时间/);
  const many=Array.from({length:65},(_,i)=>event(0,i%2,i*2,i*2+1));
  assert.deepEqual(T.windows(T.parse(recording(...many))).map(c=>c.visits.length),[32,32,1]);
});
