/* Revival Studio: the WebGL picture engine (switch: System monitor → Picture engine)
 * Loaded before the app (see index.html). The app calls TRMWO_glengine() once; drawProgramBase() asks draw(t) first and uses the standard
 * engine when it returns false.
 * The program picture (before overlays) is put together on the graphics chip in one pass: each camera or video becomes a texture and is
 * drawn as one square with its crop, zoom, move, rotation, flip and Follow-a-person framing, and graded pictures come straight from the
 * grading step. Transitions draw both pictures in the same pass, with no full-screen in-between pictures (the standard engine draws each
 * side into its own 1080p picture first). What this engine does not do itself (multiview, slides, titles, scripture input, blur, vignette and
 * light effects on a picture) is drawn by the standard code into a picture of its own and used as a texture, so everything still shows.
 * Transitions it does not do (stinger, move, light leak, glass, puzzle, thunder) are left to the standard engine for those frames.
 * If WebGL is missing or lost, everything goes back to the standard engine on its own. */
window.TRMWO_glengine=function(X){
const E={mode:X.store.get("glEngine","auto"),gl:null,c:null,P:null,dead:false,frames:0,fb:0,lost:0,why:""};
const NOT=new Set(["stinger","move","lightleak","glass","puzzle","thunder"]);   // transitions left to the standard engine (any other name is drawn here; unknown ones as a fade, like the standard engine)
const VS=`#version 300 es
in vec2 p;uniform mat3 uM;uniform vec2 uR;uniform vec4 uS;out vec2 uv;
void main(){vec3 q=uM*vec3(p,1.);gl_Position=vec4(q.x/uR.x*2.-1.,1.-q.y/uR.y*2.,0.,1.);uv=mix(uS.xy,uS.zw,p);}`;
const FS=`#version 300 es
precision mediump float;in vec2 uv;uniform sampler2D t;uniform float uA;uniform vec4 uC;uniform int uSolid;out vec4 o;
void main(){if(uSolid==1){o=vec4(uC.rgb*uC.a*uA,uC.a*uA);return;}vec4 c=texture(t,uv);o=vec4(c.rgb*c.a*uA,c.a*uA);}`;
function init(){if(E.gl)return E.gl;if(E.dead)return null;
  try{const c=document.createElement("canvas");c.width=X.pgm.width;c.height=X.pgm.height;
    const gl=c.getContext("webgl2",{alpha:false,antialias:false,depth:false,stencil:false,premultipliedAlpha:true,preserveDrawingBuffer:false,powerPreference:"high-performance"});
    if(!gl){E.dead=true;E.why="WebGL 2 is not available";return null;}
    const sh=(k,s)=>{const o=gl.createShader(k);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o;};
    const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(pr);
    if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(pr));gl.useProgram(pr);
    const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW);
    const loc=gl.getAttribLocation(pr,"p");gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
    E.P={M:gl.getUniformLocation(pr,"uM"),R:gl.getUniformLocation(pr,"uR"),S:gl.getUniformLocation(pr,"uS"),A:gl.getUniformLocation(pr,"uA"),C:gl.getUniformLocation(pr,"uC"),solid:gl.getUniformLocation(pr,"uSolid")};
    gl.uniform1i(gl.getUniformLocation(pr,"t"),0);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    c.addEventListener("webglcontextlost",e=>{e.preventDefault();E.gl=null;E.lost++;E.tex=new Map();E.fbo=null;E.why="the graphics chip reset the picture engine";if(E.lost>=3)E.dead=true;});
    c.addEventListener("webglcontextrestored",()=>{E.gl=null;});
    E.c=c;E.gl=gl;E.tex=new Map();return gl;}
  catch(e){console.warn("glengine",e);E.dead=true;E.why="WebGL failed to start: "+(e&&e.message||e);return null;}}
/* textures: one per picture source, reused; ones not used for a while are let go */
function tex(src,still){const gl=E.gl;let t=E.tex.get(src);
  if(!t){t={t:gl.createTexture(),key:""};gl.bindTexture(gl.TEXTURE_2D,t.t);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);E.tex.set(src,t);}
  else gl.bindTexture(gl.TEXTURE_2D,t.t);
  t.used=E.frames;
  const key=still?(src.currentSrc||src.src||"")+":"+src.naturalWidth+":"+src.complete:"";
  if(!still||key!==t.key){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);t.key=key;}
  return t.t;}
