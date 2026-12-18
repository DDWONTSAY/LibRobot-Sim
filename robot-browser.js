// Separate scene and joint state. Keep a loaded model until this page closes.
(()=>{
  'use strict';
  const T=THREE,dialog=$('modelBrowser'),canvas=$('modelCanvas');
  const world=new T.Scene(),camera=new T.OrthographicCamera(),pivot=new T.Vector3();
  const group=new T.Group();
  world.add(group,new T.HemisphereLight(0xfffdfa,0xc4d0dc,1.95));
  for(const [x,y,z,color,strength] of [[2,5,4,0xfff9f0,2.3],[-4,4,-1,0xc5dbff,2.5],[1,2,-4,0xffb684,1.4]]){
    const light=new T.DirectionalLight(color,strength);
    light.position.set(x,y,z);world.add(light);
  }
  const grid=new T.GridHelper(6,40,0x748698,0x748698);
  grid.material.transparent=true;grid.material.opacity=.055;world.add(grid);
  let renderer,model,request=0,spin=null,yaw,pitch,scale,wire=false;
  function draw(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!dialog.open||!renderer||!model||!w||!h)return;
    const aspect=w/h,size=1.12/Math.min(1,aspect)/scale;
    camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(6);
    camera.left=-size*aspect/2;camera.right=-camera.left;camera.top=size/2;camera.bottom=-size/2;
    camera.near=.01;camera.far=20;camera.lookAt(0,0,0);camera.updateProjectionMatrix();
    renderer.setSize(w,h,false);renderer.render(world,camera);
  }
  function fit(){
    if(!model)return;
    group.scale.setScalar(1);group.position.setScalar(0);
    const bounds=new T.Box3().setFromObject(group,true);
    const size=bounds.getSize(new T.Vector3()).length();
    bounds.getCenter(pivot);
    const ratio=1/size;
    group.scale.setScalar(ratio);group.position.copy(pivot).multiplyScalar(-ratio);
    grid.position.y=(bounds.min.y-pivot.y)*ratio-.003;
    yaw=.46;pitch=.28;scale=1;draw();
  }
  function wireframe(){
    model?.root.traverse(o=>{
      if(o.isMesh)for(const m of [].concat(o.material))m.wireframe=wire;
    });
    $('modelWire').setAttribute('aria-pressed',wire);draw();
  }
  function controls(){
    $('modelName').textContent=model.name;
    $('modelStats').textContent=model.format+' · '+(model.links?model.links+' 个连杆 · '+model.joints.length+' 个可调关节':'静态外形 · '+model.meshes+' 个网格');
    $('modelJointBar').hidden=!model.joints.length;
    $('modelJoints').replaceChildren();
    for(const j of model.joints){
      const row=document.createElement('label'),title=document.createElement('span'),value=document.createElement('output'),range=document.createElement('input');
      title.textContent=j.name;title.title=j.name;range.type='range';
      range.setAttribute('aria-label',j.name);range.min=j.min;range.max=j.max;range.step='any';
      range.title=[+j.min.toFixed(2),+j.max.toFixed(2)].join(' ~ ')+j.unit;
      range.disabled=j.min===j.max;
      function update(v){
        j.set(v);range.value=j.value;
        range.style.setProperty('--val',(j.max===j.min?0:(j.value-j.min)*100/(j.max-j.min))+'%');
        value.textContent=+j.value.toFixed(2)+' '+j.unit;
        range.setAttribute('aria-valuetext',value.textContent);
      }
      update(j.value);range.oninput=()=>{update(range.valueAsNumber);draw()};
      row.append(title,value,range);$('modelJoints').append(row);
    }
  }
  async function openFiles(files){
    const token=++request;
    $('modelError').textContent='正在读取模型…';
    try{
      const next=await RobotModel.load(files);
      if(token!==request||!dialog.open){RobotModel.release(next.root);return}
      if(model){group.remove(model.root);RobotModel.release(model.root)}
      model=next;group.add(model.root);
      $('modelError').textContent='';
      $('modelHint').textContent='拖动旋转 · 滚轮缩放';
      controls();fit();wireframe();
      dialog.querySelector('.modelSide').scrollTop=0;
    }catch(error){
      if(token!==request)return;
      $('modelError').textContent='导入失败 · '+error.message+(model?'。保留当前预览。':'');
    }
  }
  function demo(){
    const file=new File([$('armExample').textContent.trim()],'arc-arm.urdf');
    return openFiles([file]);
  }
  $('importRobot').onclick=()=>{
    dialog.showModal();
    if(!renderer){
      try{
        renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
        renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
      }catch{
        $('modelHint').textContent='WebGL 不可用，无法显示三维模型';
        $('modelChoose').disabled=$('modelDemo').disabled=true;
        return;
      }
    }
    if(!model)demo();else draw();
  };
  $('modelChoose').onclick=()=>$('modelFile').click();
  $('modelFile').onchange=e=>{
    const files=Array.from(e.target.files);e.target.value='';
    if(files.length)openFiles(files);
  };
  $('modelDemo').onclick=demo;
  $('modelClose').onclick=()=>dialog.close();
  dialog.onclose=()=>{request++;spin=null;$('modelError').textContent=''};
  $('modelFit').onclick=fit;
  $('modelWire').onclick=()=>{wire=!wire;wireframe()};
  $('modelReset').onclick=()=>{
    if(!model)return;
    model.joints.forEach(j=>j.set(0));controls();fit();
  };
  canvas.onpointerdown=e=>{
    if(!model||!e.isPrimary)return;
    canvas.setPointerCapture(e.pointerId);spin={x:e.clientX,y:e.clientY,yaw,pitch};
  };
  canvas.onpointermove=e=>{
    if(!spin||!e.isPrimary)return;
    yaw=spin.yaw+(spin.x-e.clientX)*.009;
    pitch=T.MathUtils.clamp(spin.pitch+(e.clientY-spin.y)*.009,-1.54,1.54);draw();
  };
  canvas.onlostpointercapture=()=>spin=null;
  canvas.onwheel=e=>{e.preventDefault();scale=T.MathUtils.clamp(scale*Math.exp(-e.deltaY*.001),.35,6);draw()};
  new ResizeObserver(draw).observe(canvas);
})();
