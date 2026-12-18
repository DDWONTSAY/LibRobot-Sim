/* Local, isolated visual models. Nothing here writes to the humanoid controller. */
window.RobotModel=(()=>{
  'use strict';
  const T=THREE,decoder=new TextDecoder('utf-8',{fatal:true});
  function need(test,message){if(!test)throw Error(message)}
  const ext=name=>name.split('.').pop().toLowerCase();
  const material=color=>new T.MeshStandardMaterial({color,metalness:.25,roughness:.48,side:T.DoubleSide});
  function release(root){
    const resources=new Set();
    root.traverse(o=>{
      if(o.geometry)resources.add(o.geometry);
      for(const m of [].concat(o.material||[]))resources.add(m);
    });
    resources.forEach(r=>r.dispose());
  }
  function checkMesh(root){
    let vertices=0,objects=0;
    root.traverse(o=>{
      if(!o.isMesh)return;
      const pos=o.geometry.attributes.position;
      vertices+=pos?.count||0;
      need(++objects<=4096&&vertices<=3000000,'模型过于复杂，请先简化网格');
      need(pos&&pos.count>=3,'网格缺少顶点');
      o.geometry.computeBoundingBox();
      const b=o.geometry.boundingBox;
      need([...b.min,...b.max].every(Number.isFinite),'网格坐标无效');
    });
    need(vertices>0,'没有可显示的三角网格，请检查 visual 和网格文件');
    const size=new T.Box3().setFromObject(root).getSize(new T.Vector3()).length();
    need(Number.isFinite(size)&&size>0,'模型尺寸无效');
    return objects;
  }
  function checkHierarchy(nodes){
    const parents=new Map();
    for(const [index,node] of nodes.entries()){
      for(const child of node.children||[]){
        need(Number.isInteger(child)&&nodes[child]&&!parents.has(child),'GLB 节点引用无效');
        parents.set(child,index);
      }
    }
    for(let i=0;i<nodes.length;i++){
      let depth=0;
      for(let p=i;parents.has(p);p=parents.get(p))need(++depth<=256,'GLB 层级循环或过深');
    }
  }
  async function meshFile(file){
    const bytes=await file.bytes(),format=ext(file.name);
    const data=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
    const manager=new T.LoadingManager();
    manager.setURLModifier(()=>{throw Error('模型不能读取外部资源')});
    if(format==='glb'){
      const v=new DataView(data);
      need(data.byteLength>=28&&v.getUint32(0,true)===0x46546c67&&v.getUint32(4,true)===2&&
        v.getUint32(8,true)===data.byteLength&&v.getUint32(16,true)===0x4e4f534a,'请选择 GLB 2.0 文件');
      const loader=new RobotLoaders.GLTFLoader(manager);
      // No URL dependencies or texture decoding. Use the material base colours.
      loader.register(parser=>({name:'localGeometry',beforeRoot(){
        const j=parser.json;
        need(j.buffers?.length===1&&!('uri' in j.buffers[0])&&!j.images?.some(i=>'uri' in i),'请将 GLB 的外部资源打包到文件内');
        need(!j.extensionsRequired?.length&&!j.skins?.length,'请选择未压缩、无蒙皮的普通 GLB');
        need(j.nodes?.length<=2048&&j.accessors?.length<=8192&&!j.accessors.some(a=>a.sparse||!Number.isInteger(a.count)||a.count<0||a.count>3000000||a.bufferView==null),'GLB 网格过大或使用了不支持的访问器');
        checkHierarchy(j.nodes);
        j.animations=[];j.textures=[];j.images=[];
        for(const m of j.materials||[]){
          delete m.extensions;delete m.normalTexture;delete m.emissiveTexture;delete m.occlusionTexture;
          if(m.pbrMetallicRoughness){
            delete m.pbrMetallicRoughness.baseColorTexture;
            delete m.pbrMetallicRoughness.metallicRoughnessTexture;
          }
        }
        for(const n of j.nodes)delete n.extensions;
      }}));
      const result=await loader.parseAsync(data,'');
      return result.scene;
    }
    if(format==='obj'){
      const text=decoder.decode(bytes);
      need(text.length<=12000000&&/^f\s/m.test(text),'OBJ 应含有面，且文本不超过 1200 万字符');
      return new RobotLoaders.OBJLoader(manager).parse(text);
    }
    need(format==='stl','仅支持 STL、OBJ 或 GLB 网格');
    need(data.byteLength>=84&&(84+50*new DataView(data).getUint32(80,true)===data.byteLength||
      new TextDecoder().decode(bytes.subarray(0,5))==='solid'),'STL 内容不完整');
    const geometry=new RobotLoaders.STLLoader(manager).parse(data);
    return new T.Mesh(geometry,material(0xc0ccd8));
  }
  function numbers(raw,n,label){
    const values=(raw||'').trim().split(/\s+/);
    need(values.length===n&&values.every(v=>v&&Number.isFinite(+v)&&Math.abs(+v)<1e6),label+' 参数无效');
    return values.map(Number);
  }
  const attr=(e,k)=>e?.getAttribute(k)?.trim();
  const num=(e,k)=>numbers(attr(e,k),1,k)[0];
  const children=(e,tag)=>Array.from(e.children).filter(c=>c.tagName===tag);
  const child=(e,tag)=>children(e,tag)[0];
  const vec=(e,k,fallback='0 0 0')=>numbers(attr(e,k)??fallback,3,k);
  function origin(obj,e){
    const frame=child(e,'origin');
    obj.position.set(...vec(frame,'xyz'));
    obj.rotation.set(...vec(frame,'rpy'),'ZYX');
  }
  function resolve(files,base,name){
    need(name&&!/^(?!package:\/\/)[a-z]+:|^[/\\]/i.test(name),'外部网格须使用相对路径或 package:// 路径');
    const pkg=name.startsWith('package://');
    const parts=pkg?[]:base.split('/').slice(0,-1);
    for(const p of name.replace(/^package:\/\//,'').split('/')){
      if(p==='..'){if(parts.length)parts.pop()}
      else if(p&&p!=='.')parts.push(p);
    }
    const path=parts.join('/');
    const exact=files.find(f=>f.name===path);
    if(exact)return exact;
    const suffix=pkg?parts.slice(1).join('/'):path;
    need(suffix,'网格文件路径缺失');
    const options=files.filter(f=>f.name===suffix||f.name.endsWith('/'+suffix)||f.name===parts.at(-1));
    need(options.length===1,'网格缺失或重名 · '+name+'。请一起选择文件或保留目录打包 ZIP');
    return options[0];
  }
  async function robot(file,files){
    const source=await file.bytes();
    need(source.length<=2097152,'URDF 不能超过 2 MB');
    const text=decoder.decode(source);
    need(!/<!DOCTYPE|<!ENTITY|xacro:|\$\{/.test(text),'请先展开 Xacro，使用无文档类型声明的 URDF');
    const doc=new DOMParser().parseFromString(text,'application/xml'),robot=doc.documentElement;
    need(robot.tagName==='robot'&&!doc.querySelector('parsererror'),'URDF 格式错误，请检查 robot 根元素');
    const links=new Map(),joints=[],names=new Set(),colors=new Map(),cache=new Map();
    const root=new T.Group();
    root.rotation.x=-Math.PI/2;
    const nodes=children(robot,'link');
    need(nodes.length>0&&nodes.length<=256&&robot.querySelectorAll('visual').length<=1024,'需要 1–256 个连杆，最多 1024 个外观');
    for(const link of nodes){
      const name=attr(link,'name');
      need(name&&!links.has(name),'连杆名称为空或重复 · '+(name||''));
      const group=new T.Group();group.name=name;links.set(name,group);
    }
    for(const el of children(robot,'joint')){
      const name=attr(el,'name'),type=attr(el,'type');
      need(name&&!names.has(name),'关节名称为空或重复 · '+(name||''));names.add(name);
      need(['fixed','continuous','prismatic','revolute'].includes(type),'不支持的关节类型 · '+type);
      need(!child(el,'mimic'),'暂不支持 mimic 从动关节 · '+name);
      const parent=links.get(attr(child(el,'parent'),'link')),link=links.get(attr(child(el,'child'),'link'));
      need(parent&&link&&!link.parent,'关节 '+name+' 引用了未知连杆或重复子连杆');
      for(let p=parent;p;p=p.parent)need(p!==link,'连杆存在循环 · '+name);
      const frame=new T.Group();origin(frame,el);parent.add(frame);frame.add(link);
      if(type==='fixed')continue;
      const axis=new T.Vector3(...vec(child(el,'axis'),'xyz','1 0 0'));
      need(axis.length()>1e-9,'关节轴方向无效 · '+name);axis.normalize();
      const linear=type==='prismatic',factor=linear?1000:180/Math.PI;
      const limit=child(el,'limit'),free=type==='continuous';
      need(free||limit,'缺少关节限位 · '+name);
      const min=free?-180:num(limit,'lower')*factor,max=free?180:num(limit,'upper')*factor;
      need(min<=max,'关节限位颠倒 · '+name);
      const joint={name,link,min,max,type,unit:linear?'mm':'°',set(value){
        this.value=T.MathUtils.clamp(value,min,max);
        if(linear)link.position.copy(axis).multiplyScalar(this.value/factor);
        else link.quaternion.setFromAxisAngle(axis,this.value/factor);
      }};
      joint.set(0);joints.push(joint);
    }
    const roots=[...links.values()].filter(o=>!o.parent);
    need(roots.length===1,'机器人需要唯一根连杆，请检查未连接的 link');
    root.add(roots[0]);
    for(const m of children(robot,'material'))colors.set(attr(m,'name'),attr(child(m,'color'),'rgba'));
    for(const link of nodes){
      const parent=links.get(attr(link,'name'));
      for(const visual of children(link,'visual')){
        const shape=child(visual,'geometry')?.firstElementChild;
        need(shape,'缺少外观几何 · '+parent.name);
        const m=child(visual,'material'),rgba=attr(m&&child(m,'color'),'rgba')||colors.get(attr(m,'name'));
        const color=rgba?numbers(rgba,4,'rgba'):[.75,.8,.87,1];
        const mat=material(new T.Color().setRGB(...color.slice(0,3),T.SRGBColorSpace));
        mat.opacity=T.MathUtils.clamp(color[3],0,1);mat.transparent=mat.opacity<1;
        const group=new T.Group();origin(group,visual);parent.add(group);
        if(shape.tagName==='mesh'){
          const part=resolve(files,file.name,attr(shape,'filename'));
          if(!cache.has(part))cache.set(part,await meshFile(part));
          const model=cache.get(part).clone();
          model.scale.multiply(new T.Vector3(...vec(shape,'scale','1 1 1')));
          if(rgba)model.traverse(o=>{if(o.isMesh)o.material=mat});
          group.add(model);
        }else{
          const positive=v=>{need(v>0,'几何尺寸必须为正 · '+parent.name);return v};
          let g;
          if(shape.tagName==='box')g=new T.BoxGeometry(...vec(shape,'size').map(positive));
          else if(shape.tagName==='sphere')g=new T.SphereGeometry(positive(num(shape,'radius')),24,16);
          else if(shape.tagName==='cylinder'){
            const r=positive(num(shape,'radius'));
            g=new T.CylinderGeometry(r,r,positive(num(shape,'length')),40).rotateX(Math.PI/2);
          }else throw Error('不支持的几何类型 · '+shape.tagName);
          group.add(new T.Mesh(g,mat));
        }
      }
    }
    return {root,joints,name:attr(robot,'name')||file.name,links:links.size,format:'URDF'};
  }
  async function load(input){
    const selected=Array.from(input);
    need(selected.length&&selected.length<=512&&selected.every(f=>f.size<=33554432)&&selected.reduce((s,f)=>s+f.size,0)<=67108864,'单文件上限 32 MB，合计 64 MB，最多 512 个文件');
    const files=selected.length===1&&ext(selected[0].name)==='zip'?await CasePack.models(selected[0]):
      selected.map(f=>({name:f.name,bytes:async()=>new Uint8Array(await f.arrayBuffer())}));
    const urdfs=files.filter(f=>ext(f.name)==='urdf');
    need(urdfs.length===1||files.length===1,'请选择一个 URDF 及其网格，或单个外形文件');
    const file=urdfs[0]||files[0];
    const result=urdfs.length?await robot(file,files):
      {root:await meshFile(file),joints:[],name:file.name,format:ext(file.name).toUpperCase()};
    try{result.meshes=checkMesh(result.root)}catch(error){release(result.root);throw error}
    return result;
  }
  return {load,release};
})();