function sweep(){if(E.frames%300)return;const gl=E.gl;for(const [k,t] of E.tex)if(E.frames-t.used>300){gl.deleteTexture(t.t);E.tex.delete(k);}}
/* 2-D matrices as the canvas uses them: [a,b,c,d,e,f] */
const mul=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
const T=(x,y)=>[1,0,0,1,x,y],Sc=(x,y)=>[x,0,0,y,0,0],Ro=a=>{const c=Math.cos(a),s=Math.sin(a);return [c,s,-s,c,0,0];};
const orientM=o=>o==="rot90"?Ro(Math.PI/2):o==="rot270"?Ro(-Math.PI/2):(o&&o!=="normal")?Sc(o==="flip"?1:-1,o==="mirror"?1:-1):[1,0,0,1,0,0];
function quad(m,s,a){const gl=E.gl,P=E.P;gl.uniformMatrix3fv(P.M,false,[m[0],m[1],0,m[2],m[3],0,m[4],m[5],1]);gl.uniform4f(P.S,s[0],s[1],s[2],s[3]);gl.uniform1f(P.A,a);gl.uniform1i(P.solid,0);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);}
function solid(x,y,w,h,col,a){const gl=E.gl,P=E.P;gl.uniformMatrix3fv(P.M,false,[w,0,0,0,h,0,x,y,1]);gl.uniform4f(P.C,col[0],col[1],col[2],col[3]);gl.uniform1f(P.A,a);gl.uniform1i(P.solid,1);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);}
function hexRgb(h){const m=/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(h||"").trim());if(!m)return [0,0,0,1];let s=m[1];if(s.length===3)s=s.replace(/./g,"$&$&");const n=parseInt(s,16);return [(n>>16&255)/255,(n>>8&255)/255,(n&255)/255,1];}
/* clip to a rectangle (top-left pixels) */
let clipR=null;
function clip(r){const gl=E.gl,H=E.c.height;if(!r){gl.disable(gl.SCISSOR_TEST);clipR=null;return;}
  const x0=Math.max(0,Math.floor(r[0])),y0=Math.max(0,Math.floor(r[1])),x1=Math.min(E.c.width,Math.ceil(r[0]+r[2])),y1=Math.min(H,Math.ceil(r[1]+r[3]));
  gl.enable(gl.SCISSOR_TEST);gl.scissor(x0,H-y1,Math.max(0,x1-x0),Math.max(0,y1-y0));clipR=r;}
const inter=(a,b)=>{if(!a)return b;if(!b)return a;const x=Math.max(a[0],b[0]),y=Math.max(a[1],b[1]),r=Math.min(a[0]+a[2],b[0]+b[2]),bt=Math.min(a[1]+a[3],b[1]+b[3]);return [x,y,Math.max(0,r-x),Math.max(0,bt-y)];};
/* where and how one input's picture goes inside a w×h frame: the same sums as drawMedia / drawFramed in index.html.
   Returns null (no picture yet: only black), "fb" (let the standard code draw it), or {m, s, a, cover} */
