const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
  const b=await chromium.launch({channel:'msedge',headless:true,args:process.env.NO_GL?['--disable-webgl']:[]});
  try{
    const p=await b.newPage({viewport:{width:1440,height:900}}),errors=[];
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    p.setDefaultTimeout(6500);
    const click=id=>p.click('#'+id),state=s=>p.waitForFunction(s=>run.status===s,s);
    const shot=async name=>p.screenshot({path:'.local/'+name+(process.env.NO_GL?'-2d':'')+'.png'});
    await p.goto(pathToFileURL(path.resolve('workcell.html')).href);
    await click('batchOpen');await p.fill('#batchCount','0');assert.ok(await p.isDisabled('#batchSet'));
    await p.fill('#batchCount','3');
    assert.match(await p.textContent('#batchMessage'),/第 2 轮/);
    await shot('batch');
    await click('batchSet');await shot('batch-ready');
    await p.selectOption('#speed','4');await click('play');
    for(let cycle=1;cycle<=3;cycle++){
      if(cycle>1){
        await state('shortage');await click('feed');await click('feed');await state('paused');await click('play');
      }
      await state('check');await click('approve');await state('check');
      if(cycle===2){
        await click('batchOpen');assert.ok(await p.isDisabled('#batchCount'));await click('batchClose');
        await click('ieTab');await click('cellTab');await state('check');
      }
      await click('approve');
    }
    await state('done');assert.equal(await p.evaluate(()=>run.completed),3);
    const wait=p.waitForEvent('download');await click('export');
    const json=JSON.parse(await require('fs/promises').readFile(await (await wait).path(),'utf8'));
    assert.equal(json.elapsedSeconds,6.579);assert.equal(json.batch.approved,6);
    await click('batchOpen');await p.click('#batchTabs button:last-child');await shot('ledger');
    const file=p.waitForEvent('download');await click('batchXlsx');
    assert.match((await file).suggestedFilename(),/xlsx$/);
    for(const width of [980,390,320]){
      await p.setViewportSize({width,height:760});
      assert.ok(await p.evaluate(()=>document.getElementById('batch').scrollWidth<=document.getElementById('batch').clientWidth+1));
    }
    await click('batchClose');await click('restart');await state('ready');
    assert.deepEqual(errors,[]);console.log('Batch UI passed');
  }finally{await b.close()}
})();
