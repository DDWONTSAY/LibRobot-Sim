/* Editable floor plans. Only validated, immutable snapshots enter the simulator. */
(function(root){
  'use strict';
  const kinds=[
    ['仓储架',-1.93,-2.03,1.74,.68],['工作台',1.7,-1.98,2.08,.78],
    ['周转箱',1,.46,.66,.64],['托盘',-1.81,.84,1.12,.82],['盆栽',-2.58,2.09,.4,.4]
  ];
  const clearance=.43,letters='ABCDEFGH',limit=20;
  function item(kind,slot,x,z){
    const [name,,,w,d]=kinds[kind];
    return {kind,slot,name:name+(slot===1?'':slot),x,z,w,d};
  }
  function initial(){
    return {format:'librobot-scene-1',name:'实训场 01',unit:'m',size:[6,5],clearance,
      obstacles:kinds.map(([,x,z],i)=>item(i,1,x,z)),
      stops:{A:[0,1.5],B:[2.15,1.2],C:[-1.9,-.74]},radii:{A:.32,B:.32,C:.32}};
  }
  const within=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
  const covers=(b,x,z,c)=>Math.abs(b.x-x)<=b.w/2+c&&Math.abs(b.z-z)<=b.d/2+c;
  function validate(data,poses=[]){
    if(!data||data.format!=='librobot-scene-1'||data.unit!=='m'||!Array.isArray(data.size)||
       data.size.length!==2||data.size[0]!==6||data.size[1]!==5||!Array.isArray(data.obstacles)||
       data.obstacles.length>limit||!data.stops||!data.radii)throw Error('请选择 6 × 5 m 的 LibRobot 场景文件，物体最多 20 个');
    const result=initial(),objects=result.obstacles=[];
    for(const entry of data.obstacles){
      const {kind,slot,x,z,w,d}=entry||{};
      if(!Number.isInteger(kind)||!within(kind,0,kinds.length-1)||!Number.isInteger(slot)||!within(slot,1,limit))throw Error('物体类型或编号无效');
      const obj=item(kind,slot,x,z);
      if(objects.some(o=>o.name===obj.name))throw Error(obj.name+' 编号重复');
      if(!within(w,.25,2.5)||!within(d,.25,2))throw Error(obj.name+' 宽应为 0.25–2.5 m，深应为 0.25–2 m');
      if(!within(x,-3+w/2,3-w/2)||!within(z,-2.5+d/2,2.5-d/2))throw Error(obj.name+' 超出场地边界');
      Object.assign(obj,{w,d});
      const overlap=objects.find(o=>Math.abs(x-o.x)<(w+o.w)/2-1e-8&&Math.abs(z-o.z)<(d+o.d)/2-1e-8);
      if(overlap)throw Error(obj.name+' 与'+overlap.name+' 重叠');
      if(covers(obj,0,0,clearance))throw Error(obj.name+' 占用机器人起点');
      if(poses.some(p=>covers(obj,p.x,p.z,clearance)))throw Error(obj.name+' 太靠近机器人当前位置');
      objects.push(Object.freeze(obj));
    }
    const names=Object.keys(data.stops).sort();
    if(!names.slice(0,3).every((id,i)=>id===letters[i])||names.length<3||
       names.some(id=>id.length!==1||!letters.includes(id)))throw Error('目标区应在 A 至 H 之间，须保留 A、B、C 区');
    result.stops={};result.radii={};
    for(const id of names){
      const pair=data.stops[id],r=data.radii[id];
      if(!Array.isArray(pair)||pair.length!==2||!within(r,.2,.65))throw Error(id+' 区半径应为 0.2–0.65 m');
      const [x,z]=pair,c=Math.max(r,clearance);
      if(!within(x,-3+c,3-c)||!within(z,-2.5+c,2.5-c))throw Error(id+' 区太靠近场地边界');
      const near=objects.find(o=>covers(o,x,z,c));
      if(near)throw Error(id+' 区太靠近'+near.name);
      const overlap=Object.keys(result.stops).find(k=>Math.hypot(result.stops[k][0]-x,result.stops[k][1]-z)<r+result.radii[k]-1e-8);
      if(overlap)throw Error(id+' 区与 '+overlap+' 区重叠');
      result.stops[id]=Object.freeze([x,z]);result.radii[id]=r;
    }
    for(const key of ['obstacles','stops','radii','size'])Object.freeze(result[key]);
    return Object.freeze(result);
  }
  const api={initial,validate,item,kinds,letters,clearance,limit};
  if(typeof module==='object')module.exports=api;else root.SceneModel=api;
})(globalThis);
