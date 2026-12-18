// Invoked only by the studio's explicit image picker. The worker-free CPU
// task, its WebAssembly runtime and weights are part of the offline bundle.
import {FaceLandmarker} from './vision.mjs';
import loader from './vision.js.txt';
import binary from './vision.wasm';
import model from './face.task';

let pending=Promise.resolve();
export function examine(inputs){
  // MediaPipe installs a module factory on the page while starting up.
  // Serialize quick retries, including after the previous picker closed.
  const job=pending.then(()=>run(inputs));
  pending=job.catch(()=>{});
  return job;
}
async function run(inputs){
  const url=(data,type)=>URL.createObjectURL(new Blob([data],{type}));
  const wasmLoaderPath=url(loader,'text/javascript'), wasmBinaryPath=url(binary,'application/wasm');
  const previous=self.Module;
  self.Module={printErr(line){
    if(String(line).startsWith('INFO:'))console.info(line);
    else console.error(line);
  }};
  let task;
  try{
    task=await FaceLandmarker.createFromOptions({wasmLoaderPath,wasmBinaryPath},{
      baseOptions:{modelAssetBuffer:model.slice(),delegate:'CPU'},numFaces:2,
      runningMode:'IMAGE',minFaceDetectionConfidence:.46,minFacePresenceConfidence:.52,
    });
    return inputs.map(image=>task.detect(image).faceLandmarks.map(points=>
      points.map(({x,y,z})=>[x*image.width,y*image.height,z*image.width])));
  }finally{
    try{task?.close();}
    finally{self.Module=previous;URL.revokeObjectURL(wasmLoaderPath);URL.revokeObjectURL(wasmBinaryPath);}
  }
}