function geom(inp,src,w,h,fit){
  if(inp._frame===undefined)inp._frame=X.frameOf(inp);let F=inp._frame;
  const TK=inp._trk&&inp._trk.on&&window.TRMWO_TRK&&(inp.orient==="normal"||inp.orient==="mirror"||!inp.orient)?window.TRMWO_TRK.live(inp):null;
  const iw=src.videoWidth||src.naturalWidth||(src.tagName==="CANVAS"?src.width:0),ih=src.videoHeight||src.naturalHeight||(src.tagName==="CANVAS"?src.height:0);
  if(!iw||!ih)return null;if(src.tagName==="VIDEO"&&src.readyState<2)return null;
  const o=inp.orient||"normal",keyed=!!(inp._grade&&inp._grade.key);
  /* fixed zoom (js/fixedzoom.js): the same amount drawFramed() uses, so the program shows what the Preview shows */
  const FZ=!TK&&window.TRMWO_FZ&&(o==="normal"||o==="mirror")&&window.TRMWO_FZ.active(inp)?window.TRMWO_FZ.z(inp):1;
  if(!X.frameActive(F)&&!TK&&FZ===1){const rq=o==="rot90"||o==="rot270",ew=rq?ih:iw,eh=rq?iw:ih,s=fit==="cover"?Math.max(w/ew,h/eh):Math.min(w/ew,h/eh),dw=iw*s,dh=ih*s;
    const m=mul(mul(T(w/2,h/2),orientM(o)),[dw,0,0,dh,-dw/2,-dh/2]),bw=rq?dh:dw,bh=rq?dw:dh;
    return {m,s:[0,0,1,1],a:1,cover:!keyed&&bw>=w-.5&&bh>=h-.5};}
  if(F.blur||F.vig||(F.fx&&F.fx!=="none"))return "fb";
  if(inp._mt0==null)inp._mt0=X.now();if(F.mo&&F.mo!=="none")F=X.motionFrame(F,inp);
  const sx=iw*F.cl/100,sy=ih*F.ct/100,sw=Math.max(8,iw*(1-(F.cl+F.cr)/100)),sh=Math.max(8,ih*(1-(F.ct+F.cb)/100));
  const rq=o==="rot90"||o==="rot270",qw=rq?sh:sw,qh=rq?sw:sh,z=F.zoom/100*(TK?TK.z:1)*FZ,sc=(fit==="cover"?Math.max(w/qw,h/qh):Math.min(w/qw,h/qh))*z,dw=sw*sc*(F.zx??1),dh=sh*sc*(F.zy??1);
  let m;
  if(TK){const u=o==="mirror"?1-TK.u:TK.u;let tx=w/2-(u-.5)*dw+F.px/100*w,ty=h*TK.ty-(TK.v-.5)*dh+F.py/100*h;
    const mx=Math.max(0,(dw-w)/2),my=Math.max(0,(dh-h)/2);tx=Math.max(w/2-mx,Math.min(w/2+mx,tx));ty=Math.max(h/2-my,Math.min(h/2+my,ty));m=T(tx,ty);}
  else m=T(w/2+F.px/100*w,h/2+F.py/100*h);
  if(F.rot)m=mul(m,Ro(F.rot*Math.PI/180));
  m=mul(m,orientM(o));m=mul(m,[dw,0,0,dh,-dw/2,-dh/2]);
  // covers the whole frame? (only checked when the picture is not turned at an angle)
  let cover=false;if(!F.rot&&!keyed&&(F.alpha==null||F.alpha>=1)){const xs=[m[4],m[0]+m[4],m[2]+m[4],m[0]+m[2]+m[4]],ys=[m[5],m[1]+m[5],m[3]+m[5],m[1]+m[3]+m[5]];
    cover=Math.min(...xs)<=.5&&Math.max(...xs)>=w-.5&&Math.min(...ys)<=.5&&Math.max(...ys)>=h-.5;}
  return {m,s:[sx/iw,sy/ih,(sx+sw)/iw,(sy+sh)/ih],a:F.alpha!=null?F.alpha:1,cover};}
const DRAWN=new Set(["multi","photos","title","audio","audioin","pattern","status","loop","scripture","slide","frame"]);   // inputs the standard code draws (they become one texture)
/* one input as a layer: L = {sx,sy,ox,oy} (layer frame on the program), a = layer opacity, cl = an extra clip (wipes), slot = which spare picture to use */
function layer(inp,L,a,cl,slot,t){const W=E.c.width,H=E.c.height,R=[L.ox,L.oy,W*L.sx,H*L.sy],C=inter(R,cl);if(C[2]<=0||C[3]<=0||a<=0)return;
  clip(C);const Lm=[L.sx,0,0,L.sy,L.ox,L.oy];
  if(!inp||inp.type==="black"){solid(R[0],R[1],R[2],R[3],[0,0,0,1],a);return;}
  if(inp.type==="color"){solid(R[0],R[1],R[2],R[3],hexRgb(inp.color),a);return;}
  let g=null,src=null;
  if(inp.el&&!DRAWN.has(inp.type)){
    if(inp._grade===undefined)inp._grade=X.gradeOf(inp);src=X.gradeSrc(inp);g=geom(inp,src,W,H);}
  else g="fb";
  if(g==="fb"){   // drawn by the standard code into its spare picture, then used as one texture
    const cv=slot?X.layB:X.layA,cx=slot?X.lbx:X.lax;X.drawInput(cx,inp,W,H,t);E.fb++;
    tex(cv,false);quad(mul(Lm,[W,0,0,H,0,0]),[0,0,1,1],a);return;}
  if(!g){solid(R[0],R[1],R[2],R[3],[0,0,0,1],a);return;}
  const still=src.tagName==="IMG";
  if(g.cover||a>=1){if(!g.cover)solid(R[0],R[1],R[2],R[3],[0,0,0,1],a);tex(src,still);quad(mul(Lm,g.m),g.s,a*g.a);return;}
  // see-through layer with black around the picture: put the layer together at full strength first, then lay it down see-through
  const f=fbo(slot);const gl=E.gl;gl.bindFramebuffer(gl.FRAMEBUFFER,f.fb);clip(null);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT);
  tex(src,still);quad(g.m,g.s,g.a);gl.bindFramebuffer(gl.FRAMEBUFFER,null);clip(C);
  gl.bindTexture(gl.TEXTURE_2D,f.t);quad(mul(Lm,[W,0,0,H,0,0]),[0,1,1,0],a);}
