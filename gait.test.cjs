'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
  const noGL=!!process.env.NO_GL;
  const browser=await chromium.launch({channel:'msedge',headless:true,args:noGL?['--disable-webgl']:[]});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    const click=id=>p.click('#'+id),shot=name=>p.screenshot({path:'.local/'+name+(noGL?'-2d':'')+'.png'});
    await p.goto(pathToFileURL(path.resolve('index.html')).href);
    assert.equal(await p.evaluate(()=>spatial),!noGL);
    await p.fill('#commandText','前进 2 步步长 18 厘米');
    assert.ok(await p.isDisabled('#execute'));
    await click('walkExample');
    assert.match(await p.textContent('#walkPlan'),/36 cm/);
    await click('execute');
    await p.waitForFunction(()=>terminal.current.gait?.swing===0&&terminal.progress>.38);
    await click('pause');
    assert.equal(await p.textContent('#walkSupport'),'左脚');
    assert.equal(await p.textContent('#contactCount'),'左 4 / 右 0');
    const frozen=await p.evaluate(()=>stability.points);
    await shot('gait');
    if(!noGL){
      await p.selectOption('#armView','4');
      assert.match(await p.textContent('#rightSupport'),/离地 .* mm/);
      assert.equal(await p.textContent('#leftSupport'),'接触 4 / 4');
      assert.equal(await p.locator('#links circle').count(),8);
      await shot('leg-swing');
      await click('jointTab');
      assert.equal(await p.textContent('#name'),'右膝关节');
      assert.equal(await p.locator('#joints button:visible').count(),6);
      await click('previous');assert.equal(await p.textContent('#name'),'右髋关节');
      await click('previous');assert.equal(await p.textContent('#name'),'左踝关节');
      await click('commandTab');
    }
    const download=p.waitForEvent('download');await click('saveTrace');
    const state=JSON.parse(await require('fs/promises').readFile(await (await download).path(),'utf8'));
    assert.equal(state.terminal.state,'paused');
    assert.equal(state.balance.simulation,'planned-gait');
    assert.ok(state.balance.walk.margin>0);
    assert.equal(state.balance.walk.landing[1],.24);
    assert.deepEqual(frozen,await p.evaluate(()=>stability.points));
    await click('pause');
    await p.waitForFunction(()=>terminal.status==='done',null,{timeout:45000});
    assert.equal(await p.textContent('#walkPosition'),'36.0 cm');
    assert.equal(await p.textContent('#contactCount'),'左 4 / 右 4');
    if(!noGL)assert.equal(await p.textContent('#rightSupport'),'接触 4 / 4');
    for(const width of [1024,390,320]){
      await p.setViewportSize({width,height:740});await p.waitForTimeout(100);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'width '+width);
      if(!noGL){
        assert.ok(await p.evaluate(()=>{
          const rect=id=>document.getElementById(id).getBoundingClientRect();
          const info=rect('legReadout'),view=rect('viewport');
          return [...document.querySelectorAll('#links circle')].every(c=>{
            const r=c.getBoundingClientRect();
            return r.top>=view.top&&r.bottom<=view.bottom&&r.left>=view.left&&r.right<=view.right&&
              (r.bottom<=info.top||r.left>=info.right);
          });
        }),'foot markers at '+width);
        if(width===320)await shot('leg-mobile');
      }
    }
    assert.deepEqual(errors,[]);console.log('Gait passed',noGL?'2D':'3D');
  }finally{await browser.close()}
})();
