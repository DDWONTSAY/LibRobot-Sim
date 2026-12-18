// Optional browser regression checks. Requires Playwright and Microsoft Edge.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const fs = require('node:fs/promises');
(async()=>{
  const browser = await chromium.launch({channel:'msedge',headless:true});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.setDefaultTimeout(6000);
    await page.goto(pathToFileURL(path.join(__dirname,'index.html')).href);
    const shot=async name=>page.screenshot({path:'.local/'+name+'.png'});
    const ready=()=>page.waitForFunction(()=>!center.moving && !pending);
    const checkFit=async()=>{
      await page.waitForTimeout(120);
      const problems=await page.evaluate(()=>{
        const bad=[];
        const bounds=scene.getBoundingClientRect();
        for(const dot of dots) {
          if(!dot.getClientRects().length)continue;
          const r=dot.getBoundingClientRect();
          if(r.top<bounds.top || r.bottom>bounds.bottom || r.left<bounds.left || r.right>bounds.right) bad.push(dot.title);
        }
        const visible=Object.values(tags).filter(t=>!t.hidden).map(t=>t.getBoundingClientRect());
        visible.forEach((a,i)=>visible.slice(i+1).forEach(b=>{
          if(a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top) bad.push('label overlap');
        }));
        if(document.documentElement.scrollWidth>window.innerWidth) bad.push('horizontal overflow');
        if(window.innerWidth<=680 && document.querySelector('.dock').getBoundingClientRect().top>bounds.bottom+20)
          bad.push('mobile controls separated from figure');
        return bad;
      });
      assert.deepEqual(problems,[]);
    };
    await checkFit();
    await shot('main');
    if(await page.isVisible('#annotations')){
      assert.equal(await page.isVisible('.core'),false);
      await page.click('#annotations');
      await checkFit();
    }
    await page.click('.core');
    const download=page.waitForEvent('download');
    await page.click('#download');
    const dump=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
    assert.equal(dump.joints.length,16);
    await page.click('#next');
    assert.equal(await page.textContent('#name'),'颈部');
    await page.click('button.joint[aria-label="右肘"]');
    await page.fill('#number','155');
    await page.click('#send');
    assert.equal(await page.textContent('#angle'),'30.0');
    await page.fill('#number','96');
    await page.click('#send');
    await page.click('#pause');
    const frozen=await page.textContent('#angle');
    await page.waitForTimeout(250);
    assert.equal(await page.textContent('#angle'),frozen);
    await page.click('#pause');await ready();
    assert.equal(await page.textContent('#angle'),'96.0');
    assert.ok((await page.textContent('#history')).includes('已到达 96°'));
    await page.click('#reset');await ready();
    await page.click('#bones');await page.click('#expand');await checkFit();
    await page.keyboard.press('Escape');await page.click('#body');
    await page.click('[data-action=wave]');
    await page.waitForFunction(()=>terminal.index>=1&&terminal.index<6);
    await shot('wave');await ready();
    for(const [width,height] of [[1440,900],[1280,720],[960,740],[768,1024],[390,840],[320,640]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>window.scrollTo(0,0));
      console.log('Testing',width,height);
      for(const name of ['squat','stretch','stand']) {
        await page.click('[data-action='+name+']');await ready();await checkFit();
        if(width===1440 || width===390) await shot(name+width);
      }
    }
    await page.click('#clear');
    assert.equal(await page.textContent('#history'),'暂无日志');
    assert.deepEqual(errors,[]);
    console.log('Browser checks passed');
  } finally {await browser.close()}
})();
