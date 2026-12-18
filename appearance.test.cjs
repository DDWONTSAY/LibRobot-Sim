'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const zip=require('./tests/zip-fixture.cjs'),Work=require('./workflow');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    const p=await browser.newPage({offline:true,viewport:{width:1280,height:720}}),errors=[];
    p.setDefaultTimeout(18000);
    p.on('pageerror',e=>errors.push(e.message));
    const go=file=>p.goto(pathToFileURL(path.resolve(file+'.html')).href);
    const click=id=>p.click('#'+id),theme=()=>p.getAttribute('html','data-theme');
    await go('index');assert.equal(await theme(),'light');
    await click('themeSwitch');await p.reload();assert.equal(await theme(),'dark');
    await click('themeSwitch');
    const box=await p.locator('#scene').boundingBox();
    const x=box.x+box.width/2,y=box.y+box.height*.33;
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+26,y);await p.mouse.move(x,y);await p.mouse.up();
    assert.ok(await p.isVisible('#commandPanel'));
    await p.mouse.click(x,y);
    assert.equal(await p.evaluate(()=>selected),2);
    assert.ok(await p.isVisible('#joint-info'));
    assert.equal(await p.evaluate(()=>terminal.active||center.moving),false);
    await go('workcell');
    const original=await p.textContent('#name');
    await click('load');
    const upload=buffer=>p.setInputFiles('#file',{name:'cases.zip',mimeType:'application/zip',buffer});
    await upload(Buffer.from('invalid'));await p.waitForSelector('#error:not(:empty)');
    assert.ok(await p.isDisabled('#apply'));
    await upload(zip([
      ['plans/A-LF01-chart.json',JSON.stringify(Work.inspection)],
      ['plans/A-LF01-chest.json',JSON.stringify(Work.sample)],
      ['plans/B-LF02-broken.json','{']
    ]));
    await p.waitForSelector('#packPreview[data-art]');
    assert.equal(await p.textContent('#apply'),'加载「胸前装配」');
    await p.click('#products [value="乙"]');await p.waitForSelector('#error:not(:empty)');
    assert.ok(await p.isDisabled('#apply'));
    assert.equal(await p.textContent('#name'),original);
    await p.click('#products [value="甲"]');await p.waitForSelector('#apply:enabled');
    await click('apply');assert.equal(await p.textContent('#name'),Work.sample.name);
    await click('trackIn');
    assert.ok(await p.evaluate(()=>document.querySelector('.track').clientWidth>document.querySelector('.scroll').clientWidth));
    await click('trackFit');assert.ok(await p.isDisabled('#trackOut'));
    const bar=p.locator('.lane').first().locator('button').nth(2);
    await bar.click();assert.equal(await p.evaluate(()=>preview),2);
    assert.equal(await p.evaluate(()=>run.time),0);
    await bar.click();assert.equal(await p.evaluate(()=>preview),null);
    await p.setViewportSize({width:390,height:740});
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log('Appearance, picking, ZIP recovery and timeline checks passed');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
