const test=require('node:test'),assert=require('node:assert/strict');
const zip=require('./tests/zip-fixture.cjs');
const Pack=require('./case-pack'),W=require('./workflow');

const path='demo/plans/A-LF01-chest.json',text=JSON.stringify(W.sample);
test('case packs index only plans and read stored and deflated UTF-8 work',async()=>{
  const entries=await Pack.open(new Blob([zip([
    ['demo/actions.csv',''],['demo/report.json','{}'],['demo/plans/tool.js','throw Error()'],
    ['../plans/x.json','{}'],['demo/plans/other/x.json','{}'],
    [path,text],['plans/B-LF02-chart.json',JSON.stringify(W.inspection),0]
  ])]));
  assert.deepEqual(entries.map(e=>e.label),['甲 · LF01 · 胸前装配','乙 · LF02 · 原表文字']);
  for(const [i,entry] of entries.entries())assert.equal(W.parse(await entry.text()).name,[W.sample,W.inspection][i].name);
});

test('case packs reject invalid directories, duplicates, excessive sizes and corrupt payloads',async()=>{
  for(const bytes of [Buffer.alloc(2),zip([['a.json',text]]),zip([[path,text],[path,text]]),
    zip([[path,text,12]]),zip([[path,'a'.repeat(512001)]]),zip([[path,text]]).subarray(0,-4)])
    await assert.rejects(Pack.open(new Blob([bytes])));
  const broken=zip([[path,text,0]]);
  broken[30+path.length]^=1;
  const [entry]=await Pack.open(new Blob([broken]));
  await assert.rejects(entry.text(),/校验失败/);
  const extra=zip([[path,text]]);
  extra.writeUInt32LE(1,extra.readUInt32LE(extra.length-6)+24);
  const [large]=await Pack.open(new Blob([extra]));
  await assert.rejects(large.text(),/损坏/);
});
