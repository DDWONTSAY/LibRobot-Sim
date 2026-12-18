/* Integer MOD counts, with rounding only at the display boundary. */
(function(root){
  'use strict';
  const ms=129;
  const codes=['M1','M2','M3','M4','M5','G0','G1','G3','P0','P2','P5','F3','E2','R2','D3','A4','C4','W5','B17','S30'];
  function parse(input,label=''){
    if(String(input??'').length>100)throw Error(label+'动作过长，请拆行');
    const raw=String(input??'').trim().toUpperCase().replace(/[ +]/g,'');
    if(['D','H'].includes(raw))return {raw,count:0,high:false};
    const tokens=raw.match(/[A-Z]\d+/g)||[];
    if(!raw||tokens.join('')!==raw||tokens.some(t=>!codes.includes(t)))throw Error(label+'请核对 MOD 代码，如 M3G1、P2、H、D');
    return {raw,count:tokens.reduce((sum,t)=>sum+Number(t.slice(1)),0),high:tokens.some(t=>['G3','P2','P5','E2','D3','R2'].includes(t))};
  }
  function timing(step,label=''){
    const a=parse(step.leftMod,label+'左手 · '),b=parse(step.rightMod,label+'右手 · ');
    for(const [item,hand] of [[a,step.left],[b,step.right]]){
      if((item.raw==='H')!==(hand==='保持')||(item.raw==='D')!==(hand==='等待'))throw Error(label+'保持填 H，等待填 D，动作填写 MOD 代码');
    }
    if(a.high&&b.high)throw Error(label+'双手均需注意，请拆行为先后动作，并单独核对可并行的移动');
    const count=Math.max(a.count,b.count);
    if(!count)throw Error(label+'本行无有效 MOD 时值，请将零时值动作与对应移动合并');
    const sec=n=>n*ms/1000;
    return {leftMod:a.raw,rightMod:b.raw,leftCount:a.count,rightCount:b.count,mod:count,seconds:sec(count),
      leftSeconds:sec(a.count||count),rightSeconds:sec(b.count||count)};
  }
  const api={parse,timing,codes,ms};
  if(typeof module==='object')module.exports=api;else root.Mod=api;
})(globalThis);
