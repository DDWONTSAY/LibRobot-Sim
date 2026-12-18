'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
  const b=await chromium.launch({channel:'msedge',headless:true,args:process.env.NO_GL?['--disable-webgl']:[]});
  try{
    const p=await b.newPage({viewport:{width:1440,height:900}}),errors=[];
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    p.setDefaultTimeout(7000);
    const click=id=>p.click('#'+id),state=s=>p.waitForFunction(s=>run.status===s,s);
    const shot=async name=>p.screenshot({path:'.local/'+name+(process.env.NO_GL?'-2d':'')+'.png'});
    const edit=async(id,val)=>{await p.fill('#'+id,val);await p.press('#'+id,'Tab')};
    const status=()=>p.textContent('#bookStatus'),tab=()=>p.click('[data-page="5"]');
    await p.goto(pathToFileURL(path.resolve('workcell.html')).href);
    console.log(await p.textContent('#space'));
    await click('studioTab');await tab();
    await p.getByText('＋ 定义零件').click();await edit('part-mass','40');
    await click('verifyBook');assert.match(await status(),/适配通过/);
    p.once('dialog',d=>d.accept());await click('assemblyDemo');
    assert.match(await status(),/3.612/);await shot('parts');
    await edit('part-bore','39');await click('verifyBook');assert.match(await status(),/轴径/);
    await click('undoDesign');assert.equal(await p.inputValue('#part-bore'),'42');
    await p.click('[data-part=E1]');await edit('part-mass','255');await click('verifyBook');
    assert.match(await status(),/负载/);await click('undoDesign');
    await p.selectOption('[aria-label="方式"]','叠放');await click('verifyBook');
    assert.match(await status(),/落入/);
    await edit('part-w','52');await click('verifyBook');
    assert.match(await status(),/3.612/);assert.match(await p.textContent('.fitOk'),/108/);
    await click('undoDesign');
    await click('undoDesign');
    for(const width of [1000,390,320]){
      await p.setViewportSize({width,height:760});
      assert.ok(await p.evaluate(()=>document.getElementById('studio').scrollWidth<=document.getElementById('studio').clientWidth+1));
    }
    await p.setViewportSize({width:1440,height:900});
    const wait=p.waitForEvent('download');await click('xlsx');const file=await wait;
    await p.setInputFiles('#bookFile',{name:'assembly.xlsx',mimeType:'application/octet-stream',buffer:await require('node:fs/promises').readFile(await file.path())});
    await p.waitForSelector('#actionRows tr');assert.match(await status(),/3.612/);
    await click('useBook');await click('batchOpen');await p.fill('#batchCount','3');await click('batchSet');
    await p.selectOption('#speed','4');await click('play');
    for(let cycle=1;cycle<=3;cycle++){
      await state('check');assert.match(await p.textContent('#materials'),/待装 D1/);
      await click('approve');await state('check');
      assert.deepEqual(await p.evaluate(()=>run.stock.T1),{code:'A01',qty:cycle});
      if(cycle===1)await shot('assembled');
      await click('approve');
    }
    await state('done');await click('batchOpen');await p.click('#batchTabs button:nth-child(3)');
    assert.match(await p.textContent('#batchDetails'),/A01/);await click('batchClose');
    assert.equal(await p.evaluate(()=>run.events.filter(e=>e.event==='组合形成').length),3);
    await click('restart');await state('ready');
    await click('play');await state('check');await click('reject');await state('rejected');
    assert.equal(await p.evaluate(()=>run.stock.T1.base),'D1');
    assert.deepEqual(errors,[]);console.log('Parts UI passed');
  }finally{await b.close()}
})();
