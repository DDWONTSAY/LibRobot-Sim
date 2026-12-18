/* Local-only CPU inference. Never return image pixels or facial landmarks. */
'use strict';
self.exports={};
importScripts('vendor/pose/vision.js');
const asset=name=>new URL('vendor/pose/'+name,self.location.href).href;
let tracker;
self.onmessage=async({data})=>{
  const {image,time}=data;
  try{
    if(!image){
      tracker=await self.exports.PoseLandmarker.createFromOptions({
        wasmLoaderPath:asset('vision_wasm_internal.js'),wasmBinaryPath:asset('vision_wasm_internal.wasm')
      },{
        baseOptions:{modelAssetPath:asset('pose.task'),delegate:'CPU'},runningMode:'VIDEO',numPoses:2,
        minPoseDetectionConfidence:.55,minPosePresenceConfidence:.55,minTrackingConfidence:.55
      });
      postMessage({ready:true});return;
    }
    const {landmarks}=tracker.detectForVideo(image,Math.round(time*1000));
    const body=landmarks.length===1?[11,12,13,14,15,16,23,24,25,26,27,28].map(i=>{
      const {x,y,visibility}=landmarks[0][i];
      return visibility>=.55&&x>=0&&x<=1&&y>=0&&y<=1?[x,y]:null;
    }):null;
    postMessage({time,body,count:landmarks.length});
  }catch(err){postMessage({error:String(err.message)})}
  finally{image?.close()}
};
