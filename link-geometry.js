/* Shared millimetre primitives. Batch each rigid link into one mesh. */
(function(root){
  'use strict';
  const T=typeof module==='object'?require('./vendor/three.min'):root.THREE;
  const palette={shell:0xe1e9f4,steel:0x8596ab,joint:0x243042,pad:0x101a28,trim:0xff702c,light:0x64edff};
  const finish=new T.MeshStandardMaterial({vertexColors:true,metalness:.34,roughness:.36});
  // Vary finish per vertex without splitting each link into many draw calls.
  const surfaces={steel:[.78,.26],shell:[.16,.34],pad:[.02,.82],joint:[.42,.47],trim:[.24,.3],light:[.04,.2]};
  finish.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec2 surface; varying vec2 vSurface;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvSurface=surface;');
    shader.fragmentShader='varying vec2 vSurface;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=vSurface.y;')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=vSurface.x;');
  };
  // Keep flat faces between the radiused edges of each panel.
  function panel([x,y,z],r){
    const half=new T.Vector3(x/2-r,y/2-r,z/2-r);
    const g=new T.BoxGeometry(x,y,z,5,5,5);
    const {position,normal}=g.attributes;
    const p=new T.Vector3(),c=new T.Vector3(),n=new T.Vector3(),lo=half.clone().negate();
    const edge=(v,h)=>{
      const band=Math.round(Math.abs(v)/(h+r)*5);
      return Math.sign(v)*(h+(band-1)*r/4);
    };
    for(let i=0;i<position.count;i++){
      p.fromBufferAttribute(position,i);
      p.set(edge(p.x,half.x),edge(p.y,half.y),edge(p.z,half.z));
      c.copy(p).clamp(lo,half);
      n.subVectors(p,c).normalize();
      p.copy(c).addScaledVector(n,r);
      position.setXYZ(i,p.x,p.y,p.z);
      normal.setXYZ(i,n.x,n.y,n.z);
    }
    return g;
  }
  const cache=new Map();
  function shape(parts){
    const key=JSON.stringify(parts);
    if(cache.has(key))return cache.get(key);
    const vertices=[],normals=[],colors=[],indices=[],surface=[];
    for(const {size,r,axis,at,paint,endRadius,depth} of parts){
      const g=axis==='ball'?new T.SphereGeometry(r,24,16):
        axis?new T.CylinderGeometry(r,endRadius??r,size,32):r?panel(size,r):new T.BoxGeometry(...size);
      if(depth)g.scale(1,1,depth);
      if(axis==='x')g.rotateZ(Math.PI/2);
      if(axis==='z')g.rotateX(Math.PI/2);
      g.translate(...at);
      const color=new T.Color(palette[paint]),offset=vertices.length/3;
      vertices.push(...g.attributes.position.array);
      normals.push(...g.attributes.normal.array);
      for(let i=0;i<g.attributes.position.count;i++){
        colors.push(color.r,color.g,color.b);
        surface.push(...(surfaces[paint]||surfaces.shell));
      }
      for(const i of g.index.array)indices.push(offset+i);
      g.dispose();
    }
    const g=new T.BufferGeometry();
    for(const [name,values] of [['position',vertices],['normal',normals],['color',colors]])
      g.setAttribute(name,new T.Float32BufferAttribute(values,3));
    g.setIndex(indices);
    g.setAttribute('surface',new T.Float32BufferAttribute(surface,2));
    cache.set(key,g);
    return g;
  }
  const box=(paint,at,size,r)=>({paint,at,size,r});
  const pin=(paint,at,r,size,axis='x')=>({paint,at,r,size,axis});
  const taper=(paint,start,end,r,endRadius,z=0)=>({
    ...pin(paint,[0,-(start+end)/2,z],r,end-start,'y'),endRadius
  });
  function link(parent,name,at,parts){
    const obj=new T.Mesh(shape(parts),finish);
    obj.name=name;obj.position.set(...at);
    obj.userData.parts=parts;
    parent.add(obj);
    return obj;
  }
  const api={box,pin,taper,link,palette};
  if(typeof module==='object')module.exports=api;
  else root.LinkGeometry=api;
})(globalThis);
