'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:950}}),errors=[];
    p.on('pageerror',e=>{console.error(e);errors.push(String(e))});
    p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,300))});
    await p.route('**/*',r=>{
      const url=new URL(r.request().url()),file=url.pathname.slice(1);
      if(url.origin!=='https://librobot.invalid'||!/^([\w-]+\/)*[\w.-]+$/.test(file)||!fs.existsSync(file))return r.abort();
      return r.fulfill({path:file,headers:{'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'"}});
    });
    const click=id=>p.click('#'+id),shot=name=>p.screenshot({path:'.local/'+name+'.png',fullPage:true});
    p.setDefaultTimeout(13000);
    p.on('dialog',d=>d.accept());
    await p.goto('https://librobot.invalid/workcell.html');
    await click('observeLink');
    const input=process.argv[2];
    if(input){
    const result=await p.evaluate(async data=>{
      const image=await createImageBitmap(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/jpeg'}));
      return new Promise((resolve,reject)=>{
        const w=new Worker('pose-worker.js');
        w.onerror=e=>reject(Error(e.message));
        w.onmessage=({data})=>{
          if(data.ready)w.postMessage({time:0,image},[image]);
          else {w.terminate();resolve(data)}
        };
        w.postMessage({});
      });
    },fs.readFileSync(input).toString('base64'));
    assert.equal(result.count,1);assert.ok(result.body[4]&&result.body[5]);
    console.log('Pose sample',result.body.length,'joints',result.body[4],result.body[5]);
    }
    await click('track');
    assert.ok(await p.locator('#zoneOptions option').count()>=4);
    await p.locator('#bindings input').nth(0).fill('P1');
    await p.locator('#bindings input').nth(1).fill('P2');
    await click('start');
    await p.waitForFunction(()=>demoTime>5.4);
    await click('pause');await shot('wrist');
    assert.ok(await p.locator('#visits tr').count()>=2);
    await click('pause');await p.waitForFunction(()=>session.markers.length>=2);
    await click('finish');
    await p.locator('#visits input').first().uncheck();
    const dl=p.waitForEvent('download');await click('json');
    const file=await (await dl).path();
    const report=JSON.parse(fs.readFileSync(file));
    assert.ok(report.pose.visits.length>=4);assert.equal(report.pose.wrists,undefined);
    console.log('visits',report.pose.visits.length,'cycles',report.cycles.length);
    await click('toIE');await p.waitForSelector('#fieldData .fieldAreas');
    assert.match(await p.textContent('#fieldData'),/P1 · 左手料盒 · D1/);
    assert.match(await p.textContent('#fieldData'),/排除 1 次/);
    await shot('field-ie');
    await click('fieldClear');
    await p.setInputFiles('#fieldFile',file);await p.waitForSelector('#fieldData .fieldAreas');
    const ie=p.waitForEvent('download');await click('report');
    assert.equal(JSON.parse(fs.readFileSync(await (await ie).path())).observation.source,'demo');
    await p.setInputFiles('#fieldFile',{name:'wrong.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...report,referenceRevision:'X'}))});
    await p.waitForFunction(()=>$('fieldError').textContent.includes('不符'));
    for(const width of [320,390,768,1024]){
      await p.setViewportSize({width,height:800});
      assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),'IE width '+width);
    }
    await p.setViewportSize({width:320,height:800});
    await click('observeLink');await click('track');
    await p.setInputFiles('#file','tests/regions.webm');
    await p.waitForFunction(()=>status==='ready');
    await click('start');await p.waitForFunction(()=>status==='done');
    const model=await p.evaluate(()=>PoseUI.report());
    console.log('blank video',model);
    assert.ok(model.frames>=4);assert.deepEqual(model.seen,[0,0]);assert.equal(model.visits.length,0);
    assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
