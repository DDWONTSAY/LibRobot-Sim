'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
  const noGL=!!process.env.NO_GL;
  const b=await chromium.launch({channel:'msedge',headless:true,args:noGL?['--disable-webgl']:[]});
  try{
    const p=await b.newPage({viewport:{width:1440,height:900}}),errors=[];
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    p.setDefaultTimeout(8000);
    const click=id=>p.click('#'+id),shot=name=>p.screenshot({path:'.local/'+name+(noGL?'-2d':'')+'.png'});
    await p.goto(pathToFileURL(path.resolve('index.html')).href);
    assert.deepEqual(errors,[]);assert.equal(await p.evaluate(()=>spatial),!noGL);
    await shot('spatial');
    assert.match(await p.textContent('#forecast'),/已补偿/);
    await click('compensate');assert.match(await p.textContent('#forecast'),/投影越界.*接触不足/);
    await click('compensate');await click('execute');
    await p.waitForFunction(()=>terminal.index===2);await click('pause');
    assert.equal(await p.textContent('#contactCount'),'左 4 / 右 4');await shot('balanced');
    await click('halt');await click('home');await p.waitForFunction(()=>terminal.status==='done');
    if(!noGL){await click('front');await click('side');await click('orbit')}
    if(!noGL){
      await click('front');
      await p.click('[data-action=wave]');
      await p.waitForFunction(()=>terminal.index>=1&&terminal.index<=4);
      await click('pause');
      assert.ok(await p.evaluate(()=>stability.points[7][1]>stability.points[6][1]+.23));
      assert.equal(await p.isVisible('.joint'),false);
      await shot('wave-3d');
      for(const [value,name] of [['1','右臂'],['2','左臂']]){
        await p.selectOption('#armView',value);
        assert.equal(await p.textContent('#armName'),name);
        assert.equal(await p.isVisible('#stability'),false);
        await shot('detail-'+value);
        await click('jointTab');assert.equal(await p.textContent('#name'),name[0]+'肘关节');
        await click('next');assert.equal(await p.textContent('#name'),name[0]+'腕关节');
        await click('next');assert.equal(await p.textContent('#name'),name[0]+'肩关节');
        await click('commandTab');
        await click('annotations');
        assert.equal(await p.locator('#joints button:visible').count(),3);
        await click('annotations');
      }
      await p.selectOption('#armView','5');
      await click('front');await p.waitForTimeout(200);await shot('head-front');
      await click('rear');await p.waitForTimeout(200);await shot('head-rear');
      assert.equal(await p.getAttribute('#rear','aria-pressed'),'true');
      const before=await p.evaluate(()=>center.target.slice());
      for(const id of ['17','1','18']){
        await p.click('[data-neck="'+id+'"]');
        assert.equal(await p.inputValue('#axis'),id);
        assert.equal(await p.textContent('#name'),'颈部');
        assert.deepEqual(await p.evaluate(()=>center.target.slice()),before);
      }
      await click('commandTab');await click('orbit');
      for(const width of [320,390,768,1440]){
        await p.setViewportSize({width,height:width===1440?900:740});
        await p.waitForTimeout(100);
        assert.ok(await p.evaluate(()=>{
          const readout=document.querySelector('#neckAxes').getBoundingClientRect();
          const zoom=document.querySelector('.zoom').getBoundingClientRect();
          return readout.right<=zoom.left&&readout.left>=0;
        }),'neck controls at '+width);
        if(width===390||width===1440)await shot('head-'+width);
      }
      await p.selectOption('#armView','3');
      assert.equal(await p.isVisible('#neckAxes'),false);
      assert.equal(await p.textContent('#armName'),'躯干');
      await click('front');await shot('torso-front');
      await click('rear');await shot('torso-back');
      for(const width of [320,390,681,960,1011,1131,1440]){
        await p.setViewportSize({width,height:width===1440?900:740});
        await p.waitForTimeout(90);
        assert.ok(await p.evaluate(()=>{
          const rect=id=>document.getElementById(id).getBoundingClientRect();
          const a=rect('perspective'),b=rect('spatial');
          return a.right<=rect('viewport').right&&(a.right<=b.left||a.top>=b.bottom);
        }),'view controls at '+width);
      }
      await click('jointTab');assert.equal(await p.textContent('#name'),'腰部');
      assert.equal(await p.locator('#joints button:visible').count(),3);
      await click('next');assert.equal(await p.textContent('#name'),'骨盆');
      await click('next');assert.equal(await p.textContent('#name'),'胸椎');
      await click('commandTab');
      await p.selectOption('#armView','0');
      assert.ok(await p.isVisible('#stability'));
      await click('pause');
      await p.waitForFunction(()=>terminal.status==='done');
      await click('orbit');
      await p.fill('#commandText','右肩 90 度 + 右肩前举 150 度，保持 1 秒，站立');
      await click('execute');
      await p.waitForSelector('#chestWarning:visible');
      assert.match(await p.textContent('#chestWarning'),/右上臂/);
      await shot('chest-warning');
      await p.waitForFunction(()=>terminal.status==='done');
      assert.ok(await p.isHidden('#chestWarning'));
      await click('annotations');
    }
    await p.click('button.joint[aria-label="右肩"]');
    await p.selectOption('#axis','21');await p.fill('#number','73');await click('send');
    await p.waitForFunction(()=>center.actual[21]===73&&!pending);
    assert.equal(await p.textContent('#angle'),'73.0');await shot('axis');
    await click('commandTab');await p.click('#phrases button:nth-child(3)');
    assert.match(await p.textContent('#forecast'),/越界/);
    await click('execute');await p.waitForFunction(()=>terminal.index===1);await click('pause');
    assert.equal(await p.textContent('#balanceFlag'),'投影在外');await shot('single');
    const download=p.waitForEvent('download');await click('saveTrace');
    const state=JSON.parse(await require('fs/promises').readFile(await (await download).path(),'utf8'));
    assert.equal(state.axes.length,30);assert.equal(state.joints.length,16);
    assert.ok(state.balance.margin<0&&state.terminal.steps[0].balance.minimum<0);
    await click('halt');await click('home');await p.waitForFunction(()=>terminal.status==='done');
    await click('commandTab');
    await p.click('[data-action=squat]');await p.waitForFunction(()=>terminal.status==='done');await shot('low');
    await click('bones');await click('body');
    if(!noGL)await click('spatial');
    for(const width of [1024,768,390,320]){
      await p.setViewportSize({width,height:740});await p.waitForTimeout(120);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'width '+width);
      if(width===320){
        assert.equal(await p.isVisible('#inset'),false);
        await shot('spatial-mobile');await click('foldBalance');assert.ok(await p.isVisible('#inset'));
      }
    }
    assert.deepEqual(errors,[]);console.log('Spatial mode passed',noGL?'2D':'3D');
  }finally{await b.close()}
})();
