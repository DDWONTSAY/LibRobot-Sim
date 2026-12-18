const test=require('node:test');
const assert=require('node:assert/strict');
const W=require('./workflow'),IE=require('./ie');
const source=W.compile(W.sample);
test('cycle, takt and two-hand utilization use elapsed time only once',()=>{
  const a=IE.analyze(source);
  assert.deepEqual([a.cycle,a.perUnit,a.takt,a.capacity,a.gap],[11,11,10,2454,-246]);
  assert.equal(a.hands.bothMoving,8);
  assert.equal(a.hands.oneWaiting,1.5);
  assert.equal(a.hands.right.hold,1.5);
  assert.equal(a.hands.right.utilization,1);
  assert.equal(a.hands.left.utilization,9.5/11);
});
test('job-based allowance, completed batches and exact decimal boundaries',()=>{
  const p=W.parse('工序,时长秒\n观察,0.1');
  const a=IE.analyze(p,{minutes:1,demand:500,allowance:20,units:3});
  assert.deepEqual([a.hands,a.standard,a.takt,a.perUnit,a.capacity],[null,.12,.12,.04,1500]);
  assert.equal(IE.analyze(source,{...IE.defaults,units:2,allowance:10}).capacity,4462);
  for(const bad of [{minutes:0},{units:.5},{demand:NaN},{allowance:-1},{allowance:1.333}])
    assert.throws(()=>IE.analyze(p,{...IE.defaults,...bad}),RangeError);
});
test('C merges compatible motions without mutating original gates or hand states',()=>{
  const study=new IE.Study(source);
  const original=JSON.stringify(source);
  assert.deepEqual(IE.suggestions(source),[{kind:'C',index:3,saving:1.5}]);
  study.apply(3,'C');
  const result=study.report();
  assert.equal(result.after.cycle,9.5);
  assert.equal(result.after.capacity,2842);
  assert.equal(result.after.checks,2);
  assert.equal(result.draft.steps[3].check,source.steps[4].step.check);
  assert.equal(JSON.stringify(source),original);
  assert.deepEqual(study.plan.steps.at(-1).after,source.steps.at(-1).after);
  assert.equal(W.parse(JSON.stringify(study.draft())).duration,9.5);
  assert.match(IE.reportCSV(result),/2454,2842,388/);
  study.history.pop();assert.equal(study.plan,source);
});
test('E eliminates only both-waiting steps, preserving reviewed holds',()=>{
  const p=W.parse('工序,时长秒,左手,右手,确认项\n空等,1,等待,等待,\n留置,1,保持,等待,\n检查,1,等待,等待,目检');
  assert.equal(IE.analyze(p).hands.bothWaiting,2);
  assert.equal(IE.suggestions(p).length,1);
  assert.equal(IE.edit(p,0,'E').duration,2);
  for(const i of [1,2])assert.throws(()=>IE.edit(p,i,'E'));
});
test('R and S respect review boundaries, timing, grab order and final state',()=>{
  const p=W.parse('工序,时长秒\n取记录,10\n核对,5');
  const study=new IE.Study(p);
  study.apply(0,'R');study.apply(1,'S',8.25);
  assert.equal(study.plan.duration,13.25);
  assert.equal(study.plan.steps[0].step.title,'核对');
  for(const invalid of [10,13,0,.001,Infinity])assert.throws(()=>study.apply(1,'S',invalid));
  assert.equal(study.history.length,2);
  for(const [index,kind] of [[0,'R'],[1,'C'],[2,'R'],[3,'R'],[4,'E']])
    assert.throws(()=>IE.edit(source,index,kind));
  const q=W.parse('工序,时长秒,左手,右手\n取位,1,到料位,等待\n移送,1,到装配位,等待');
  assert.throws(()=>IE.edit(q,0,'R'),/结束状态/);
});
test('CSV report protects formula-like names and preserves quoted notes',()=>{
  const p=W.parse('工序,时长秒,作业说明\n=1+1,2,"a,b"');
  const csv=IE.reportCSV(new IE.Study(p).report());
  assert.ok(csv.includes("'=1+1")&&csv.includes('"a,b"'));
});
