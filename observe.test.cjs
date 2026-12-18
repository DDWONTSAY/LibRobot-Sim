'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:980}}),errors=[];
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    p.on('dialog',d=>d.accept());
    const click=id=>p.click('#'+id),read=id=>p.textContent('#'+id);
    p.setDefaultTimeout(12000);
    await p.goto(pathToFileURL(path.resolve('index.html')).href);
    await p.click('a[href="observe.html"]');await p.waitForSelector('#areas');
    assert.equal(await p.evaluate(()=>stream),null);
    await p.click('a[href="workcell.html"]');
    await click('observeLink');await p.waitForSelector('#areas');
    assert.match(await read('refNote'),/2.193/);
    const b=await p.locator('#areas').boundingBox();
    await p.mouse.move(b.x+20,b.y+20);await p.mouse.down();await p.mouse.move(b.x+120,b.y+120);await p.mouse.up();
    assert.ok(await p.evaluate(()=>boxes[0].x<.06));
    await click('restore');await click('start');
    await p.waitForFunction(()=>session.markers.length>=2);
    await p.screenshot({path:'.local/observation.png',fullPage:true});
    await click('pause');await click('finish');
    assert.equal(await read('count'),'1');assert.ok(Math.abs(parseFloat(await read('mean'))-4)<.25);
    await p.locator('#markers input').first().uncheck();assert.equal(await read('count'),'0');
    await p.locator('#markers input').first().check();
    const dl=p.waitForEvent('download');await click('json');
    const data=JSON.parse(require('fs').readFileSync(await (await dl).path(),'utf8'));
    assert.equal(data.referenceMod,17);assert.equal(data.source,'demo');assert.ok(data.total.both>1);
    console.log('demo',data.mean,data.total);
    const csv=p.waitForEvent('download');await click('csv');
    assert.match(require('fs').readFileSync(await (await csv).path(),'utf8'),/全段有效采样/);
    const config=p.waitForEvent('download');await click('saveConfig');
    const configPath=await (await config).path();
    await p.fill('#threshold','30');await p.setInputFiles('#configFile',configPath);
    await p.waitForFunction(()=>$('threshold').value==='12');
    await p.setInputFiles('#file','tests/regions.webm');
    await p.waitForFunction(()=>$('status').textContent==='预览');await click('start');
    await p.waitForFunction(()=>$('status').textContent==='已结束');
    console.log('WebM',await read('count'),await read('elapsed'));
    assert.equal(+await read('count'),2);assert.deepEqual(await p.evaluate(()=>session.events),[0,0,3]);
    await p.locator('#markers button').last().click();await p.waitForFunction(()=>!video.seeking&&video.currentTime<1.5);
    await p.locator('#seek').fill('1.25');await p.waitForFunction(()=>!video.seeking);
    await click('mark');assert.equal(await read('count'),'3');
    await click('connect');await p.waitForFunction(()=>$('status').textContent==='预览'&&stream!==null);
    console.log('synthetic device',await read('source'));
    await click('start');await p.waitForFunction(()=>session.frames>3);
    await click('pause');await click('pause');await p.waitForFunction(()=>session.segment===1);
    await p.evaluate(()=>{window.fakeTrack=stream.getVideoTracks()[0]});await click('disconnect');
    assert.equal(await p.evaluate(()=>fakeTrack.readyState),'ended');
    await click('demo');
    for(const file of ['observe','index','workcell']){
      await p.goto(pathToFileURL(path.resolve(file+'.html')).href);
      for(const width of [320,375,768,1024]){
        await p.setViewportSize({width,height:800});
        const w=await p.evaluate(()=>[document.querySelector('header').scrollWidth,document.body.scrollWidth]);
        assert.ok(w[0]<=width);if(file==='observe')assert.ok(w[1]<=width);
      }
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
