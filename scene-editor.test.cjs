'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
  const noGL=!!process.env.NO_GL;
  const browser=await chromium.launch({channel:'msedge',headless:true,args:noGL?['--disable-webgl']:[]});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    const click=id=>p.click('#'+id),shot=name=>p.screenshot({path:'.local/'+name+(noGL?'-2d':'')+'.png'});
    p.setDefaultTimeout(7000);
    await p.goto(pathToFileURL(path.resolve('index.html')).href);
    await click('worldButton');await shot('sensing');
    assert.match(await p.textContent('#senseRows'),/周转箱0.68 m/);
    const before=await p.textContent('#walkPlan');
    await click('editScene');await shot('editor-lab');
    const at=(x,z)=>p.evaluate(([x,z])=>{
      const pt=new DOMPoint(x*100,z*100).matrixTransform(document.getElementById('planBoard').getScreenCTM());
      return [pt.x,pt.y];
    },[x,z]);
    async function move(x,z,a,b){
      await p.mouse.move(...await at(x,z));await p.mouse.down();
      await p.mouse.move(...await at(a,b),{steps:7});await p.mouse.up();
    }
    await move(1,.46,0,0);
    assert.ok(await p.isDisabled('#applyPlan'));assert.match(await p.textContent('#planInfo'),/起点/);
    await click('undoPlan');assert.ok(await p.isEnabled('#applyPlan'));
    await click('redoPlan');assert.ok(await p.isDisabled('#applyPlan'));
    await click('undoPlan');await move(1,.46,1.5,-.6);
    assert.equal(await p.inputValue('#planX'),'1.5');
    assert.equal(await p.inputValue('#planZ'),'-0.6');
    const download=p.waitForEvent('download');await click('exportPlan');
    const file=await (await download).path();
    await click('cancelPlan');assert.equal(await p.textContent('#walkPlan'),before);
    await click('editScene');
    await p.setInputFiles('#planFile',{name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')});
    await p.waitForFunction(()=>document.getElementById('planInfo').classList.contains('error'));
    await p.setInputFiles('#planFile',file);
    await p.waitForFunction(()=>document.getElementById('planSelect').value==='A');
    await click('applyPlan');
    assert.notEqual(await p.textContent('#walkPlan'),before);
    assert.equal(await p.evaluate(()=>terminal.layout.route([0,0],terminal.layout.stops.B).length),2);
    await shot('new-lab');
    await p.reload();await click('worldButton');
    assert.equal(await p.evaluate(()=>terminal.layout.obstacles[2].x),1.5);
    await click('editScene');await p.click('#palette button:last-child');
    assert.equal(await p.inputValue('#planSelect'),'D');
    await p.fill('#planR','.25');await click('applyPlan');
    await p.click('#zoneButtons button:last-child');assert.equal(await p.inputValue('#commandText'),'前往 D 区');
    await click('editScene');await click('defaultPlan');await click('applyPlan');
    await p.click('#senseRows [data-target="周转箱"]');
    assert.equal(await p.inputValue('#commandText'),'靠近周转箱');
    await shot('approach');
    await p.selectOption('#rate','12');await click('execute');
    assert.ok(await p.isDisabled('#editScene'));
    await p.waitForFunction(()=>terminal.status==='done',null,{timeout:25000});
    assert.match(await p.textContent('#senseRows'),/周转箱0.47 m正前/);
    for(const width of [1024,768,390,320]){
      await p.setViewportSize({width,height:740});await p.waitForTimeout(100);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'width '+width);
      await click('editScene');
      assert.ok(await p.evaluate(()=>{const d=document.querySelector('#sceneEditor');return d.scrollWidth<=d.clientWidth+1}),'editor width '+width);
      if(width===390)await shot('mobile-editor');
      await click('cancelPlan');
    }
    assert.deepEqual(errors,[]);console.log('Scene editor and sensing passed',noGL?'2D':'3D');
  }finally{await browser.close()}
})();
