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
    page.setDefaultTimeout(10000);
    const click=s=>page.click('#'+s);
    const shot=async name=>{await page.waitForTimeout(350);await page.screenshot({path:'.local/'+name+'.png',fullPage:true})};
    const state=async status=>page.waitForFunction(s=>run.status===s,status);
    await page.goto(pathToFileURL(path.join(__dirname,'index.html')).href);
    await page.click('a[href="workcell.html"]');
    await page.waitForSelector('.workrow');
    await click('load');await click('sample');await click('apply');
    console.log(await page.textContent('#space'));
    await shot('station');
    await click('kinematics');
    assert.match(await page.textContent('#margin'),/67.6 mm/);
    const poseFile=page.waitForEvent('download');
    await click('snapshot');
    const pose=JSON.parse(await fs.readFile(await (await poseFile).path(),'utf8'));
    assert.equal(pose.arms.length,2);
    await shot('kinematics');
    await click('kinematics');
    if(await page.isVisible('#full')){
      await click('full');await shot('full');
      await click('closer');assert.equal(await page.textContent('#homeView'),'115%');
      await click('homeView');assert.equal(await page.textContent('#homeView'),'100%');
      await click('camLeft');await shot('tool-hand');
      await page.setViewportSize({width:390,height:740});
      await shot('tool-hand-mobile');
      await page.setViewportSize({width:1440,height:900});
      await click('closeup');
      await page.locator('.workrow').nth(1).click();
      assert.match(await page.textContent('#stageStatus'),/步末预览/);
      await shot('cell-preview');await click('play');
      assert.equal(await page.isVisible('#stageStatus'),false);
    }
    await page.selectOption('#speed','4');
    await click('step');await state('paused');
    await click('play');await state('check');
    await shot('review');
    await click('reject');await state('rejected');
    assert.ok(await page.isDisabled('#play'));
    const file=page.waitForEvent('download');
    await click('export');
    const record=JSON.parse(await fs.readFile(await (await file).path(),'utf8'));
    assert.equal(record.status,'rejected');
    await click('restart');await click('play');await state('check');
    await click('approve');await state('check');await click('approve');await state('done');
    await click('edit');await click('inspection');await click('apply');
    assert.match(await page.textContent('#type'),/文字/);
    await click('load');
    await page.fill('#data','工序,时长秒,左手,右手\n测试,1,抓取,等待');
    await click('apply');assert.match(await page.textContent('#error'),/左手/);
    for(const name of ['inspection.csv','two-hand.json']){
      await page.setInputFiles('#file',path.join(__dirname,'samples',name));
      await page.waitForFunction(s=>document.querySelector('#title').value===s,name.startsWith('inspection')?'inspection':'双件配套装盘');
      await click('apply');
      assert.equal(await page.locator('.workrow').count(),name.startsWith('inspection')?3:6);
      await click('edit');
    }
    await click('sample');await shot('editor');await click('apply');
    await page.click('.workrow:nth-child(3)');await shot('transfer');
    await click('play');
    for (const [width,height] of [[1280,720],[950,690],[390,840],[320,640]]){
      await page.setViewportSize({width,height});
      await shot('work'+width);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    assert.deepEqual(errors,[]);
    console.log('Workcell browser tests passed');
  }finally{await browser.close()}
})();
