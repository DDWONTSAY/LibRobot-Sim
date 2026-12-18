/* Station JSON is in mm. The solver and Three.js operate in metres. */
(function(root){
  'use strict';
  const near=148;
  const limits={width:[1000,2200],depth:[400,1000],height:[750,1040],upper:[260,420],fore:[250,400]};
  const types={
    left:{name:'左手料盒',w:226,d:226},right:{name:'右手料盒',w:226,d:226},
    tray:{name:'双槽托盘',w:418,d:252},
    jig:{name:'定位夹具',w:150,d:110},belt:{name:'滚筒线',w:410,d:160},rack:{name:'物料架',w:285,d:145}
  };
  const extras=['jig','belt','rack'];
  function standard(){
    return {format:'librobot.station/1',width:1440,depth:500,height:900,upper:323,fore:315,
      items:[{type:'right',x:-430,z:335,angle:0},{type:'tray',x:0,z:397,angle:0},
        {type:'left',x:430,z:335,angle:0}]};
  }
  function parse(raw){
    if(raw?.format!=='librobot.station/1'||!Array.isArray(raw.items)||raw.items.length>15)
      throw new Error('请选择 LibRobot 工位 JSON，最多放置 12 个附加设备');
    const valid={format:raw.format};
    for(const [k,[lo,hi]] of Object.entries(limits)){
      if(!Number.isInteger(raw[k])||raw[k]<lo||raw[k]>hi)throw new Error(k+' 应为 '+lo+' 至 '+hi+' mm 的整数');
      valid[k]=raw[k];
    }
    valid.items=raw.items.map((p,i)=>{
      if(!p||typeof p.type!=='string'||!Object.hasOwn(types,p.type)||
        !Number.isInteger(p.x)||Math.abs(p.x)>1100||!Number.isInteger(p.z)||p.z<near||p.z>1148||
        !(extras.includes(p.type)?[0,90,180,270]:[0]).includes(p.angle))
        throw new Error('第 '+(i+1)+' 个设备类型、坐标或方向无效');
      return {type:p.type,x:p.x,z:p.z,angle:p.angle};
    });
    for(const key of ['left','right','tray'])if(valid.items.filter(o=>o.type===key).length!==1)
      throw new Error('工位需要左右各一个料盒和一个双槽托盘');
    return valid;
  }
  function footprint(item){
    const {w,d}=types[item.type];
    return item.angle%180?{w:d,d:w}:{w,d};
  }
  function overlaps(a,b){
    const p=footprint(a),q=footprint(b);
    return Math.abs(a.x-b.x)*2<p.w+q.w && Math.abs(a.z-b.z)*2<p.d+q.d;
  }
  function measure(a,b){
    const p=footprint(a),q=footprint(b);
    const dx=Math.abs(a.x-b.x),dz=Math.abs(a.z-b.z);
    return {
      center:Math.hypot(dx,dz),
      gap:Math.hypot(Math.max(0,dx-(p.w+q.w)/2),Math.max(0,dz-(p.d+q.d)/2))
    };
  }
  function inside(station,item){
    const {w,d}=footprint(item);
    return 2*Math.abs(item.x)+w<=station.width && item.z>=near+d/2 && item.z<=near+station.depth-d/2;
  }
  function vacant(station,type){
    if(!extras.includes(type)||station.items.length>=15)return null;
    for(const angle of [0,90])for(let z=near+station.depth-50;z>near;z-=10){
      for(let x=0;x<=station.width/2;x+=10)for(const sign of [1,-1]){
        const candidate={type,angle,x:x*sign,z};
        if(inside(station,candidate)&&station.items.every(o=>!overlaps(candidate,o)))return candidate;
      }
    }
    return null;
  }
  function locations(station,s){
    const bin=station.items.find(o=>o.type===(s>0?'left':'right'));
    const tray=station.items.find(o=>o.type==='tray');
    const y=(station.height+215)/1000;
    return {home:[s*.307,1.205,.24],bin:[bin.x/1000,y,bin.z/1000],tray:[(tray.x+s*112)/1000,y,tray.z/1000]};
  }
  function radius(station){
    return Math.sqrt(Math.max(0,(station.upper+station.fore)**2-(1398-station.height-110)**2));
  }
  function inspect(station){
    const issues=[],bad=new Set(),targets=[];
    const problem=(message,...items)=>{issues.push(message);items.forEach(p=>bad.add(p))};
    station.items.forEach((p,i)=>{
      const name=types[p.type].name;
      if(!inside(station,p))problem(name+'超出台面',p);
      for(const q of station.items.slice(0,i))if(overlaps(p,q))problem(name+'与'+types[q.type].name+'重叠',p,q);
    });
    for(const s of [1,-1]){
      const pos=locations(station,s),side=s>0?'left':'right';
      for(const key of ['bin','tray']){
        const item=station.items.find(o=>o.type===(key==='tray'?'tray':side));
        const [x,,z]=pos[key];
        const distance=Math.hypot(x*1000-s*243,station.height+110-1398,z*1000);
        const margin=station.upper+station.fore-distance;
        const name=(s>0?'左手':'右手')+(key==='tray'?'放件':'取料');
        targets.push({name,margin,side,x:x*1000,z:z*1000});
        if(margin< -1e-6)problem(name+'超出臂展 '+Math.ceil(-margin)+' mm',item);
      }
    }
    return {issues,bad,targets};
  }
  const api={standard,limits,parse,types,extras,footprint,inside,overlaps,measure,vacant,locations,inspect,near,radius};
  if(typeof module!=='undefined')module.exports=api;else root.Layout=api;
})(globalThis);
