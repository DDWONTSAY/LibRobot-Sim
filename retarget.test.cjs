'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),path=require('node:path'),fs=require('node:fs');
(async()=>{
 const noGL=!!process.env.NO_GL;
 const b=await chromium.launch({channel:'msedge',headless:true,args:noGL?['--disable-webgl']:[]});
 try{
  const p=await b.newPage({offline:true,viewport:{width:1280,height:720}});
  p.setDefaultTimeout(12000);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  const click=id=>p.click('#'+id),field=(id,v)=>p.fill('#bin'+id,String(v));
  const closed=()=>p.waitForSelector('#binDialog',{state:'hidden'});
  const state=()=>p.evaluate(()=>JSON.stringify([run.time,run.index,run.cycle,run.stock,run.events,run.plan.design]));
  await p.goto(pathToFileURL(path.resolve('workcell.html')).href);
  await click('step');await p.waitForFunction(()=>run.status==='paused');
  const before=await state();
  await click('moveBin');await field('X',590);await field('Z',530);
  assert.match(await p.textContent('#binResult'),/臂展/);assert.ok(await p.isDisabled('#binApply'));
  await field('X',0);await field('Z',335);
  assert.match(await p.textContent('#binResult'),/重叠/);
  await p.keyboard.press('Escape');await closed();assert.equal(await state(),before);
  await click('moveBin');
  const handle=p.locator('#binHandles button').first(),rect=await handle.boundingBox();
  await p.mouse.move(rect.x+10,rect.y+12);await p.mouse.down();
  await p.mouse.move(rect.x+30,rect.y+12,{steps:5});await p.mouse.up();
  const x=+await p.inputValue('#binX');assert.ok(x>430&&x<580);
  assert.equal(await p.inputValue('#binZ'),'335');
  await handle.press('ArrowLeft');assert.equal(await p.inputValue('#binX'),String(x-10));
  await click('binUndo');assert.equal(await p.inputValue('#binX'),'430');
  await field('X',515);await field('Z',380);assert.ok(await p.isEnabled('#binApply'));
  await click('binApply');await closed();
  assert.equal(await p.evaluate(()=>run.time),.516);
  assert.deepEqual(await p.evaluate(()=>telemetry()[0].wrist),[.515,1.115,.38]);
  await click('play');await p.waitForFunction(()=>run.status==='check');
  assert.ok(await p.isDisabled('#moveBin'));
  const dl=p.waitForEvent('download');await click('export');
  const record=JSON.parse(fs.readFileSync(await (await dl).path()));
  assert.equal(record.events.filter(e=>e.event==='取料'&&e.from==='P1').length,1);
  assert.equal(record.events.find(e=>e.event==='料位移动').fromMM.x,430);
  assert.equal(record.plan.design.zones[0].x,515);assert.equal(record.stock.P1.qty,0);
  await click('reject');await click('restart');
  await p.selectOption('#speed','0.1');await click('play');await p.waitForFunction(()=>run.offset>.04);
  await click('moveBin');assert.equal(await p.evaluate(()=>run.status),'paused');
  await field('X',470);await click('binApply');await closed();
  assert.equal(await p.evaluate(()=>run.status),'running');
  await p.selectOption('#speed','4');await p.waitForFunction(()=>run.status==='check');
  assert.equal(await p.evaluate(()=>run.events.filter(e=>e.event==='取料').length),2);
  await click('reject');await click('restart');await click('moveBin');
  for(const [width,height] of [[920,570],[390,740],[320,600]]){
    await p.setViewportSize({width,height});
    assert.ok(await p.evaluate(()=>['binDialog','binBody'].every(id=>$(id).scrollWidth<=$(id).clientWidth+1)));
    assert.ok(await p.evaluate(()=>$('binApply').getBoundingClientRect().bottom<=innerHeight));
  }
  await click('binCancel');await closed();await p.setViewportSize({width:1280,height:720});
  await click('load');await click('inspection');await click('apply');assert.ok(await p.isDisabled('#moveBin'));
  assert.deepEqual(errors,[]);
  console.log('Retarget drag, validation, resume, inventory, export and narrow view passed',noGL?'2D':'3D');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
