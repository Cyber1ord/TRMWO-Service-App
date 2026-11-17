/* Revival Studio: sharing the work between the processor and the graphics chip
 * Loaded before the app (see index.html). The app calls TRMWO_balance() once and calls tick() every second.
 * 1. Finds which graphics chip draws the pictures: a graphics card, the built-in graphics of the processor, or none (the driver is not used,
 *    so everything falls on the processor).
 * 2. tiny(): the small checks that look at the picture (black or frozen camera, the safety check, face light) shrink it on the graphics chip and
 *    read back only a few hundred pixels, instead of copying the whole 1080p picture to the processor each time.
 * 3. cheapBlur(): blur made by shrinking and stretching, used instead of the full blur filter when there is no graphics chip or the computer is busy.
 * 4. The balancer: watches how long each frame takes. When frames run late it steps the side pictures down (first the thumbnails and the
 *    preview, then Eco mode); when there is room again it steps back up. The program, stream and recording are never slowed.
 * report() says who does what, for "Test this computer" and the System monitor. */
window.TRMWO_balance=function(X){
const B={tier:"unknown",gpu:"",lvl:0,hi:0,lo:0,why:"",since:0,gl:null};
const LV=["Full speed","Light: thumbnails and preview at half rate","Eco: side pictures and meters at a quarter rate"];
/* 1. which chip draws */
function classify(r){r=String(r||"");
  if(/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic|mesa offscreen/i.test(r))return "none";
  if(/nvidia|geforce|rtx|gtx|quadro|tesla|radeon\s*(rx|pro|r9|r7|vii|hd \d{4})|arc\s*a\d|intel.*\barc\b|apple m\d+ (pro|max|ultra)/i.test(r))return "card";
  if(/intel|uhd|iris|hd graphics|radeon(\(tm\))?\s*(\d+m?\s*)?graphics|vega \d+|apple|adreno|mali|powervr/i.test(r))return "built-in";
  return "unknown";}
function nice(r){r=String(r||"");let s=r;const m=/^ANGLE \((.*)\)$/.exec(r);if(m){const parts=m[1].split(/,\s*/);s=parts[1]||parts[0];}
  s=s.replace(/ANGLE Metal Renderer:\s*/i,"").replace(/\s*\(0x[0-9a-f]+\)/ig,"").replace(/\(TM\)|\(R\)/gi,"").replace(/\s+(Direct3D|D3D|OpenGL|Vulkan).*$/i,"").replace(/\s+/g," ").trim();
  if(classify(r)==="none")return "software only ("+(/swiftshader/i.test(r)?"SwiftShader":/basic render/i.test(r)?"Microsoft Basic Render Driver":"no driver")+")";
  return s.slice(0,60)||"unknown";}
function detect(){try{const c=document.createElement("canvas"),gl=c.getContext("webgl2")||c.getContext("webgl");
    if(!gl){B.tier="none";B.gpu="no graphics chip available to the app";return;}
    const e=gl.getExtension("WEBGL_debug_renderer_info"),r=e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
    B.raw=String(r||"");B.tier=classify(B.raw);B.gpu=nice(B.raw);try{gl.getExtension("WEBGL_lose_context")?.loseContext();}catch{}}
  catch{B.tier="unknown";}}
detect();
/* 2. small pictures, shrunk on the graphics chip */
const VS="#version 300 es\nin vec2 p;out vec2 uv;void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
const FS="#version 300 es\nprecision mediump float;in vec2 uv;uniform sampler2D t;out vec4 o;void main(){o=texture(t,uv);}";
function glInit(){if(B.gl!==null)return B.gl;B.gl=false;if(B.tier==="none")return false;
  try{const c=document.createElement("canvas");c.width=64;c.height=36;const gl=c.getContext("webgl2",{antialias:false,depth:false,stencil:false,alpha:true,preserveDrawingBuffer:true,powerPreference:"high-performance"});if(!gl)return false;
    const sh=(k,s)=>{const o=gl.createShader(k);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o;};
    const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))return false;
    gl.useProgram(pr);const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    const loc=gl.getAttribLocation(pr,"p");gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
    const tx=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tx);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    c.addEventListener("webglcontextlost",e=>{e.preventDefault();B.gl=false;B.glLost=(B.glLost||0)+1;setTimeout(()=>{if(B.glLost<4)B.gl=null;},3000);});
    B.gl={c,gl};B.glUse=0;return B.gl;}catch(e){console.warn("balance gl",e);return false;}}
let cpuC=null,cpuX=null;
function cpuTiny(src,w,h){if(!cpuC){cpuC=document.createElement("canvas");cpuX=cpuC.getContext("2d",{willReadFrequently:true});}
  if(cpuC.width!==w||cpuC.height!==h){cpuC.width=w;cpuC.height=h;}cpuX.drawImage(src,0,0,w,h);return cpuX.getImageData(0,0,w,h).data;}
/* tiny(src, w, h): the picture shrunk to w×h, as RGBA bytes, top row first. Every pixel is the average of the area it covers. */
function tiny(src,w,h){const G=glInit();
  if(G){try{const {c,gl}=G;if(c.width!==w||c.height!==h){c.width=w;c.height=h;}gl.viewport(0,0,w,h);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);gl.generateMipmap(gl.TEXTURE_2D);gl.drawArrays(gl.TRIANGLES,0,3);
      const out=new Uint8ClampedArray(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,out);
      // readPixels gives the bottom row first: turn it the right way up
      const row=w*4,tmp=new Uint8ClampedArray(row);for(let y=0;y<h>>1;y++){const a=y*row,b=(h-1-y)*row;tmp.set(out.subarray(a,a+row));out.copyWithin(a,b,b+row);out.set(tmp,b);}
      B.glUse++;return out;}catch(e){if(!B.glErr){B.glErr=1;console.warn("balance tiny",e);}}}
  return cpuTiny(src,w,h);}
