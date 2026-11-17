/* Revival Studio: overlays drawn once, reused while they don't change
 * Loaded before the app (see index.html). The app calls TRMWO_ovcache() once and draws the program's overlays through draw().
 * Every frame the overlay code (scripture, lyrics, lower thirds, graphics, name tags, giving, ticker...) still runs, but its drawing
 * commands are only written down, not drawn. If they are exactly the same as the frame before (a verse just sitting on screen), the finished
 * overlay picture kept from before is put on the program in one step. When anything changes (an animation, the ticker, a new verse) the
 * commands are drawn on the program exactly as before. Drawing that mixes with the picture underneath ("lighter", "overlay"... blends,
 * clearing, reading pixels) and moving pictures inside overlays (a video, a canvas that changes) are always drawn directly, so nothing
 * ever looks different: only work that would give the same pixels again is skipped. */
window.TRMWO_ovcache=function(X){
const PROPS=["fillStyle","strokeStyle","lineWidth","lineCap","lineJoin","miterLimit","lineDashOffset","font","textAlign","textBaseline","direction",
  "letterSpacing","wordSpacing","fontKerning","fontStretch","fontVariantCaps","textRendering","globalAlpha","globalCompositeOperation",
  "imageSmoothingEnabled","imageSmoothingQuality","shadowBlur","shadowColor","shadowOffsetX","shadowOffsetY","filter"].filter(p=>p in CanvasRenderingContext2D.prototype);
const DRAW=new Set(["fill","stroke","fillRect","strokeRect","fillText","strokeText","drawImage","clearRect","putImageData","drawFocusIfNeeded","reset"]);
const WIPE=new Set(["clearRect","putImageData","reset"]);          // these change what is underneath: never kept
const MAKE=new Set(["createLinearGradient","createRadialGradient","createConicGradient","createPattern","createImageData","measureText","getTransform","getLineDash","isPointInPath","isPointInStroke","getContextAttributes"]);
const sc=document.createElement("canvas").getContext("2d");   // a tiny stand-in that keeps the drawing state (font for measuring, transform...)
const C={skip:0,miss:0,on:X.store.get("ovCache",true)!==false,hits:0,draws:0,direct:0,built:0,key:null,valid:false,c:null,x:null,real:null};
let ops=[],parts=[],vol=false,direct=false,why="",cost=0;
const HEAVY=1.5;   // in screens of painting: below this the overlay is so light that drawing it again costs less than putting the kept picture back
const ids=new WeakMap();let nid=0;const id=o=>{let v=ids.get(o);if(!v){v=++nid;ids.set(o,v);}return v;};
const gdesc=new WeakMap();
function ser(v){switch(typeof v){
    case "number":return Number.isInteger(v)?String(v):v.toFixed(3);
    case "string":return v.length<80?JSON.stringify(v):JSON.stringify(v.length+":"+v);
    case "boolean":return v?"T":"F";case "undefined":return "u";}
  if(v===null)return "n";
  const g=gdesc.get(v);if(g)return "G("+g.join(",")+")";
  if(typeof HTMLVideoElement!=="undefined"&&v instanceof HTMLVideoElement){vol=true;why="video";return "V";}
  if(v instanceof HTMLCanvasElement||(typeof OffscreenCanvas!=="undefined"&&v instanceof OffscreenCanvas)){
    if(v.__ovStatic)return "C"+id(v)+":"+v.__ovStatic;vol=true;why="canvas";return "C";}
  if(typeof VideoFrame!=="undefined"&&v instanceof VideoFrame){vol=true;why="frame";return "F";}
  if(v instanceof HTMLImageElement)return "I"+id(v)+":"+(v.complete?1:0)+":"+v.naturalWidth+"x"+v.naturalHeight+":"+(v.currentSrc||v.src||"").slice(-60);
  if(typeof SVGImageElement!=="undefined"&&v instanceof SVGImageElement)return "S"+id(v);
  if(typeof ImageBitmap!=="undefined"&&v instanceof ImageBitmap)return "B"+id(v)+":"+v.width;
  if(Array.isArray(v))return "["+v.map(ser).join(",")+"]";
  if(typeof v==="object"&&"a" in v&&"f" in v&&"e" in v)return "M("+[v.a,v.b,v.c,v.d,v.e,v.f].map(ser).join(",")+")";
  return "O"+id(v);}
/* about how many pixels a drawing step paints (text counts three times: drawing letters is the costly part), so a light lower bar is simply
   drawn again while a full-screen verse or lyrics frame is kept and reused */
const fpx=new Map();
function area(p,a){const m=sc.getTransform(),k=Math.abs(m.a*m.d-m.b*m.c)||1,W=C.real.canvas.width*C.real.canvas.height;let A=0;
  if(p==="fillRect"||p==="strokeRect")A=Math.abs((+a[2]||0)*(+a[3]||0));
  else if(p==="fillText"||p==="strokeText"){let px=fpx.get(sc.font);if(px==null){const r=/(\d+(?:\.\d+)?)px/.exec(sc.font);px=r?+r[1]:16;fpx.set(sc.font,px);}A=px*1.3*px*.55*String(a[0]).length*3;}
  else if(p==="drawImage")A=a.length>=9?Math.abs(a[7]*a[8]):a.length>=5?Math.abs(a[3]*a[4]):((a[0]&&(a[0].naturalWidth||a[0].width))||0)*((a[0]&&(a[0].naturalHeight||a[0].height))||0);
  else if(p==="fill"||p==="stroke")A=W*.03;
  A*=k;A+=W*.003;   /* every step also has a fixed cost of its own (many small squares, like a QR code, add up) */
  if(sc.shadowBlur>0&&sc.shadowColor!=="rgba(0, 0, 0, 0)")A*=2.5;if(sc.filter&&sc.filter!=="none")A*=4;return A;}
const fns=new Map();
function fn(p){let f=fns.get(p);if(f)return f;
  f=(...a)=>{
    if(DRAW.has(p)){if(WIPE.has(p)){direct=true;why=why||p;}
      cost+=area(p,a);ops.push(p,a);parts.push(p+"("+a.map(ser).join(",")+")");return;}
    if(p==="getImageData"){direct=true;why="reading pixels";return C.real.getImageData(...a);}
    const r=sc[p](...a);
    if(p==="createLinearGradient"||p==="createRadialGradient"||p==="createConicGradient"){const d=[p,...a.map(ser)];gdesc.set(r,d);const add=r.addColorStop;r.addColorStop=function(o,c){d.push(ser(o),ser(c));return add.call(this,o,c);};}
    else if(p==="createPattern"){gdesc.set(r,["pat",ser(a[0]),ser(a[1])]);}
    if(!MAKE.has(p)){ops.push(p,a);parts.push(p+"("+a.map(ser).join(",")+")");}
    return r;};
  fns.set(p,f);return f;}
const proxy=new Proxy(sc,{
  get(t,p){if(p==="canvas")return C.real.canvas;const v=sc[p];return typeof v==="function"?fn(p):v;},
  set(t,p,v){sc[p]=v;ops.push("=",[p,v]);parts.push(p+"="+ser(v));
    if(p==="globalCompositeOperation"&&v!=="source-over"){direct=true;why=why||"blend "+v;}return true;}});
/* the state the program's drawing had when the overlays started, so the stand-in and the kept picture start from the same place */
function snap(ctx){const s={};for(const p of PROPS)s[p]=ctx[p];s.m=ctx.getTransform();s.dash=ctx.getLineDash();return s;}
function put(ctx,s){for(const p of PROPS){try{if(ctx[p]!==s[p])ctx[p]=s[p];}catch{}}ctx.setTransform(s.m);ctx.setLineDash(s.dash);}
function replay(ctx){for(let i=0;i<ops.length;i+=2){const p=ops[i],a=ops[i+1];
  if(p==="="){try{ctx[a[0]]=a[1];}catch{}}else{try{ctx[p](...a);}catch(e){}}}}
function layer(W,H){if(!C.c){C.c=document.createElement("canvas");C.x=C.c.getContext("2d");}if(C.c.width!==W||C.c.height!==H){C.c.width=W;C.c.height=H;C.valid=false;}return C.x;}
/* the part of the kept picture that has anything in it: found once on a 64×36 copy (shrunk on the graphics chip), with a cell of margin.
   Only that part is put on the program each frame, so a lower bar costs a lower bar, not a whole screen. null = nothing to draw. */
function box(){const W=C.c.width,H=C.c.height,gw=64,gh=36;let d;
  try{d=window.TRMWO_BAL?window.TRMWO_BAL.tiny(C.c,gw,gh):null;}catch{d=null;}if(!d)return {x:0,y:0,w:W,h:H};
  let x0=gw,y0=gh,x1=-1,y1=-1;for(let y=0;y<gh;y++)for(let x=0;x<gw;x++)if(d[(y*gw+x)*4+3]>0){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}
  if(x1<0)return null;const cx=W/gw,cy=H/gh,X0=Math.max(0,Math.floor((x0-1)*cx)),Y0=Math.max(0,Math.floor((y0-1)*cy)),X1=Math.min(W,Math.ceil((x1+2)*cx)),Y1=Math.min(H,Math.ceil((y1+2)*cy));
  return {x:X0,y:Y0,w:X1-X0,h:Y1-Y0};}
/* draw(ctx, W, H, drawFn): drawFn(ctx) draws the overlays; here it is given the recorder */
function draw(real,W,H,f){if(!C.on){f(real);return;}
  if(C.skip>0){C.skip--;f(real);return;}   // stepping aside: this overlay could not be kept lately (moving, light or mixing with the picture)
  C.real=real;const s0=snap(real);put(sc,s0);sc.beginPath();
  ops=[];parts=[PROPS.map(p=>ser(s0[p])).join("|"),ser(s0.m),ser(s0.dash)];vol=false;direct=false;why="";cost=0;
  let err=null;try{f(proxy);}catch(e){err=e;}
  C.draws++;
  if(direct||vol||err){replay(real);C.valid=false;C.key=null;C.direct++;C.why=why;C.skip=15;if(err)throw err;return;}
  C.cost=+(cost/(C.real.canvas.width*C.real.canvas.height)).toFixed(2);if(C.cost<HEAVY){replay(real);C.valid=false;C.key=null;C.light=(C.light||0)+1;C.skip=15;return;}
  const k=parts.join(";");
  if(k===C.key){
    if(!C.valid){const L=layer(real.canvas.width,real.canvas.height);L.setTransform(1,0,0,1,0,0);L.clearRect(0,0,C.c.width,C.c.height);put(L,s0);L.beginPath();replay(L);L.setTransform(1,0,0,1,0,0);C.valid=true;C.built++;C.box=box();}
    const b=C.box;
    if(b){real.save();real.setTransform(1,0,0,1,0,0);real.globalAlpha=1;real.globalCompositeOperation="source-over";real.filter="none";real.shadowColor="rgba(0,0,0,0)";real.shadowBlur=0;
      real.drawImage(C.c,b.x,b.y,b.w,b.h,b.x,b.y,b.w,b.h);real.restore();}
    put(real,snap(sc));C.hits++;C.miss=0;return;}
  C.key=k;C.valid=false;replay(real);if(++C.miss>=10){C.miss=0;C.skip=15;}}
function setOn(v){C.on=!!v;X.store.set("ovCache",C.on);C.key=null;C.valid=false;C.skip=0;C.miss=0;}
try{document.fonts&&document.fonts.addEventListener("loadingdone",()=>{C.key=null;C.valid=false;});}catch{}
const stats=()=>({on:C.on,draws:C.draws,hits:C.hits,direct:C.direct,built:C.built,light:C.light||0,cost:C.cost,why:C.why||""});
const api={draw,setOn,stats,C};window.TRMWO_OVC=api;return api;
};
