/* Shared metre coordinates for the miniature workshop, map and terminal. */
(function(root){
  'use strict';
  const G=typeof module==='object'?require('./gait'):root.Gait;
  const S=typeof module==='object'?require('./scene-model'):root.SceneModel;
  const home={x:0,z:0,yaw:0},halfX=3,halfZ=2.5;
  function create(data=S.initial(),poses=[],floor=[]){
    const layout=S.validate(data,poses),{stops,radii,obstacles,clearance}=layout;
    const boxes=obstacles.concat(floor).map(({name,x,z,w,d})=>({name,x0:x-w/2-clearance,x1:x+w/2+clearance,z0:z-d/2-clearance,z1:z+d/2+clearance}));
    const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    const wrap=a=>((a%360+540)%360)-180;
    function blocked([x,z]){
      if(!Number.isFinite(x+z)||Math.abs(x)>halfX-clearance+1e-8||Math.abs(z)>halfZ-clearance+1e-8)return '场地边界';
      return boxes.find(b=>x>=b.x0&&x<=b.x1&&z>=b.z0&&z<=b.z1)?.name;
    }
    function hit(a,b){
      return boxes.find(box=>{
        let enter=0,exit=1;
        for(const [i,min,max] of [[0,box.x0,box.x1],[1,box.z0,box.z1]]){
          const v=b[i]-a[i];
          if(Math.abs(v)<1e-10){if(a[i]<min||a[i]>max)return false;continue}
          const p=(min-a[i])/v,q=(max-a[i])/v;
          enter=Math.max(enter,Math.min(p,q));exit=Math.min(exit,Math.max(p,q));
        }
        return enter<=exit;
      })?.name;
    }
    // Shortest visible path through corners outside the padded rectangles.
    function route(start,goal){
      for(const p of [start,goal])if(blocked(p))throw Error('位置太靠近'+blocked(p)+'，请重新选点');
      if(!hit(start,goal))return [start,goal];
      const points=[start,goal];
      for(const b of boxes)for(const x of [b.x0-.001,b.x1+.001])for(const z of [b.z0-.001,b.z1+.001]){
        if(!blocked([x,z]))points.push([x,z]);
      }
      const costs=points.map(()=>Infinity),prev=[],seen=new Set();
      costs[0]=0;
      while(!seen.has(1)){
        let i=-1;
        for(let j=0;j<points.length;j++)if(!seen.has(j)&&costs[j]<(costs[i]??Infinity))i=j;
        if(i<0)throw Error('没有可用通道');
        seen.add(i);
        points.forEach((p,j)=>{
          const next=costs[i]+dist(points[i],p);
          if(next<costs[j]&&!hit(points[i],p)){prev[j]=i;costs[j]=next}
        });
      }
      const path=[];
      for(let i=1;i!==undefined;i=prev[i])path.unshift(points[i]);
      return path;
    }
    function position(origin){
      if(typeof origin==='number')return {...home,z:origin};
      const {x,z,yaw}=origin;
      if(origin.foot==null)return {x,z,yaw};
      const [dx,dz]=G.rotate((origin.foot?1:-1)*.106,0,yaw);
      return {x:x-dx,z:z-dz,yaw};
    }
    function centered(p){return !p.x&&!p.yaw?p.z:p}
    // Distances refer to object footprints. Approach points are candidate standing positions.
    function measure(o,pose){
      const dx=o.x-pose.x,dz=o.z-pose.z;
      const bearing=wrap(Math.atan2(dx,dz)*180/Math.PI-pose.yaw);
      const distance=Math.hypot(Math.max(0,Math.abs(dx)-o.w/2),Math.max(0,Math.abs(dz)-o.d/2));
      return {name:o.name,bearing,distance};
    }
    function approach(o,pose){
      const start=[pose.x,pose.z],gap=clearance+.04,goals=[];
      const clamp=(v,m)=>Math.min(m,Math.max(-m,v));
      for(const sign of [-1,1]){
        const x=o.x+sign*(o.w/2+gap),z=o.z+sign*(o.d/2+gap);
        goals.push([x,o.z+clamp(pose.z-o.z,o.d/2)],[o.x+clamp(pose.x-o.x,o.w/2),z],[x,o.z],[o.x,z]);
      }
      let best=null;
      for(const goal of goals){
        if(blocked(goal)||blocked(start)||best&&dist(start,goal)>=best.length)continue;
        let path;
        try{path=route(start,goal)}catch{continue}
        const length=path.slice(1).reduce((sum,p,i)=>sum+dist(p,path[i]),0);
        if(!best||length<best.length)best={goal,length,detour:path.length>2};
      }
      return best;
    }
    function inspect(pose){
      return obstacles.map(o=>({...measure(o,pose),approach:approach(o,pose)})).sort((a,b)=>a.distance-b.distance);
    }
    function command(text,start,world,station=null){
      const walk=/^(?:([左右])脚先行)?(前进|后退)(\d+)步(?:(?:每步|步长)(\d+)厘米)?$/.exec(text);
      const side=/^向?([左右])(?:侧移|移)(\d+)步(?:(?:每步|步长)(\d+)厘米)?$/.exec(text);
      const spin=/^向?([左右])转(?:身)?(\d+)(?:度|°)$/.exec(text);
      const xy=/^(?:前往|走到|去往)(?:坐标)?\(?X?(-?\d+(?:\.\d+)?)(?:米)?(?:,Z?|Z)(-?\d+(?:\.\d+)?)(?:米)?\)?$/i.exec(text);
      const named=/^(?:前往|走到|去往)([A-H])区$/i.exec(text);
      const near=/^靠近(.+)$/.exec(text);
      if(!walk&&!side&&!spin&&!xy&&!named&&!near&&!station)return null;
      let pose=start;
      const groups=[];
      function append(phases){
        const to=phases.at(-1).to,[dx,dz]=G.rotate(to[0],to[2],pose.yaw);
        const end={x:pose.x+dx,z:pose.z+dz,yaw:wrap(pose.yaw+(to[7]||0))};
        if(world){
          const a=[pose.x,pose.z],b=[end.x,end.z],reason=blocked(a)||blocked(b)||hit(a,b);
          if(reason)throw Error('路线受阻 · '+reason+'，请改用地图选点');
        }
        groups.push({phases,base:pose,end});
        pose=end;
      }
      function turn(angle){
        if(Math.abs(angle)<1e-8)return;
        const n=Math.ceil(Math.abs(angle)/30);
        for(let i=0;i<n;i++)append(G.reposition(0,angle/n));
      }
      if(walk)append(G.plan(+walk[3],walk[4]===undefined?12:+walk[4],walk[1]==='右'?0:1,walk[2]));
      if(spin){
        if(+spin[2]<1||+spin[2]>180)throw Error('转角应为 1 至 180 度');
        turn((spin[1]==='左'?1:-1)*+spin[2]);
      }
      if(side){
        const n=+side[2],cm=side[3]===undefined?8:+side[3];
        if(n<1||n>8||cm<5||cm>10)throw Error('侧移 1 至 8 步，每步 5 至 10 厘米');
        for(let i=0;i<n;i++)append(G.reposition((side[1]==='左'?1:-1)*cm/100,0));
      }
      if(xy||named||near||station){
        if((named||near)&&!world)throw Error('请先打开微型世界');
        const startPoint=[pose.x,pose.z];
        let goal;
        const o=near&&obstacles.find(o=>o.name===near[1]);
        if(station)goal=[station.x,station.z];
        else if(near){
          if(!o)throw Error('场景中没有该物体');
          goal=approach(o,pose)?.goal;
          if(!goal)throw Error(o.name+' 周围没有可达站位');
        }else if(named){
          goal=stops[named[1].toUpperCase()];
          if(!goal)throw Error('场景中没有该目标区');
        }else goal=[+xy[1],+xy[2]];
        if(dist(goal,startPoint)>8)throw Error('单次导航距离上限 8 米');
        const path=world?route(startPoint,goal):[startPoint,goal];
        for(const [x,z] of path.slice(1)){
          const dx=x-pose.x,dz=z-pose.z,meters=Math.hypot(dx,dz);
          if(meters<1e-8)continue;
          turn(wrap(Math.atan2(dx,dz)*180/Math.PI-pose.yaw));
          const n=Math.ceil(meters/.15-1e-9)||1,cm=meters*100/n;
          for(let i=0;i<n;i+=8)append(G.plan(Math.min(n-i,8),cm,1,'导航'));
        }
        if(o)turn(measure(o,pose).bearing);
        if(station)turn(wrap(station.yaw-pose.yaw));
      }
      return {groups,end:pose};
    }
    const navigate=(start,station)=>command('',start,true,station);
    return {layout,create,navigate,home,halfX,halfZ,clearance,stops,radii,obstacles,boxes,blocked,hit,route,position,centered,command,measure,inspect};
  }
  const api=create();
  if(typeof module==='object')module.exports=api;else root.MiniWorld=api;
})(globalThis);
