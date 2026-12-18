const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const fs=require('node:fs/promises');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true,args:process.env.NO_GL?['--disable-webgl']:[]});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[];
    page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
    page.setDefaultTimeout(9000);
    const click=s=>page.click('#'+s);
    const state=async status=>page.waitForFunction(s=>run.status===s,status);
    const shot=async name=>{await page.waitForTimeout(150);await page.screenshot({path:'.local/'+name+(process.env.NO_GL?'-2d':'')+'.png'})};
    const slide=(key,value)=>page.locator('#trim-'+key).evaluate((input,v)=>{
      input.value=v;input.dispatchEvent(new Event('input'));
    },value);
    await page.goto(pathToFileURL(path.join(__dirname,'workcell.html')).href);
    await click('load');await click('sample');await click('apply');
    await shot('body-auto');
    assert.equal(await page.textContent('#controlMode'),'中枢自动');
    const hands=await page.isVisible('#camLeft');
    if(hands){await click('camLeft');await shot('hand-open')}
    await click('play');await click('intervene');await state('paused');
    const time=await page.evaluate(()=>run.time);
    await page.locator('[data-group=body]').click();
    await slide('sink',36);await slide('lean',6);await shot('tune-body');
    assert.equal(await page.evaluate(()=>run.time),time);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>run.correction),null);
    await page.selectOption('#speed','4');await click('play');await state('check');
    await shot('hand-closed');
    await click('intervene');
    await page.locator('[data-group=left]').click();
    await slide('index',-10);await slide('thumb',6);await slide('turn',16);
    await shot('tune-hand');
    assert.equal(await page.evaluate(()=>run.time),3.5);
    await click('commitTune');await state('check');
    assert.equal(await page.evaluate(()=>run.correction.delta.left.index),-10);
    assert.ok(await page.isDisabled('#play'));
    await click('approve');await state('check');
    assert.equal(await page.textContent('#controlMode'),'中枢自动');
    await click('intervene');await page.locator('[data-group=right]').click();
    await slide('middle',17);await page.selectOption('#duration','hold');
    await click('commitTune');
    await click('ieTab');await click('cellTab');
    assert.equal(await page.evaluate(()=>run.correction.delta.right.middle),17);
    await click('release');await state('check');
    assert.equal(await page.evaluate(()=>run.correction),null);
    await click('approve');await state('done');
    const file=page.waitForEvent('download');await click('export');
    const record=JSON.parse(await fs.readFile(await (await file).path(),'utf8'));
    assert.equal(record.events.filter(e=>e.event==='人工通过').length,2);
    assert.equal(record.events.filter(e=>e.correction).length,2);
    await click('restart');
    assert.equal(await page.evaluate(()=>run.events.length),0);
    await page.click('.workrow:nth-child(3)');
    assert.ok(await page.isDisabled('#intervene'));
    await click('play');
    for(const [width,height] of [[1280,720],[950,690],[390,840],[320,640]]){
      await page.setViewportSize({width,height});await click('intervene');
      await page.locator('[data-group=left]').click();await shot('tune'+width);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await click('cancelTune');
    }
    await click('edit');await click('inspection');await click('apply');
    assert.ok(await page.isDisabled('#intervene'));
    assert.deepEqual(errors,[]);
    console.log('Automatic posture / human intervention UI passed');
  }finally{await browser.close()}
})();
