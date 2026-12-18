// Cross sections sampled from the supplied 330 × 560 frontal silhouette.
// Each row is [distance along segment, half width, optional lateral offset].
function drawFigure(canvas, p, cx, cy, scale, showBody) {
  const dpr = Math.min(2,window.devicePixelRatio);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const ctx = canvas.getContext('2d');
  if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) {
    canvas.width = Math.round(w*dpr); canvas.height = Math.round(h*dpr);
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,w,h);
  ctx.translate(cx,cy);
  ctx.scale(scale,scale);
  const floor = 625;
  ctx.lineWidth = 1/scale;
  for (let i=0;i<4;i++) {
    ctx.beginPath();
    ctx.strokeStyle=['#accce436','#accce421','#accce437','#accce417'][i];
    ctx.setLineDash(i===2?[3,6]:[]);
    ctx.ellipse(0,floor,93+i*32,12+i*5,0,0,2*Math.PI);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const x of [-1,1]) {
    ctx.fillStyle='#03090f99';
    ctx.beginPath();ctx.ellipse(p[x<0?13:16].x,floor,33,5,0,0,Math.PI*2);ctx.fill();
  }
  if (!showBody) return;
  const angle = (a,b)=>Math.atan2(b.x-a.x, b.y-a.y)*180/Math.PI;
  const dist = (a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const local = (origin,dir,fn) => {
    ctx.save();
    ctx.translate(origin.x,origin.y);ctx.rotate(-dir*Math.PI/180);
    fn();
    ctx.restore();
  };
  // Interpolate widths smoothly to keep the surface continuous across rows.
  function smooth(keys,i,t,j) {
    const val = k=>keys[Math.max(0,Math.min(keys.length-1,k))][j]||0;
    const a=val(i), b=val(i+1), c=(b-val(i-1))/2, d=(val(i+2)-a)/2;
    return a+(c+((3*(b-a)-2*c-d)+(2*(a-b)+c+d)*t)*t)*t;
  }
  function part(keys, cols=16, bend=0.13, detail=5) {
    const rows = [];
    const add = (y,r,x) => {
      const row = [];
      for (let i=0;i<=cols;i++) {
        const t = Math.PI*(i/cols-.5);
        row.push([x+r*Math.sin(t), y+r*bend*Math.cos(t)]);
      }
      rows.push(row);
    };
    for(let k=0;k<keys.length-1;k++) {
      const len = keys[k+1][0]-keys[k][0], count=Math.max(1,Math.round(len/detail));
      for (let i=0;i<count;i++) add(keys[k][0]+len*i/count,smooth(keys,k,i/count,1),smooth(keys,k,i/count,2));
    }
    add(...[...keys.at(-1).slice(0,2),keys.at(-1)[2]||0]);
    const colors=['#b1c9da','#607d97','#40546b','#283b50','#2e4459','#48647b','#7891aa','#c2d3df'];
    const palette = [0,.065,.21,.42,.64,.81,.94,1];
    for (let i=0;i<rows.length-1;i++) {
      const a=rows[i], b=rows[i+1], l=a[0], r=a[cols];
      const g=ctx.createLinearGradient(l[0],0,r[0]+.01,0);
      palette.forEach((v,j)=>g.addColorStop(v,colors[j]));
      ctx.fillStyle=g;
      ctx.beginPath();
      for (const pt of a) ctx.lineTo(pt[0],pt[1]-.6);
      for (let j=cols;j>=0;j--) ctx.lineTo(b[j][0],b[j][1]+.6);
      ctx.closePath();ctx.fill();
    }
    function wire(points,color,width) {
      ctx.beginPath();
      for(const pt of points) ctx.lineTo(...pt);
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
    }
    for (let j=0;j<=cols;j++) {
      const rim = j===0||j===cols;
      wire(rows.map(r=>r[j]),rim?'#d9ebf9ad':'#c6dff74d',rim?1:.6);
    }
    for (const row of rows) wire(row,'#c5e0f94d',.58);
    ctx.beginPath();
    for (let i=1;i<rows.length;i++) for (let j=0;j<cols;j++) {
      const k=(i+j)%2;
      ctx.moveTo(...rows[i-1][j+k]);ctx.lineTo(...rows[i][j+1-k]);
    }
    ctx.strokeStyle='#d8edff30';ctx.lineWidth=.42;ctx.stroke();
  }
  for (const s of [-1,1]) {
    const k=s<0?11:14;
    const a=p[k],b=p[k+1],c=p[k+2];
    local(c,c.angle,()=>part([[-12,9],[4,13],[16,16,2*s],[26,19,4*s],[34,17,5*s],[37,5,6*s]],12,.13,4));
    local(b,angle(b,c),()=>{
      const d=dist(b,c)/136;
      part([[-15,15],[0,19],[22*d,21],[47*d,22],[73*d,18],[98*d,14],[121*d,11],[136*d,12],[141*d,8]]);
    });
    local(a,angle(a,b),()=>{
      const d=dist(a,b)/136;
      part([[-27,12],[-10,28],[16*d,31],[43*d,30],[74*d,27],[103*d,22],[126*d,19],[141*d,18],[151*d,8]],18,.17);
    });
  }
  local(p[3],angle(p[3],p[4]),()=>{
    part([[-29,46],[0,50],[35,56],[60,61],[82,63],[97,58],[109,34],[112,2]],26,.17);
  });
  local(p[2],angle(p[2],p[3]),()=>{
    part([[-40,23],[-33,50],[-22,62],[-4,67],[20,61],[51,54],[78,50],[102,50],[112,46]],28,.19);
  });
  local(p[1],angle(p[1],p[2]),()=>{
    part([[-27,17],[-10,19],[0,23],[12,42],[19,53],[27,40],[36,5]],20,.27,4);
  });
  local(p[0],angle(p[0],p[1]),()=>{
    for (const s of [-1,1]) local({x:s*25,y:4},s*-8,()=>part([[-7,1],[-3,4],[7,4],[13,2]],6,.12,3));
    part([[-36,3],[-34,12],[-28,19],[-19,24],[-4,26],[9,25],[22,20],[32,13],[35,4]],18,-.12,4);
  });
  for (const s of [-1,1]) {
    const i=s<0?5:8;
    const a=p[i],b=p[i+1],c=p[i+2];
    local(a,angle(a,b),()=>part([[-25,3],[-21,12],[-12,21],[2,23],[18,22],[40,18],[65,16],[82,14],[92,10],[96,4]],14,.23));
    local(b,angle(b,c),()=>part([[-12,5],[-7,12],[6,16],[24,19],[43,18],[66,14],[87,11],[96,10],[99,3]],14,.17));
    local(c,c.angle,()=>{
      for(let f=0;f<4;f++) local({x:(f-1.5)*7*s,y:30},s*(f-1.5)*9,()=>{
        const len=[29,34,31,23][f];
        part([[-4,2],[2,3.4],[len*.65,3],[len-2,2.5],[len,.5]],6,.2,3);
      });
      local({x:10*s,y:10},s*32,()=>part([[-2,3],[7,5],[23,4],[29,1]],7,.18,4));
      part([[-5,9],[2,11],[13,15],[25,16],[33,14],[37,6]],12,.15,4);
    });
  }
}
