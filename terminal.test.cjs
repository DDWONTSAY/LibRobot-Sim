'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
  const b=await chromium.launch({channel:'msedge',headless:true});
  try{
    const p=await b.newPage({viewport:{width:1440,height:900}}),errors=[];
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    p.setDefaultTimeout(7000);
    const click=id=>p.click('#'+id),shot=name=>p.screenshot({path:'.local/'+name+'.png'});
    await p.goto(pathToFileURL(path.resolve('index.html')).href);
    assert.deepEqual(errors,[]);
    assert.equal(await p.locator('#telemetry tr').count(),30);
    assert.equal(await p.isVisible('#monitor'),false);
    await click('monitorTab');assert.ok(await p.isVisible('#monitor'));
    await click('toggleLog');assert.equal(await p.isVisible('#monitor'),false);
    await click('jointTab');assert.ok(await p.isVisible('.joint'));
    await click('commandTab');
    const original=await p.inputValue('#commandText');
    await click('help');
    assert.ok(await p.evaluate(()=>{const a=document.querySelector('#guide article');a.scrollTop=500;return a.scrollTop>0}));
    await click('close');await click('syntax');
    assert.equal(await p.locator('#guide article').evaluate(a=>a.scrollTop),0);
    for(const button of await p.locator('#starter button').all()){
      const text=await button.getAttribute('data-text');
      await button.click();
      assert.equal(await p.inputValue('#commandText'),text);
      assert.ok(await p.isEnabled('#execute'));
      assert.equal(await p.evaluate(()=>terminal.active),false);
      await click('help');
    }
    await click('close');await p.fill('#commandText',original);
    await shot('terminal-idle');await click('execute');
    await p.waitForFunction(()=>terminal.index===2);
    await click('pause');const t=await p.evaluate(()=>terminal.time);
    await click('help');assert.equal(await p.locator('#starter button:enabled').count(),0);await click('close');
    assert.equal(await p.getAttribute('#queueProgress','value'),'2');
    assert.equal(await p.locator('#steps [aria-current=step]').count(),1);
    await shot('terminal');await p.waitForTimeout(200);
    assert.equal(await p.evaluate(()=>terminal.time),t);
    await click('pause');await p.waitForFunction(()=>terminal.status==='done');
    assert.equal(await p.getAttribute('#queueProgress','value'),'4');
    assert.equal(await p.locator('#steps [aria-current=step]').count(),0);
    const download=p.waitForEvent('download');await click('saveTrace');
    const state=JSON.parse(await require('fs/promises').readFile(await (await download).path(),'utf8'));
    assert.equal(state.version,'0.34.0');assert.equal(state.terminal.trace.length,8);assert.equal(state.terminal.state,'done');
    await p.fill('#commandText','右肩 80 度，左膝 160 度');
    assert.ok(await p.isDisabled('#execute'));assert.match(await p.textContent('#compileHint'),/第 2 条/);
    await p.fill('#commandText','右肩 130 度 + 右肘 110 度，保持 3 秒，站立');await click('execute');
    await p.waitForFunction(()=>center.actual[5]>25);await click('pause');
    if(await p.isVisible('#annotations'))await click('annotations');
    await shot('dispatch');assert.equal(await p.locator('#links .packet').count(),4);
    await click('halt');assert.equal(await p.evaluate(()=>center.moving),false);
    await click('execute');await p.click('button.joint[aria-label="左腕"]');await p.fill('#number','22');await click('send');
    assert.equal(await p.evaluate(()=>terminal.status),'stopped');
    await p.waitForFunction(()=>center.actual[10]===22);
    await click('commandTab');await p.click('#phrases button:first-child');
    for(const width of [1280,960,768,390,320]){
      await p.setViewportSize({width,height:760});
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1&&document.querySelector('.control').scrollWidth<=document.querySelector('.control').clientWidth+1),'width '+width);
      if(width===390)await shot('terminal-mobile');
    }
    assert.deepEqual(errors,[]);console.log('Terminal UI passed');
  }finally{await b.close()}
})();
