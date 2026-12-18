'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Terminal}=require('./terminal'),H=require('./handling'),K=require('./kinematics');
const W=require('./world'),R=require('./model'),S=require('./scene-model');
const rig=new K.Rig();
function lab(layout=W){const t=new Terminal();t.world=true;t.layout=layout;return t}
function advance(t,until=()=>false){
  for(let n=0;n<26000&&t.active&&!until();n++)t.tick(.037);
  assert.ok(until()||t.state==='done',t.state);
}
function close(a,b){assert.ok(Math.abs(a-b)<1e-7,a+' != '+b)}
test('the two shoulders and the calibrated grip point reach table, tote and floor',()=>{
  for(const hand of [0,1])for(const target of ['A区','周转箱']){
    const t=lab();t.start(H.hands[hand]+'搬运蓝件到'+target);
    let checked=0;
    for(const s of t.steps){
      if(!s.handling?.event)continue;
      const detail=s.handling;
      assert.equal(hand,detail.hand);
      assert.ok(s.commands.some(c=>c.joint===7+3*hand&&c.path[0]===0));
      checked++;
    }
    assert.equal(checked,2);
    while(t.active){
      const before=t.center.actual.slice();t.tick(.06);
      const frame=t.solve(rig),work=frame.parts[0];
      t.center.actual.forEach((v,id)=>assert.ok(Math.abs(v-before[id])<=R.speed(id)*.06+1e-7));
      if(t.carried){
        assert.deepEqual(work.point,frame.grips[hand]);close(frame.massKg,rig.mass+.25);
        if(frame.walk){
          assert.equal(t.current.gait.payload.hand,hand);
          assert.ok(frame.walk.margin>0);close(t.center.actual[21+hand],0);
        }
      }
      if(t.current.handling){
        const {at,point}=t.current.handling,grip=frame.grips[hand];
        const floor=at.endsWith('区');
        if(floor||grip[2]-point[2]<.14){
          const bottom=grip[1]-(t.carried?H.handle:.06);
          assert.ok(bottom>=point[1]-H.handle-1e-7,'clear support surface '+t.current.title);
        }
      }
    }
    assert.equal(t.state,'done');assert.equal(t.parts[0].at,target);assert.deepEqual(t.center.actual,R.neutral);
    const events=t.trace.filter(e=>e.handling?.event&&e.event==='到位');
    assert.deepEqual(events.map(e=>e.handling.event),['pick','place']);
    for(const e of events)e.parts[0].point.forEach((v,i)=>close(v,e.handling.point[i]));
  }
});
test('preview is side effect free, occupied zones block navigation, and a round trip frees the floor',()=>{
  const t=lab();
  const snapshot=structuredClone(t.parts);
  const steps=t.preview('搬运蓝件到 A 区');
  assert.deepEqual(t.parts,snapshot);
  const hand=steps.find(s=>s.handling).handling.hand;
  const length=plan=>plan.filter(s=>s.gait?.last).reduce((sum,s)=>sum+Math.hypot(s.end.x-s.base.x,s.end.z-s.base.z),0);
  assert.ok(length(steps)<=length(t.preview(H.hands[1-hand]+'搬运蓝件到A区'))+1e-7);
  t.start('搬运蓝件到 A 区');advance(t);
  assert.throws(()=>t.start('前往A区'),/工件/);
  assert.throws(()=>t.start('搬运蓝件到A区'),/已有工件/);
  t.start('抓取蓝件，保持1秒，放到工作台');advance(t);
  assert.equal(t.parts[0].at,'工作台');assert.doesNotThrow(()=>t.preview('前往A区'));
});
test('pausing and interrupting a transfer preserve the actual load, release requires contact',()=>{
  const t=lab();t.start('搬运蓝件到B区');
  advance(t,()=>t.carried&&t.current.gait&&t.progress>.35);
  t.center.paused=true;
  const frozen=t.solve(rig).parts;
  t.tick(5);assert.deepEqual(t.solve(rig).parts,frozen);
  const source=t.text;
  assert.throws(()=>t.start('抓取蓝件'),/已持有/);
  assert.equal(t.text,source);assert.equal(t.state,'paused');
  t.stop();assert.deepEqual(t.solve(rig).parts,frozen);
  const hand=t.carried.hand;
  t.center.send({[6+hand*3]:95});t.center.step(1);
  const state=t.solve(rig);assert.deepEqual(state.parts[0].point,state.grips[hand]);
  assert.notDeepEqual(state.parts,frozen);
  t.start('放到B区');advance(t,()=>t.current.handling?.event==='place');
  t.current.handling.point[1]+=.02;
  advance(t,()=>t.state==='contact');
  assert.equal(t.carried.hand,hand);assert.equal(t.trace.at(-1).event,'接触校验失败');
  t.start('放到B区');advance(t);assert.equal(t.parts[0].at,'B区');
});
test('unreachable hands and invalid inventory are rejected before issuing any motion',()=>{
  const t=lab();assert.throws(()=>t.start('放到A区'),/未持有/);
  assert.throws(()=>t.start('搬运蓝件到仓储架'),/请选择/);
  assert.throws(()=>t.start('抓取蓝件2'),/没有该工件/);
  assert.throws(()=>H.reach(H.stations(W)[0],W.home,1),/可达范围/);
  t.world=false;assert.throws(()=>t.start('抓取蓝件'),/微型世界/);
  const data=S.initial();data.obstacles.push(S.item(2,2,1.82,-1.02));
  const blocked=lab(W.create(data));
  assert.throws(()=>blocked.start('站立，搬运蓝件到 A 区'),/操作站位/);
  assert.equal(blocked.status,'idle');assert.equal(blocked.parts[0].at,'工作台');
});
test('a second workbench has a distinct part, and changes to the scene preserve the task report',()=>{
  const data=S.initial();data.obstacles=[data.obstacles[1],S.item(1,2,-1.7,-1.98)];
  const t=lab(W.create(data));
  assert.throws(()=>t.start('搬运蓝件2到工作台'),/已有工件/);
  t.start('搬运蓝件2到C区');advance(t);
  assert.deepEqual(t.parts.map(p=>p.at),['工作台','C区']);
  t.layout=W;assert.equal(t.parts.length,1);
  assert.deepEqual(t.report().parts.map(p=>p.at),['工作台','C区']);
});
test('paired load stays centred, path is screened and both contacts are required',()=>{
  const t=lab();t.start('双手搬运蓝件到A区');
  advance(t,()=>t.current.handling?.event==='pick');
  const action=t.current.handling,grips=t.solve(rig).grips;
  grips[1][0]+=.01;
  assert.equal(H.commit(t.parts,action,{grips}),false);assert.equal(t.carried,undefined);
  advance(t,()=>!!t.carried);
  assert.throws(()=>t.preview('交给左手'),/托架/);
  let walks=0;
  while(t.carried&&t.active){
    const state=t.solve(rig);
    close(state.massKg,rig.mass+1);assert.deepEqual(state.loadKg,[.5,.5]);
    assert.ok(state.parts[0].carrier);
    close(Math.hypot(...state.grips[0].map((v,i)=>v-state.grips[1][i])),.466);
    if(state.walk)walks++;
    t.tick(.05);
  }
  advance(t);assert.ok(walks>0);assert.equal(t.parts[0].at,'A区');
  assert.equal(H.collision(W,[[-2.15,1,-2],[-1.684,1,-2]]),'仓储架');
  assert.equal(H.collision(W,[[2.50,1,0],[2.966,1,0]]),'场地边界');
  t.start('双手搬运蓝件到工作台');advance(t);assert.equal(t.parts[0].at,'工作台');
});
test('handoff keeps support until both palms arrive, with continuous position at release',()=>{
  for(const h of [0,1]){
    const t=lab(),pass='交给'+H.hands[1-h];
    assert.throws(()=>t.preview(pass),/未持有/);
    t.start(H.hands[h]+'抓取蓝件，'+pass);
    advance(t,()=>t.current.handling?.event==='pass');t.tick(.175);
    const frame=t.solve(rig);assert.deepEqual(frame.closure,[1,1]);
    close(frame.loadKg[0],.125);close(frame.loadKg[1],.125);
    assert.equal(t.carried.hand,h);t.stop();assert.equal(t.carried.hand,h);
    assert.throws(()=>t.preview('交给'+H.hands[h]),/已经持有/);
    t.start(pass+'，放到B区');
    advance(t,()=>t.current.handling?.event==='pass');
    const point=t.solve(rig).parts[0].point;
    advance(t,()=>t.carried.hand!==h);
    t.solve(rig).parts[0].point.forEach((v,i)=>close(v,point[i]));
    advance(t);assert.equal(t.parts[0].at,'B区');
  }
});