function fbo(slot){const gl=E.gl,W=E.c.width,H=E.c.height;E.fbo=E.fbo||[];let f=E.fbo[slot];
  if(!f||f.w!==W||f.h!==H){if(f){gl.deleteTexture(f.t);gl.deleteFramebuffer(f.fb);}
    const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,W,H,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    f=E.fbo[slot]={t,fb,w:W,h:H};}
  return f;}
const FULL={sx:1,sy:1,ox:0,oy:0};
const Zm=(s,W,H,dx=0)=>({sx:s,sy:s,ox:dx+W/2*(1-s),oy:H/2*(1-s)});
/* the program picture (before overlays). true = drawn here; false = use the standard engine */
const noGpu=()=>!!(window.TRMWO_BAL&&window.TRMWO_BAL.B.tier==="none");   // WebGL would be imitated in software: many times slower, never used
/* Automatic (the default): the first time a camera is on the program while off air, both engines are timed for about two seconds and the
   faster one is kept for this computer's graphics chip. Measured again only when the graphics chip or its driver changes (or by Test this
   computer). Never measured or changed while live or recording. */
const gpuKey=()=>(window.TRMWO_BAL&&window.TRMWO_BAL.B.raw)||"unknown";
function auto(){const A=X.store.get("glAuto",null);return A&&A.gpu===gpuKey()?A:null;}
function want(){if(noGpu())return false;if(E.mode==="on")return true;if(E.mode==="auto"){const a=auto();return !!(a&&a.pick==="on");}return false;}
function draw(t){if(!want()){if(noGpu())E.why="no graphics chip: WebGL would be imitated in software, so the Standard engine draws";return false;}E.why="";return drawGL(t);}
/* both engines timed on what is on the program now; each picture is finished and waited for, so the graphics chip's work counts too */
function measure(){const x=X.pgx,flush=()=>x.getImageData(0,0,1,1);
  const time=fn=>{for(let i=0;i<5;i++){fn();flush();}const t0=performance.now();for(let i=0;i<30;i++){fn();flush();}return (performance.now()-t0)/30;};
  const std=time(()=>X.drawStd(X.now()));let ok=true;const gl=time(()=>{if(!drawGL(X.now()))ok=false;});
  X.drawStd(X.now());return {std,gl:ok&&!E.dead?gl:Infinity};}
function learn(std,gl,src){const pick=isFinite(gl)&&gl<std*.9?"on":"off";   // WebGL only when clearly faster (10%)
  X.store.set("glAuto",{gpu:gpuKey(),pick,std:+std.toFixed(2),gl:isFinite(gl)?+gl.toFixed(2):null,at:Date.now(),src});
  const msg=`Picture engine (Automatic): ${pick==="on"?"WebGL":"Standard"} is faster on this computer (Standard ${std.toFixed(1)} ms, WebGL ${isFinite(gl)?gl.toFixed(1)+" ms":"could not start"}), so it is used.`;
  try{X.logEv(msg,"info");}catch{}if(src==="auto"&&E.mode==="auto")try{X.toast(msg,6000);}catch{}return pick;}
function autoTry(){try{autoTry0();}catch(e){}}
function autoTry0(){if(E.mode!=="auto"||E.measuring||noGpu()||document.hidden||auto())return;
  if(X.busy()||X.tx.active||(window.TRMWO_BAL&&window.TRMWO_BAL.B.held))return;
  const p=X.byId(X.programId());if(!p||!p.el||p.el.tagName!=="VIDEO"||p.el.readyState<2||!p.el.videoWidth)return;   // a moving camera picture gives the true answer
  E.measuring=true;try{const r=measure();learn(r.std,r.gl,"auto");}catch(e){console.warn("glengine auto",e);}finally{E.measuring=false;}}
