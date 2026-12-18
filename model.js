/* Logical routing and simplified frontal kinematics, in degrees and drawing units. */
(function (root) {
  const nodes = [];
  function add(name, parent, min, max, home = 0) {
    const id = nodes.length;
    nodes.push({id, code: id ? 'J-' + String(id).padStart(2, '0') : 'CPU', name, parent, min, max, home});
  }
  add('头部中枢', null);
  add('颈部', 0, -40, 40);
  add('胸椎', 1, -25, 25);
  add('腰部', 2, -35, 35);
  add('骨盆', 3, -20, 20);
  for (const side of ['右','左']) {
    const first = nodes.length;
    add(side+'肩', 2, 0, 170, 16);
    add(side+'肘', first, 0, 145, 30);
    add(side+'腕', first+1, -65, 65);
  }
  for (const side of ['右','左']) {
    const first = nodes.length;
    add(side+'髋', 4, -20, 90, 6);
    add(side+'膝', first, 0, 125);
    add(side+'踝', first+1, -35, 45);
  }
  // Primary IDs retain their original meaning. Extra axes share their joint's CPU route.
  const axes=nodes.map(n=>({...n,joint:n.id}));
  for(const [joint,label,min,max] of [
    [1,'转向',-80,80],[1,'俯仰',-35,45],[3,'转向',-60,60],[3,'前屈',-25,65],
    [5,'前举',-40,150],[8,'前举',-40,150],[5,'旋转',-90,90],[8,'旋转',-90,90],
    [11,'外展',-20,45],[14,'外展',-20,45],[7,'旋转',-90,90],[10,'旋转',-90,90],
    [13,'侧倾',-25,25],[16,'侧倾',-25,25]
  ]){
    const id=axes.length;
    axes.push({id,joint,name:nodes[joint].name+label,code:'A-'+id,min,max,home:0});
  }
  const neutral = axes.map(n => n.home);
  function route(id) {
    const result = [];
    for (let i = axes[id].joint; i != null; i = nodes[i].parent) result.unshift(i);
    return result;
  }
  function processTargets(request) {
    const entries = Object.entries(request);
    for (const [key, value] of entries) {
      const joint = axes[key];
      if (!joint || !joint.id || !Number.isFinite(value) || value < joint.min || value > joint.max)
        throw new RangeError('关节编号或目标角度无效');
    }
    return entries.map(([key, value]) => ({id: Number(key), joint:axes[key].joint, value, path: route(Number(key))}));
  }
  const frames = {
    stand: [{}],
    // Outward shoulder rotation places the elbow's flexion plane in front view.
    // Move the forearm through two arcs, with the palm upright and thumb medial.
    wave: [
      {5:67,6:118,7:0,21:16,23:80,27:90},
      {5:62,6:104,7:-4},{5:71,6:130,7:4},
      {5:62,6:104,7:-4},{5:71,6:130,7:4},
      {5:67,6:118,7:0},{}
    ],
    stretch: [{5:90,6:0,8:90,9:0}],
    squat: [{5:14,8:14,11:56,14:56,12:85,15:85,13:-35,16:-35,20:22,21:48,22:48}]
  };
  const speed=id=>[7,10,27,28].includes(id)?190:95;
  class Center {
    constructor() {
      this.actual = [...neutral];
      this.target = [...neutral];
      this.queue = [];
      this.hold = 0;
      this.action = 'stand';
      this.paused = false;
    }
    send(request,coordinate=false,ease=false) {
      const commands = processTargets(request);
      this.rates=null;this.ease=null;
      if(coordinate){
        const duration=Math.max(0,...commands.map(c=>Math.abs(this.actual[c.id]-c.value)/speed(c.id)));
        // Cubic smoothstep peaks at 1.5 times the average angular speed.
        if(duration&&ease)this.ease={start:this.actual.slice(),time:0,duration:1.5*duration};
        else if(duration)this.rates=this.actual.map((v,id)=>request[id]===undefined?0:Math.abs(v-request[id])/duration);
      }
      this.queue = [];
      this.action = '';
      this.hold = 0;
      this.paused = false;
      this.target = [...this.actual];
      for (const cmd of commands) this.target[cmd.id] = cmd.value;
      return commands;
    }
    play(name) {
      if (!Object.hasOwn(frames, name)) throw new Error('未知动作');
      this.rates=null;this.ease=null;
      let pose = neutral.slice();
      this.queue = frames[name].map(frame => {
        if (!Object.keys(frame).length) pose = neutral.slice();
        for (const cmd of processTargets(frame)) pose[cmd.id] = cmd.value;
        return [...pose];
      });
      this.action = name;
      this.paused = false;
      this.hold = 0;
      this.target = this.queue.shift();
    }
    get moving() {
      return !!this.queue.length || this.actual.some((v,i) => v !== this.target[i]);
    }
    step(dt) {
      if (this.paused||!Number.isFinite(dt)||dt<=0) return;
      if(this.ease){
        const motion=this.ease;
        motion.time+=dt;
        const u=Math.min(1,motion.time/motion.duration),f=u*u*(3-2*u);
        for(let i=1;i<axes.length;i++)this.actual[i]=u===1?this.target[i]:motion.start[i]+(this.target[i]-motion.start[i])*f;
        if(u===1)this.ease=null;
        return;
      }
      let reached = true;
      for (let i=1; i<axes.length; i++) {
        const delta = this.target[i]-this.actual[i];
        const limit = dt * (this.rates?.[i]??speed(i));
        if (Math.abs(delta) <= limit) this.actual[i] = this.target[i];
        else { this.actual[i] += limit*Math.sign(delta); reached = false; }
      }
      if (reached && this.queue.length && (this.hold -= dt) <= 0) {
        this.target = this.queue.shift();
        this.hold = 0.12;
      }
    }
  }
  const rad = Math.PI / 180;
  function offset(p, angle, length) {
    return {x:p.x + length*Math.sin(rad*angle), y:p.y + length*Math.cos(rad*angle)};
  }
  // The head is the root of the message tree. The pelvis anchors the drawing.
  function pose(a) {
    const p = [];
    const height = i => 136 * Math.cos(a[i+1]*rad*0.56) * Math.cos(a[i]*rad*0.43);
    // Keep the lower ankle on the floor even during asymmetric knee flexion.
    const tilt = 35*Math.sin(a[4]*rad);
    p[4] = {x:0,y:592 - Math.max(2*height(11)+tilt,2*height(14)-tilt)};
    p[3] = offset(p[4], a[4], -85);
    p[2] = offset(p[3], a[4]+a[3], -103);
    p[1] = offset(p[2], a[4]+a[3]+a[2], -47);
    p[0] = offset(p[1], a[4]+a[3]+a[2]+a[1], -49);
    for (const s of [-1,1]) {
      const i = s<0 ? 5 : 8, k=i+6;
      p[i] = offset(p[2], 90+a[4]+a[3]+a[2], s*58);
      const upper = s*a[i] + a[4]+a[3]+a[2];
      // Project elbow flexion partly into depth at rest.
      const bend = a[i+1]*(0.32 + 0.68*Math.min(1, Math.max(0,(a[i]-16)/55,(a[i+1]-30)/75)));
      const lower = upper+s*bend;
      p[i+1] = offset(p[i],upper,84);
      p[i+2] = offset(p[i+1],lower,91);
      p[i+2].angle = lower + s*(a[i+2]-7);
      p[k] = offset(p[4],90+a[4],s*35);
      const dx = s*136*Math.sin(a[k]*rad*0.43);
      const forward = s*32*Math.sin(a[k+1]*rad*0.65);
      p[k+1] = {x:p[k].x+dx+forward,y:p[k].y+height(k)};
      p[k+2] = {x:p[k].x+dx*2,y:p[k+1].y+height(k)};
      p[k+2].angle = s*(a[k+2]+8);
    }
    return p;
  }
  const api = {nodes, axes, frames, speed, neutral, route, processTargets, Center, pose, offset};
  if (typeof module !== 'undefined') module.exports = api;
  else root.Robot = api;
})(globalThis);
