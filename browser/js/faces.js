/* Revival Studio: knowing faces (face prints for Autopilot)
 * Loaded before the app. Autopilot calls TRMWO_faces() once.
 * A person is taught once from about 10 seconds on a camera, or from a few photos. RS keeps a small face print: 128 numbers that
 * describe the face (from the face tool already in RS, face-api, with two more small model files). The pictures are not kept. While
 * Autopilot watches, one camera is looked at every ~1.5 s: the faces on it are compared with the prints; a face that is close enough
 * (distance under 0.55; different people measured 0.67 and more) is that person. Prints stay on this computer only.
 * Only the people who were taught are ever named; everyone else is just "a face". */
window.TRMWO_faces=function(X){
let fa=null,loading=null,failed="";
async function load(){
  if(fa)return fa;if(loading)return loading;
  loading=(async()=>{
    if(!window.faceapi)await new Promise((res,rej)=>{const s=document.createElement("script");s.src="vendor/faceapi/face-api.js";s.onload=res;s.onerror=()=>rej(new Error("the face tool is missing"));document.head.appendChild(s);});
    const f=window.faceapi;
    if(!f.nets.tinyFaceDetector.isLoaded)await f.nets.tinyFaceDetector.loadFromUri("vendor/faceapi");
    if(!f.nets.faceLandmark68TinyNet.isLoaded)await f.nets.faceLandmark68TinyNet.loadFromUri("vendor/faceapi");
    if(!f.nets.faceRecognitionNet.isLoaded)await f.nets.faceRecognitionNet.loadFromUri("vendor/faceapi");
    fa=f;return f;})();
  try{return await loading;}catch(e){failed=e.message;loading=null;throw e;}
}
const cv=document.createElement("canvas"),cx=cv.getContext("2d",{willReadFrequently:true});
/* the faces in a picture (video, image or canvas): their place (0-1 of the picture) and their print */
async function faces(src){
  const f=await load();const w=src.videoWidth||src.naturalWidth||src.width,h=src.videoHeight||src.naturalHeight||src.height;if(!w||!h)return [];
  const W=Math.min(640,w),H=Math.round(h*W/w);if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}cx.drawImage(src,0,0,W,H);
  const r=await f.detectAllFaces(cv,new f.TinyFaceDetectorOptions({inputSize:416,scoreThreshold:.5})).withFaceLandmarks(true).withFaceDescriptors();
  return r.map(x=>{const b=x.detection.box;return {x:b.x/W,y:b.y/H,w:b.width/W,h:b.height/H,d:Array.from(x.descriptor)};}).sort((a,b)=>b.w*b.h-a.w*a.h);
}
const dist=(a,b)=>{let s=0;for(let i=0;i<128;i++){const t=a[i]-b[i];s+=t*t;}return Math.sqrt(s);};
/* a face print from many looks at the same face: the largest face in each picture, kept up to 12 (spread out), plus their average */
function print(ds){
  if(ds.length<3)throw new Error("Only "+ds.length+" clear look"+(ds.length===1?"":"s")+" at the face. Face the camera in good light, or use more photos.");
  const keep=ds.length<=12?ds:Array.from({length:12},(_,i)=>ds[Math.floor(i*ds.length/12)]);
  const mean=new Array(128).fill(0);for(const d of keep)for(let i=0;i<128;i++)mean[i]+=d[i]/keep.length;
  return {mean:mean.map(v=>+v.toFixed(4)),all:keep.map(d=>d.map(v=>+v.toFixed(4))),n:ds.length,at:Date.now()};
}
/* who a face is: the closest print, if close enough and clearly closer than the next person */
function match(d,people){
  let best=null,bd=9,sd=9;
  for(const p of people){if(!p.face)continue;let m=dist(d,p.face.mean);for(const a of p.face.all||[])m=Math.min(m,dist(d,a));if(m<bd){sd=bd;bd=m;best=p;}else if(m<sd)sd=m;}
  return best&&bd<.55&&sd-bd>=.04?{p:best,dist:bd}:null;
}
/* teaching from a camera: look every 0.5 s for `secs` seconds and keep the largest face each time */
async function fromSource(src,secs,progress){
  const ds=[],end=Date.now()+secs*1000;
  while(Date.now()<end){try{const fs=await faces(src);if(fs[0]&&fs[0].w>.04)ds.push(fs[0].d);}catch(e){throw e;}progress&&progress(ds.length,Math.max(0,(end-Date.now())/1000));await new Promise(r=>setTimeout(r,500));}
  return print(ds);
}
async function fromPhotos(files){
  const ds=[];
  for(const f of files){const url=URL.createObjectURL(f);try{const im=new Image();im.src=url;await im.decode();const fs=await faces(im);if(fs[0])ds.push(fs[0].d);}catch{}finally{URL.revokeObjectURL(url);}}
  return print(ds);
}
return {load,faces,match,fromSource,fromPhotos,failed:()=>failed,ready:()=>!!fa,_dist:dist};
};
