'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),path=require('node:path'),fs=require('node:fs');
const zip=require('./tests/zip-fixture.cjs');
const example=fs.readFileSync('samples/arc-arm.urdf','utf8').trim().replaceAll('\r\n','\n');
const obj='v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n';
const stl='solid arm\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid arm\n';
const robot='<robot name="Atlas test"><link name="base"><visual><geometry><mesh filename="package://arm/meshes/link.obj"/></geometry></visual></link></robot>';
const file=(name,data)=>({name,mimeType:'application/octet-stream',buffer:Buffer.from(data)});
function triangleGLB(extra={}){
  const data=Buffer.from(new Float32Array([0,0,0,1,0,0,0,1,0]).buffer);
  const json=JSON.stringify({asset:{version:'2.0'},scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],buffers:[{byteLength:data.length}],
    bufferViews:[{buffer:0,byteLength:data.length}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}],...extra});
  const chunk=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4));
  const header=Buffer.alloc(20),bin=Buffer.alloc(8);
  header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+data.length+chunk.length,8);
  header.writeUInt32LE(chunk.length,12);header.write('JSON',16);
  bin.writeUInt32LE(data.length);bin.write('BIN',4);
  return Buffer.concat([header,chunk,bin,data]);
}
(async()=>{
  const b=await chromium.launch({channel:'msedge',headless:true});
  try{
    const p=await b.newPage({offline:true,viewport:{width:1280,height:720}}),errors=[];
    p.setDefaultTimeout(18000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
    const click=id=>p.click('#'+id);
    await p.goto(pathToFileURL(path.resolve('index.html')).href);
    assert.equal((await p.textContent('#armExample')).trim(),example);
    const state=()=>p.evaluate(()=>JSON.stringify([center.target,center.actual,stability.points,stability.margin]));
    const before=await state();
    for(const mode of ['xray','split','solid']){
      await p.selectOption('#shellMode',mode);
      assert.equal(await state(),before);
      assert.equal(await p.evaluate(()=>rig.root.visible),mode==='solid');
      assert.equal(await p.evaluate(()=>viewer.pick(scene.clientWidth*.5,scene.clientHeight*.33,scene.clientWidth,scene.clientHeight)),2);
    }
    const rect=await p.locator('#scene').boundingBox(),x=rect.x+rect.width/2,y=rect.y+rect.height*.33;
    await p.mouse.move(x,y);await p.waitForSelector('#partLabel:visible');
    await p.mouse.click(x,y);await p.waitForSelector('#partAdjust:visible');
    await p.locator('#partRange').press('ArrowRight');
    assert.equal(await p.inputValue('#number'),'1');assert.equal(await state(),before);
    await click('importRobot');await p.waitForSelector('#modelJoints input');
    assert.equal(await p.locator('#modelJoints input').count(),4);
    await p.locator('#modelJoints input').last().press('End');
    assert.equal(await p.locator('#modelJoints output').last().textContent(),'95 mm');
    await click('modelReset');assert.equal(await p.locator('#modelJoints output').last().textContent(),'0 mm');
    const test=await p.evaluate(async()=>{
      const m=await RobotModel.load([new File([$('armExample').textContent.trim()],'test.urdf')]);
      m.joints[0].set(90);m.joints[1].set(1000);m.joints[3].set(1000);
      const pose=[m.joints[0].link.quaternion.z,m.joints[1].link.quaternion.y,m.joints[3].link.position.z];
      RobotModel.release(m.root);return pose;
    });
    assert.ok(Math.abs(test[0]-Math.SQRT1_2)<1e-6&&Math.abs(test[1]-Math.sin(.61))<1e-6&&Math.abs(test[2]+.095)<1e-6);
    const upload=async input=>{
      await p.setInputFiles('#modelFile',input);
      await p.waitForFunction(()=>$('modelError').textContent!=='正在读取模型…');
    };
    await upload(file('arm.zip',zip([['pkg/urdf/robot.urdf',robot],['pkg/meshes/link.obj',obj]])));
    assert.equal(await p.textContent('#modelName'),'Atlas test');
    await upload(file('bad.urdf',robot));assert.match(await p.textContent('#modelError'),/网格缺失/);
    assert.equal(await p.textContent('#modelName'),'Atlas test');
    await upload(file('bad.urdf',example.replace('lower="-1.05"','lower="2"')));
    assert.match(await p.textContent('#modelError'),/限位颠倒/);
    await upload(file('bad.urdf',example.replace('link="turret"/>','link="base"/>')));
    assert.match(await p.textContent('#modelError'),/循环/);
    await upload(file('bad.zip',zip([['../robot.urdf',robot]])));assert.match(await p.textContent('#modelError'),/路径/);
    await upload(file('empty.stl',Buffer.alloc(90)));assert.match(await p.textContent('#modelError'),/STL/);
    await upload(file('arm.stl',stl));assert.match(await p.textContent('#modelStats'),/STL · 静态/);
    assert.ok(await p.isHidden('#modelJointBar'));
    await upload(file('demo.glb',triangleGLB()));assert.match(await p.textContent('#modelStats'),/GLB · 静态/);
    await upload(file('loop.glb',triangleGLB({nodes:[{mesh:0,children:[0]}]})));
    assert.match(await p.textContent('#modelError'),/循环/);
    await upload(file('resource.glb',triangleGLB({images:[{uri:'https:\/\/example.invalid/texture'}]})));
    assert.match(await p.textContent('#modelError'),/外部资源/);
    await upload([file('arm.urdf',robot),file('link.obj',obj)]);
    assert.equal(await p.textContent('#modelName'),'Atlas test');
    await upload(file('demo.urdf',example));assert.equal(await p.locator('#modelJoints input').count(),4);
    await click('modelWire');assert.equal(await p.getAttribute('#modelWire','aria-pressed'),'true');
    for(const width of [960,640,390,320]){
      await p.setViewportSize({width,height:640});
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&$('modelBrowser').scrollWidth<=$('modelBrowser').clientWidth));
    }
    await p.keyboard.press('Escape');await p.waitForSelector('#modelBrowser',{state:'hidden'});
    assert.equal(await state(),before);
    await p.setViewportSize({width:1280,height:720});
    await click('partSend');assert.equal(await p.evaluate(()=>center.target[2]),1);
    assert.deepEqual(errors,[]);
    console.log('Robot import, offline model previews, visual layers, controls and limits passed');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