/* 3. a cheap blur: shrink, then stretch back with smoothing */
const BL={c:null,x:null};
function cheapBlur(ctx,src,sx,sy,sw,sh,dx,dy,dw,dh,px){const k=Math.max(2,Math.min(24,px*1.6)),w=Math.max(4,Math.round(dw/k)),h=Math.max(4,Math.round(dh/k));
  if(!BL.c){BL.c=document.createElement("canvas");BL.x=BL.c.getContext("2d");}if(BL.c.width!==w||BL.c.height!==h){BL.c.width=w;BL.c.height=h;}
  BL.x.imageSmoothingEnabled=true;BL.x.imageSmoothingQuality="medium";BL.x.drawImage(src,sx,sy,sw,sh,0,0,w,h);
  const q=ctx.imageSmoothingQuality,e=ctx.imageSmoothingEnabled;ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="low";ctx.drawImage(BL.c,0,0,w,h,dx,dy,dw,dh);ctx.imageSmoothingQuality=q;ctx.imageSmoothingEnabled=e;}
/* blur by the full filter, unless there is no graphics chip or the computer is busy */
const cheap=()=>B.tier==="none"||B.lvl>=1;
/* 4. the balancer: called once a second with the frame numbers */
function tick(p){if(document.hidden||B.held)return;const ECO=X.ECO;if(ECO.mode==="off"){if(B.lvl){B.lvl=0;B.why="Eco mode is off";}return;}
  if(ECO.mode==="on"){B.lvl=2;B.why="Eco mode is set to always";return;}
  const budget=1000/Math.max(15,p.target||30),late=p.fps&&p.fps<p.target*.9,heavy=p.avg>budget*.6,hot=p.cpu!=null&&p.cpu>=85;
  const calm=p.fps>=p.target-1&&p.avg<budget*.3&&!(p.cpu!=null&&p.cpu>=60);
  if(late||heavy||hot){B.hi++;B.lo=0;}else if(calm){B.lo++;B.hi=0;}else{B.hi=Math.max(0,B.hi-1);}
  const floor=B.tier==="none"?1:0,up=B.lvl===0?3:8;   // one step up needs 3 slow seconds, Eco needs 8 more
  let to=Math.max(floor,B.lvl);if(B.hi>=up&&to<2){to++;B.hi=0;B.why=late?`frames running late (${p.fps} of ${p.target} a second)`:heavy?`each frame takes ${p.avg.toFixed(1)} ms of ${budget.toFixed(0)}`:"the processor is very busy";}
  else if(B.lo>=20&&to>floor){to--;B.lo=0;B.why="there is room again";}
  if(floor&&B.lvl<floor&&!B.why)B.why="no graphics chip: all drawing is on the processor";
  if(to!==B.lvl){const was=B.lvl;B.lvl=to;B.since=Date.now();try{X.onLevel(to,was,B.why);}catch(e){console.warn("balance",e);}}}
if(B.tier==="none"){B.lvl=1;B.why="no graphics chip: all drawing is on the processor";}
/* side pictures draw 1 in N frames */
const sideN=()=>B.lvl>=2?4:B.lvl>=1?2:1;
/* who does what */
function report(o={}){const g=B.tier==="none"?["processor (the graphics driver is not used)","bad"]:B.tier==="card"?["graphics card: "+B.gpu,"ok"]:B.tier==="built-in"?["built-in graphics: "+B.gpu,"ok"]:["graphics: "+B.gpu,""];
  let fb="";try{fb=window.faceapi&&faceapi.tf&&faceapi.tf.getBackend?faceapi.tf.getBackend():"";}catch{}
  const enc=o.enc||{};
  return [["Drawing the pictures and graphics",g[0],g[1]],
    ["Checks that look at the picture",B.gl&&B.glUse?"graphics (shrunk there, only a few pixels read back)":B.tier==="none"?"processor":"graphics when needed","ok"],
    ["The app's video encoder",enc.browser===true?"graphics chip":enc.browser===false?"processor":"unknown",enc.browser===false?"warn":enc.browser?"ok":""],
    ["The helper's encoder (when it has to re-encode)",enc.hw?"graphics chip ("+String(enc.hw).replace("h264_","").toUpperCase()+")":"processor ("+(enc.sw||"x264")+")",enc.hw?"ok":"warn"],
    ["Face finding (Follow a person)",fb==="webgl"?(B.tier==="none"?"processor (through a slow graphics stand-in)":"graphics"):fb?"processor ("+fb+")":"graphics when available",fb==="webgl"&&B.tier!=="none"?"ok":""],
    ["Listening and the sound mix","processor (in the background, one core)",""],
    ["Previews, thumbnails and meters",LV[B.lvl]+(B.lvl&&B.why?" ("+B.why+")":""),B.lvl>=2?"warn":B.lvl?"":"ok"]];}
/* hold(true) while Test this computer loads the machine on purpose: the balancer must not react to that; hold(false) puts back the level from before */
function hold(on){if(on){if(B.held)return;B.held={lvl:B.lvl,why:B.why};return;}
  const k=B.held;B.held=null;if(!k)return;B.hi=B.lo=0;if(B.lvl!==k.lvl){const was=B.lvl;B.lvl=k.lvl;B.why=k.why;try{X.onLevel(k.lvl,was,"back to how it was before the test");}catch{}}}
const api={B,hold,tiny,cheap,cheapBlur,tick,sideN,report,levels:LV,classify,nice};window.TRMWO_BAL=api;return api;
};
