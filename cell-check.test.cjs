const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const fs=require('node:fs/promises');
(async()=>{
  const flat=!!process.env.NO_GL;
  const browser=await chromium.launch({channel:'msedge',headless:true,args:flat?['--disable-webgl']:[]});
  try{
    const page=await browser.newPage({offline:true,viewport:{width:1366,height:800}});
    const errors=[];
    page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    page.setDefaultTimeout(15000);
    const click=id=>page.click('#'+id);
    const ready=()=>page.waitForSelector('#auditSave:enabled');
    const shot=name=>page.screenshot({path:'.local/cell26/'+name+(flat?'-2d':'')+'.png'});
    const exportReport=async()=>{
      const event=page.waitForEvent('download');
      await click('auditSave');
      return JSON.parse(await fs.readFile(await (await event).path(),'utf8'));
    };
    const state=()=>page.evaluate(()=>JSON.stringify({run,preview,tuning,view}));
    await page.goto(pathToFileURL(path.resolve('workcell.html')).href);
    assert.equal(await page.evaluate(()=>scene.is3d),!flat);
    const initial=await state();
    await click('checkCell');await ready();
    assert.match(await page.textContent('#auditStatus'),/未发现/);
    assert.equal(await page.isVisible('#auditZoom'),false);
    await shot('clear');
    await click('auditClose');
    assert.equal(await state(),initial);
    await click('load');
    await page.setInputFiles('#file',path.resolve('samples/workcell-rack.json'));
    await page.waitForFunction(()=>$('title').value.includes('物料架挡路'));
    await click('apply');
    await page.waitForSelector('#editor',{state:'hidden'});
    const before=await state();
    await click('checkCell');await ready();
    await page.locator('#auditSteps button').nth(2).click();
    await page.selectOption('#auditPairs','1');
    assert.equal(await page.isVisible('#auditPin'),true);
    assert.match(await page.textContent('#auditLocation'),/XYZ/);
    assert.equal(await page.locator('#auditSteps [aria-pressed=true]').getAttribute('value'),'3');
    await page.mouse.move(0,0);
    await shot('rack');
    if(!flat){await click('auditZoom');await shot('overview')}
    const report=await exportReport();
    assert.equal(report.flaggedSteps,5);
    assert.equal(report.steps.length,6);
    assert.equal(report.mode,'plan');
    assert.equal(report.zones[0].x,530);
    assert.equal(report.layout.items.at(-1).angle,90);
    assert.ok(report.steps[2].hits.some(h=>h.a==='左前臂'&&h.b.includes('物料架')&&h.stepSeconds>0));
    await click('auditPlan');await click('auditNow');await ready();
    assert.equal((await exportReport()).samples,1);
    await page.keyboard.press('Escape');
    assert.equal(await state(),before);
    await click('intervene');await page.locator('[data-group=body]').click();
    await page.locator('#trim-sink').evaluate(input=>{input.value=20;input.dispatchEvent(new Event('input'))});
    const tuned=await state();
    await click('checkCell');await ready();
    assert.equal((await exportReport()).correction.body.sink,20);
    await page.keyboard.press('Escape');
    assert.equal(await state(),tuned);
    await click('cancelTune');
    await page.locator('.workrow').nth(2).click();
    await click('checkCell');await ready();
    assert.equal((await exportReport()).steps[0].step,3);
    await click('auditClose');
    await page.locator('.workrow').nth(2).click();
    await page.selectOption('#speed','0.5');
    await click('play');await click('checkCell');await ready();
    assert.equal(await page.evaluate(()=>run.status),'paused');
    await click('auditClose');
    for(const [width,height] of [[1280,650],[390,844],[320,600]]){
      await page.setViewportSize({width,height});
      assert.ok(await page.evaluate(()=>{
        const box=$('robot').getBoundingClientRect();
        return [...document.querySelectorAll('.stageBar button')].every(button=>{
          const b=button.getBoundingClientRect();
          return !b.width||b.left>=box.left-1&&b.right<=box.right+1;
        });
      }),'clipped stage controls '+width);
      await shot('stage'+width);
      await click('checkCell');await ready();
      assert.ok(await page.evaluate(()=>['cellAudit','auditMain'].every(id=>$(id).scrollWidth<=$(id).clientWidth+1)&&
        $('auditSave').getBoundingClientRect().bottom<=innerHeight),'overflow '+width);
      await shot('check'+width);
      await click('auditClose');
    }
    await click('load');await click('inspection');await click('apply');
    assert.ok(await page.isDisabled('#checkCell'));
    assert.deepEqual(errors,[]);
    console.log('Offline industrial audit passed',flat?'2D':'3D');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