setInterval(autoTry,3000);
function drawGL(t){const tx=X.tx;
  if(tx.active&&NOT.has(tx.type))return false;
  const pgm=X.pgm;if(!init())return false;const gl=E.gl,W=pgm.width,H=pgm.height;
  if(E.c.width!==W||E.c.height!==H){E.c.width=W;E.c.height=H;}
  gl.viewport(0,0,W,H);gl.uniform2f(E.P.R,W,H);clip(null);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT);E.frames++;
  try{
    if(!tx.active)layer(X.byId(X.programId()),FULL,1,null,0,t);
    else{if(!tx.manual)tx.p=Math.min(1,(X.now()-tx.start)/tx.dur);
      const p=X.ease(tx.p),A=X.byId(tx.from),B=X.byId(tx.to);
      switch(tx.type){
        case "dip":if(p<.5)layer(A,FULL,1-p*2,null,0,t);else layer(B,FULL,(p-.5)*2,null,1,t);break;
        case "wipe":layer(A,FULL,1,null,0,t);layer(B,FULL,1,[0,0,W*p,H],1,t);break;
        case "wiperev":layer(A,FULL,1,null,0,t);layer(B,FULL,1,[W*(1-p),0,W*p,H],1,t);break;
        case "vwipe":layer(A,FULL,1,null,0,t);layer(B,FULL,1,[0,0,W,H*p],1,t);break;
        case "barndoor":layer(A,FULL,1,null,0,t);layer(B,FULL,1,[W/2*(1-p),0,W*p,H],1,t);break;
        case "slide":layer(A,{sx:1,sy:1,ox:-W*p,oy:0},1,null,0,t);layer(B,{sx:1,sy:1,ox:W-W*p,oy:0},1,null,1,t);break;
        case "sliderev":layer(A,{sx:1,sy:1,ox:W*p,oy:0},1,null,0,t);layer(B,{sx:1,sy:1,ox:-W+W*p,oy:0},1,null,1,t);break;
        case "vslide":layer(A,{sx:1,sy:1,ox:0,oy:-H*p},1,null,0,t);layer(B,{sx:1,sy:1,ox:0,oy:H-H*p},1,null,1,t);break;
        case "zoom":layer(A,FULL,1,null,0,t);layer(B,Zm(Math.max(.001,p),W,H),1,null,1,t);break;
        case "crosszoom":layer(A,Zm(1+p*1.6,W,H),1-p,null,0,t);layer(B,Zm(.55+.45*p,W,H),p,null,1,t);break;
        case "merge":layer(A,Zm(1+p*.08,W,H),1,null,0,t);layer(B,Zm(1.08-p*.08,W,H),p,null,1,t);break;
        case "fly":layer(A,Zm(1-.25*p,W,H),1-p*.6,null,0,t);{const b=.6+.4*p;layer(B,Zm(b,W,H,W*(1-p)*1.1),1,null,1,t);}break;
        case "cube":{const wa=W*(1-p),wb=W*p;if(wa>1){layer(A,{sx:wa/W,sy:1,ox:0,oy:0},1,null,0,t);clip([0,0,wa,H]);solid(0,0,wa,H,[0,0,0,1],p*.7);}
          if(wb>1){layer(B,{sx:wb/W,sy:1,ox:wa,oy:0},1,null,1,t);clip([wa,0,wb,H]);solid(wa,0,wb,H,[0,0,0,1],(1-p)*.7);}break;}
        default:layer(A,FULL,1,null,0,t);layer(B,FULL,p,null,1,t);}
      if(!tx.manual&&tx.p>=1)X.finishTx();}
    clip(null);sweep();
  }catch(e){console.warn("glengine draw",e);E.why="drawing failed: "+(e&&e.message||e);E.fail=(E.fail||0)+1;if(E.fail>=5){E.dead=true;}return false;}
  const px=X.pgx;px.save();px.setTransform(1,0,0,1,0,0);px.globalAlpha=1;px.globalCompositeOperation="copy";px.drawImage(E.c,0,0);px.restore();
  return true;}
function setMode(m){E.mode=m==="on"?"on":m==="auto"?"auto":"off";X.store.set("glEngine",E.mode);if(E.mode!=="off"){E.dead=false;E.fail=0;}}
const state=()=>({mode:E.mode,auto:auto(),using:want()&&!!E.gl&&!E.dead?"webgl":"standard",active:want()&&!!E.gl&&!E.dead,dead:E.dead,why:E.why,frames:E.frames,fb:E.fb,textures:E.tex?E.tex.size:0});
const api={draw,setMode,state,E,noGpu,measure,learn};window.TRMWO_GLE=api;return api;
};
