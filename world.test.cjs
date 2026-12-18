'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
  const noGL=!!process.env.NO_GL;
  const browser=await chromium.launch({channel:'msedge',headless:true,args:noGL?['--disable-webgl']:[]});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    const click=id=>p.click('#'+id),shot=name=>p.screenshot({path:'.local/'+name+(noGL?'-2d':'')+'.png'});
    p.setDefaultTimeout(9000);
    await p.goto(pathToFileURL(path.resolve('index.html')).href);
    await click('worldButton');await shot('workshop');
    assert.equal(await p.evaluate(()=>labMode),noGL?'map':'overview');
    assert.match(await p.textContent('#walkPlan'),/移动/);
    await click('map');await shot('map');
    async function pick(x,z){
      const [a,b]=await p.evaluate(([x,z])=>{
        const rect=scene.getBoundingClientRect();
        return [rect.x+rect.width/2+x*mapScale,rect.y+rect.height/2-8+z*mapScale];
      },[x,z]);
      await p.mouse.click(a,b);
    }
    await pick(1,.46);
    assert.ok(await p.isDisabled('#execute'));assert.match(await p.textContent('#labHint'),/周转箱/);
    await pick(2.15,1.2);assert.equal(await p.inputValue('#commandText'),'前往 B 区');
    if(!noGL)await click('overview');
    await p.selectOption('#rate','12');await click('execute');
    await p.waitForFunction(()=>terminal.index>3);await click('pause');
    assert.ok(await p.isDisabled('#worldButton'));
    if(!noGL){await click('follow');await shot('follow');await click('overview')}
    const time=await p.evaluate(()=>terminal.time);await p.waitForTimeout(200);
    assert.equal(await p.evaluate(()=>terminal.time),time);
    await click('pause');
    await p.waitForFunction(()=>terminal.status==='done',null,{timeout:55000});
    const pose=await p.evaluate(()=>stability.pose);
    assert.ok(Math.abs(pose.x-2.15)<1e-6&&Math.abs(pose.z-1.2)<1e-6);
    const download=p.waitForEvent('download');await click('saveTrace');
    const state=JSON.parse(await require('fs/promises').readFile(await (await download).path(),'utf8'));
    assert.equal(state.scene.obstacles.length,5);assert.ok(state.terminal.world);
    await click('returnZero');assert.ok(await p.isEnabled('#execute'));
    await click('resetLab');assert.equal(await p.evaluate(()=>stability.pose.x),0);
    await p.fill('#commandText','左转 90 度，前进 1 步，右移 1 步，后退 1 步');
    await click('execute');await p.waitForFunction(()=>terminal.status==='done',null,{timeout:25000});
    assert.ok(Math.abs(await p.evaluate(()=>stability.pose.z)-.08)<1e-6);
    await click('resetLab');await click('map');
    for(const width of [1024,768,390,320]){
      await p.setViewportSize({width,height:740});await p.waitForTimeout(150);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'width '+width);
      if(width===390)await shot('map-mobile');
    }
    await click('worldButton');assert.ok(await p.isVisible('#stability'));
    assert.deepEqual(errors,[]);console.log('Miniature world passed',noGL?'2D':'3D');
  }finally{await browser.close()}
})();
