const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const b=await chromium.launch({channel:'msedge',headless:true,args:process.env.NO_GL?['--disable-webgl']:[]});
 try{
 const p=await b.newPage({viewport:{width:1440,height:900}}),errors=[];
 p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
 p.setDefaultTimeout(5500);
 const click=id=>p.click('#'+id),tab=i=>p.click('[data-page="'+i+'"]'),status=()=>p.textContent('#bookStatus');
 const shot=async name=>{await p.waitForTimeout(160);await p.screenshot({path:'.local/'+name+(process.env.NO_GL?'-2d':'')+'.png'})};
 const state=s=>p.waitForFunction(s=>run.status===s,s);
 await p.goto(pathToFileURL(path.resolve('workcell.html')).href);
 assert.equal(await p.evaluate(()=>run.plan.mod),17);
 await click('studioTab');await shot('design');
 await p.click('.zoneMap [data-zone=P1]');assert.equal(await p.locator('.linked').count(),2);
 const startCell=p.locator('[data-key=title]').first();
 await startCell.evaluate(n=>{const data=new DataTransfer();data.setData('text/plain','新取位\t到料位\tP1\tM3');n.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,cancelable:true}))});
 assert.equal(await startCell.inputValue(),'新取位');await click('undoDesign');
 await p.selectOption('.sBar select','秒');assert.equal(await p.locator('[data-key=leftSeconds]').nth(1).inputValue(),'0.129');
 await p.selectOption('.sBar select','MOD');
 await click('verifyBook');console.log(await status());assert.match(await status(),/2.193/);
 await tab(4);await shot('paper');assert.equal(await p.locator('.symbolChart').count(),12);
 assert.equal(await p.locator('.handGrid thead tr:last-child th').count(),16);
 assert.equal(await p.locator('.handGrid tbody tr').count(),6);
 assert.equal(await p.locator('.handGrid tfoot td').nth(-2).textContent(),'2.193');
 await p.pdf({path:'.local/hand-grid.pdf',preferCSSPageSize:true});
 await click('sopBook');await tab(2);await shot('sopFields');await tab(4);await shot('sopPaper');await p.pdf({path:'.local/sop-print.pdf',preferCSSPageSize:true});
 await click('twoBook');await tab(1);await shot('zones');
 const rect=await p.locator('.zoneMap [data-zone=P1]').boundingBox();
 const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
 await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+27,y,{steps:5});await p.mouse.up();
 await p.waitForFunction(()=>Number(document.getElementById('zone-x').value)>430);
 await click('undoDesign');assert.equal(await p.inputValue('#zone-x'),'430');
 await p.fill('#zone-qty','0');await p.press('#zone-qty','Tab');
 await tab(0);
 const left=p.locator('[data-key=leftTarget]').first();
 await left.focus();await p.click('.skuList button:first-of-type');
 assert.equal(await left.inputValue(),'@D1');
 await click('verifyBook');assert.match(await status(),/缺料/);
 const wait=p.waitForEvent('download');await click('xlsx');const file=await wait;
 await p.setInputFiles('#bookFile',await file.path().then(async f=>({name:'demo.xlsx',mimeType:'application/octet-stream',buffer:await require('node:fs/promises').readFile(f)})));
 await p.waitForTimeout(300);console.log(await status());assert.match(await status(),/缺料/);
 await click('useBook');await click('play');await state('shortage');await shot('shortage');
 await click('feed');await state('paused');await click('play');await state('check');
 assert.equal(await p.evaluate(()=>run.time),.645);await shot('mod-run');
 await click('approve');await state('check');await click('approve');await state('done');
 assert.deepEqual(await p.evaluate(()=>Object.values(run.stock).map(q=>q.qty)),[0,1,0,1]);
 await click('ieTab');await shot('mod-ie');assert.match(await p.textContent('#metrics'),/2.193/);
 await click('cellTab');await click('edit');await tab(3);await p.click('.sBar button:has-text("单左臂")');await click('verifyBook');assert.match(await status(),/右手/);
 await click('undoDesign');await click('verifyBook');assert.match(await status(),/缺料/);
 await tab(0);
 for(const [width,height] of [[1280,720],[800,650],[390,840]]){
   await p.setViewportSize({width,height});await shot('studio'+width);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 assert.deepEqual(errors,[]);console.log('Studio browser checks passed');
 }finally{await b.close()}
})();
