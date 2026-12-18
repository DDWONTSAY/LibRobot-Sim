const test = require('node:test');
const assert = require('node:assert/strict');
const {Center, nodes, neutral, pose, route} = require('./model');
test('every joint reaches the head exactly once', () => {
  assert.equal(nodes.length,17);
  for (const n of nodes) {
    const path = route(n.id);
    assert.equal(path[0],0);
    assert.equal(path.at(-1),n.id);
    assert.equal(new Set(path).size,path.length);
  }
  assert.deepEqual(route(7),[0,1,2,5,6,7]);
  assert.deepEqual(route(16),[0,1,2,3,4,14,15,16]);
});
test('bad inputs reject the entire command before mutating state', () => {
  const center = new Center();
  for (const bad of [{0:10},{6:146},{3:NaN},{5:44,8:-1},{31:0}])
    assert.throws(()=>center.send(bad),RangeError);
  assert.deepEqual(center.target,neutral);
});
test('rate limiting, pause, resume and manual override', () => {
  const center = new Center();
  center.play('wave');
  center.step(.1);
  assert.equal(center.actual[5],25.5);
  center.paused = true;
  center.step(1);
  assert.equal(center.actual[5],25.5);
  center.send({6:0});
  center.step(1);
  assert.equal(center.actual[6],0);
  assert.equal(center.moving,false);
});
test('presets converge with valid poses and reset', () => {
  const center = new Center();
  for (const name of ['stretch','squat','wave','stand']) {
    center.play(name);
    for (let i=0;i<600 && center.moving;i++) {
      center.step(1/60);
      assert.ok(pose(center.actual).every(p=>Number.isFinite(p.x+p.y)));
    }
    assert.ok(!center.moving);
    if (name==='wave'||name==='stand') assert.deepEqual(center.actual,neutral);
  }
});
test('standing matches the reference and one bent knee leaves a grounded ankle', () => {
  const p = pose(neutral);
  assert.ok(Math.abs(p[0].y-36)<1);
  assert.ok(Math.abs(p[4].y-320)<1);
  for (const [k,v] of [[12,85],[15,120],[4,15],[11,30]]) {
    const angles = neutral.slice();
    angles[k]=v;
    const moved=pose(angles);
    assert.ok(Math.abs(Math.max(moved[13].y,moved[16].y)-592)<1e-6);
  }
});
