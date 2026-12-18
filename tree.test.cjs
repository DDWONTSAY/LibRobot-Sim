'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
  const b=await chromium.launch({channel:'msedge',headless:true,args:process.env.NO_GL?['--disable-webgl']:[]});
  try{
    const p=await b.newPage({viewport:{width:1440,height:900}}),errors=[];
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    p.setDefaultTimeout(8000);
    const click=id=>p.click('#'+id),state=s=>p.waitForFunction(s=>run.status===s,s);
    const shot=name=>p.screenshot({path:'.local/'+name+(process.env.NO_GL?'-2d':'')+'.png'});
    await p.goto(pathToFileURL(path.resolve('workcell.html')).href);
    await click('studioTab');await p.click('[data-page="5"]');
    p.once('dialog',d=>d.accept());await click('multiDemo');
    assert.match(await p.textContent('#bookStatus'),/6.837/);
    assert.match(await p.textContent('.productInfo'),/222 g/);assert.ok(await p.locator('.branchList').evaluate(n=>n.scrollWidth<=n.clientWidth+1));await shot('tree');
    const row=p.locator('[aria-label=组合代码]').first();
    await row.fill('AX');await row.press('Tab');await click('verifyBook');
    assert.match(await p.textContent('#bookStatus'),/6.837/);
    await click('undoDesign');await p.click('[data-node=A01]');await p.click('[data-jump="10"]');
    assert.equal(await p.locator('[data-key=leftTarget]').nth(9).inputValue(),'@A01');
    await click('useBook');await click('batchOpen');await p.fill('#batchCount','3');await click('batchSet');
    await p.selectOption('#speed','4');await click('play');
    for(let cycle=1;cycle<=3;cycle++){
      for(let i=1;i<=3;i++){
        await state('check');
        if(i===3){
          assert.equal(await p.evaluate(()=>run.stock.T1.qty),0);
          assert.equal(await p.evaluate(()=>run.stock.T2.qty),cycle);
        }
        await click('approve');
      }
    }
    await state('done');await click('batchOpen');await p.click('#batchTabs button:nth-child(4)');
    assert.match(await p.textContent('#batchDetails'),/A01/);await shot('transfers');
    assert.deepEqual(errors,[]);console.log('Multistage passed');
  }finally{await b.close()}
})();
