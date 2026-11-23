/* Revival Studio: colour grading and LUTs per input (WebGL)
 * Loaded before the app (see index.html). The app calls TRMWO_grading() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_grading=function(X){
const store=X.store,FR_DEF=X.FR_DEF,FR_MOTION=X.FR_MOTION,FR_FX=X.FR_FX;
const orientKey=(...a)=>X.orientKey(...a),now=(...a)=>X.now(...a),frameOf=(...a)=>X.frameOf(...a),toast=(...a)=>X.toast(...a),frameSet=(...a)=>X.frameSet(...a),$=X.$,keyLayer=(...a)=>X.keyLayer(...a),setTxt=(...a)=>X.setTxt(...a),decorateResets=(...a)=>X.decorateResets(...a),drawInput=(...a)=>X.drawInput(...a),drawMedia=(...a)=>X.drawMedia(...a),drawFramed=(...a)=>X.drawFramed(...a);
/* ---------- colour grading and LUTs per input, on the graphics card (WebGL) ---------- */
const GR_DEF={on:true,exp:0,bri:0,con:0,sat:0,gam:0,temp:0,tint:0,hue:0,lift:0,gain:0,sharp:0,lut:"",lutMix:100,key:false,kcol:"#00b140",ksim:40,ksmo:15,kspill:50};
const gradeMem=store.get("grade",{});
const gradeOf=inp=>({...GR_DEF,...(gradeMem[orientKey(inp)]||{})});
const gradeActive=g=>(g.on&&(g.exp||g.bri||g.con||g.sat||g.gam||g.temp||g.tint||g.hue||g.lift||g.gain||g.sharp||(g.lut&&g.lutMix)))||!!g.key;
// built-in looks, made as 17-point LUTs
const LOOKS={
  warm:["Warm",(r,g,b)=>[r*1.06+.02,g*1.01+.008,b*.9]],
  cool:["Cool",(r,g,b)=>[r*.92,g*.99+.005,b*1.06+.02]],
  cine:["Cinematic (teal and orange)",(r,g,b)=>{const l=.2126*r+.7152*g+.0722*b,s=x=>x*x*(3-2*x),k=l<.5?(.5-l)*.35:-(l-.5)*.35;let o=[r-k*.6+(l>.5?(l-.5)*.18:0),g+k*.15,b+k*.5-(l>.5?(l-.5)*.15:0)];return o.map(x=>s(Math.max(0,Math.min(1,x)))*.85+Math.max(0,Math.min(1,x))*.15);}],
  vivid:["Vivid",(r,g,b)=>{const l=.2126*r+.7152*g+.0722*b;return [r,g,b].map(x=>((l+(x-l)*1.35)-.5)*1.1+.5);}],
  faded:["Faded film",(r,g,b)=>{const l=.2126*r+.7152*g+.0722*b;return [r,g,b].map((x,i)=>(l+(x-l)*.75)*.84+.07+(i===0?.01:i===2?-.01:0));}],
  bw:["Black and white",(r,g,b)=>{const l=.2126*r+.7152*g+.0722*b,c=(l-.5)*1.12+.5;return [c,c,c];}],
  sepia:["Vintage sepia",(r,g,b)=>[r*.393+g*.769+b*.189,r*.349+g*.686+b*.168,r*.272+g*.534+b*.131].map(x=>x*.92+.03)]
};
const lutCache=new Map();   // id → {n, data(Uint8Array RGBA, width n*n, height n)}
function lutFromFn(fn,n=17){const d=new Uint8Array(n*n*n*4);
  for(let b=0;b<n;b++)for(let g=0;g<n;g++)for(let r=0;r<n;r++){const o=fn(r/(n-1),g/(n-1),b/(n-1)),i=((g*n*n)+(b*n)+r)*4;for(let c=0;c<3;c++)d[i+c]=Math.round(Math.max(0,Math.min(1,o[c]))*255);d[i+3]=255;}
  return {n,data:d};}
function parseCube(txt){
  let n=0,dmin=[0,0,0],dmax=[1,1,1];const vals=[];
  for(const raw of txt.split(/\r?\n/)){const l=raw.trim();if(!l||l[0]==="#")continue;
    if(/^LUT_3D_SIZE/i.test(l)){n=+l.split(/\s+/)[1];continue;}
    if(/^LUT_1D_SIZE/i.test(l))throw new Error("this is a 1D LUT; only 3D .cube LUTs are supported");
    if(/^DOMAIN_MIN/i.test(l)){dmin=l.split(/\s+/).slice(1).map(Number);continue;}
    if(/^DOMAIN_MAX/i.test(l)){dmax=l.split(/\s+/).slice(1).map(Number);continue;}
    if(/^[A-Z_]/i.test(l))continue;
    const p=l.split(/\s+/).map(Number);if(p.length>=3&&p.every(x=>!isNaN(x)))vals.push(p);}
  if(!n||n<2||n>65)throw new Error("the LUT size is missing or not supported (2–65)");
  if(vals.length<n*n*n)throw new Error("the file is incomplete");
  const d=new Uint8Array(n*n*n*4);let k=0;
  for(let b=0;b<n;b++)for(let g=0;g<n;g++)for(let r=0;r<n;r++,k++){const v=vals[k],i=((g*n*n)+(b*n)+r)*4;for(let c=0;c<3;c++)d[i+c]=Math.round(Math.max(0,Math.min(1,(v[c]-dmin[c])/((dmax[c]-dmin[c])||1)))*255);d[i+3]=255;}
  return {n,data:d};
}
async function lutGet(id){
  if(!id)return null;if(lutCache.has(id))return lutCache.get(id);
  let L=null;
  if(id.startsWith("look:")){const lk=LOOKS[id.slice(5)];if(lk)L=lutFromFn(lk[1]);}
  else if(id.startsWith("cube:")){try{const v=await X.idb().get("lut:"+id.slice(5));if(v&&v.n&&v.data)L={n:v.n,data:new Uint8Array(v.data)};}catch{}}
  if(L)lutCache.set(id,L);return L;
}
let cubeNames=store.get("cubeNames",[]);
const GR_VS="attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}";
const GR_FS=`precision mediump float;varying vec2 v;uniform sampler2D img,lut;uniform vec2 px;
uniform float ex,br,co,sa,ga,te,ti,hu,li,gn,sh,ln,lm,gon,kon,ksim,ksmo,ksp;uniform vec3 kc;
vec3 lutS(vec3 c){float n=ln;c=clamp(c,0.,1.);float b=c.b*(n-1.),b0=floor(b),b1=min(b0+1.,n-1.),f=b-b0;
  float x=c.r*(n-1.)+.5,y=(c.g*(n-1.)+.5)/n;
  return mix(texture2D(lut,vec2((x+b0*n)/(n*n),y)).rgb,texture2D(lut,vec2((x+b1*n)/(n*n),y)).rgb,f);}
void main(){vec3 o=texture2D(img,v).rgb,c=o;float al=1.;
  if(kon>0.){
    // how far this pixel's colour (not its brightness) is from the key colour
    vec2 p=vec2(-.168736*o.r-.331264*o.g+.5*o.b,.5*o.r-.418688*o.g-.081312*o.b),q=vec2(-.168736*kc.r-.331264*kc.g+.5*kc.b,.5*kc.r-.418688*kc.g-.081312*kc.b);
    al=smoothstep(ksim,ksim+ksmo+.001,distance(p,q));
    // spill: the key colour reflected on hair and edges is pulled back
    if(ksp>0.){float m=kc.g>=kc.b&&kc.g>=kc.r?1.:kc.b>=kc.r?2.:0.;
      if(m==1.){float lim=max(c.r,c.b);c.g=mix(c.g,min(c.g,lim),ksp);}else if(m==2.){float lim=max(c.r,c.g);c.b=mix(c.b,min(c.b,lim),ksp);}else{float lim=max(c.g,c.b);c.r=mix(c.r,min(c.r,lim),ksp);}}
  }
  if(gon<.5){gl_FragColor=vec4(c,al);return;}
  if(sh>0.){vec3 bl=(texture2D(img,v+vec2(px.x,0.)).rgb+texture2D(img,v-vec2(px.x,0.)).rgb+texture2D(img,v+vec2(0.,px.y)).rgb+texture2D(img,v-vec2(0.,px.y)).rgb)*.25;c+= (c-bl)*sh*2.5;}
  c*=exp2(ex);c*=vec3(1.+te*.14,1.-ti*.12,1.-te*.14);
  c=c*(1.+gn)+li*(1.-c);c+=br;
  c=(c-.5)*(1.+co)+.5;
  c=pow(max(c,0.),vec3(1./exp2(ga)));
  float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.+sa);
  if(hu!=0.){float a=hu*3.14159265;mat3 toY=mat3(.299,.596,.211,.587,-.274,-.523,.114,-.322,.312),toR=mat3(1.,1.,1.,.956,-.272,-1.106,.621,-.647,1.703);
    vec3 y=toY*c;float cs=cos(a),sn=sin(a);y=vec3(y.x,y.y*cs-y.z*sn,y.y*sn+y.z*cs);c=toR*y;}
  c=clamp(c,0.,1.);if(lm>0.)c=mix(c,lutS(c),lm);
  gl_FragColor=vec4(c,al);}`;
function grInit(inp){
  const cv=document.createElement("canvas"),gl=cv.getContext("webgl",{premultipliedAlpha:false,preserveDrawingBuffer:true,antialias:false});
  if(!gl)return null;
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o;};
  const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,GR_VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,GR_FS));gl.linkProgram(pr);gl.useProgram(pr);
  const bf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,bf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const a=gl.getAttribLocation(pr,"a");gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  const tex=()=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T].forEach(p=>gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE));[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER].forEach(p=>gl.texParameteri(gl.TEXTURE_2D,p,gl.LINEAR));return t;};
  const G={cv,gl,pr,ti:tex(),tl:tex(),u:{},lutId:null,lutN:0,at:0};
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,G.tl);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));
  ["img","lut","px","ex","br","co","sa","ga","te","ti","hu","li","gn","sh","ln","lm","gon","kon","ksim","ksmo","ksp","kc"].forEach(k=>G.u[k]=gl.getUniformLocation(pr,k));
  gl.uniform1i(G.u.img,0);gl.uniform1i(G.u.lut,1);
  cv.addEventListener("webglcontextlost",e=>{e.preventDefault();inp._gr=null;});
  return G;
}
// returns a canvas with this frame graded, or null to draw the input as it is
function gradeFrame(inp,el,cfgOverride){
  const g=cfgOverride||inp._grade;if(!g||!gradeActive(g))return null;
  const iw=el.videoWidth||el.naturalWidth,ih=el.videoHeight||el.naturalHeight;if(!iw||!ih)return null;
  if(el.tagName==="VIDEO"&&el.readyState<2)return null;
  let G=inp._gr;if(!G){if(inp._grFail)return null;try{G=inp._gr=grInit(inp);}catch(e){console.warn(e);inp._grFail=1;}if(!G){inp._grFail=1;return null;}}
  const t=now();if(!cfgOverride&&t-G.at<4&&G.cv.width)return G.cv;G.at=t;
  const sc=Math.min(1,1920/iw,1080/ih),w=Math.round(iw*sc),h=Math.round(ih*sc),gl=G.gl;
  if(G.cv.width!==w||G.cv.height!==h){G.cv.width=w;G.cv.height=h;gl.viewport(0,0,w,h);}
  if(g.lut!==G.lutId){G.lutId=g.lut;G.lutN=0;lutGet(g.lut).then(L=>{if(!L||G.lutId!==g.lut||!inp._gr)return;gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,G.tl);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,L.n*L.n,L.n,0,gl.RGBA,gl.UNSIGNED_BYTE,L.data);G.lutN=L.n;});}
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,G.ti);
  try{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,el);}catch{return null;}
  const U=G.u,f=gl.uniform1f.bind(gl);
  gl.uniform2f(U.px,1/w,1/h);f(U.ex,g.exp);f(U.br,g.bri/200);f(U.co,g.con/100);f(U.sa,g.sat/100);f(U.ga,g.gam/100);f(U.te,g.temp/100);f(U.ti,g.tint/100);f(U.hu,g.hue/180);
  f(U.li,g.lift/250);f(U.gn,g.gain/100);f(U.sh,g.sharp/100);f(U.ln,G.lutN);f(U.lm,G.lutN&&g.lut?g.lutMix/100:0);
  f(U.gon,g.on?1:0);f(U.kon,g.key?1:0);f(U.ksim,(g.ksim??40)/250);f(U.ksmo,(g.ksmo??15)/300);f(U.ksp,(g.kspill??50)/100);
  {const h=String(g.kcol||"#00b140").replace("#",""),n=parseInt(h.length===3?h.replace(/./g,"$&$&"):h,16)||0;gl.uniform3f(U.kc,(n>>16&255)/255,(n>>8&255)/255,(n&255)/255);}
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  return G.cv;
}
function gradeSet(inp,patch){
  const k=orientKey(inp),g={...gradeOf(inp),...patch};gradeMem[k]=g;inp._grade=g;
  clearTimeout(gradeSet.t);gradeSet.t=setTimeout(()=>store.set("grade",gradeMem),300);
  const b=document.querySelector(`.tile[data-id="${inp.id}"] .cg`);if(b)b.classList.toggle("on",!!gradeActive(g));
  if(inp.el)inp.el.style.filter=gradeActive(g)?gradeCss(g):"";
}
// a rough CSS version of the grade, so the input's small tile also looks graded
function gradeCss(g){const f=[];if(g.exp||g.bri)f.push(`brightness(${(Math.pow(2,g.exp)*(1+g.bri/200+g.gain/200)).toFixed(2)})`);if(g.con)f.push(`contrast(${(1+g.con/100).toFixed(2)})`);if(g.sat)f.push(`saturate(${(1+g.sat/100).toFixed(2)})`);if(g.hue)f.push(`hue-rotate(${g.hue}deg)`);if(g.lut==="look:bw"&&g.lutMix>50)f.push("grayscale(1)");if(g.lut==="look:sepia"&&g.lutMix>50)f.push("sepia(.8)");if(g.temp>0)f.push(`sepia(${(g.temp/400).toFixed(2)})`);return f.join(" ");}
const GR_UI=[
  ["Light",[["exp","Exposure",-2,2,.05,"stops"],["bri","Brightness",-100,100,1,""],["con","Contrast",-100,100,1,""],["gam","Gamma (mid-tones)",-100,100,1,""]]],
  ["Colour",[["sat","Saturation",-100,100,1,""],["temp","Temperature (cool ↔ warm)",-100,100,1,""],["tint","Tint (green ↔ magenta)",-100,100,1,""],["hue","Hue",-180,180,1,"°"]]],
  ["Grading",[["lift","Lift (shadows)",-100,100,1,""],["gain","Gain (highlights)",-100,100,1,""],["sharp","Sharpen",0,100,1,""]]]
];
let grInp=null,grRaf=0,grHold=false;
/* Position, like vMix: Zoom, Zoom X, Zoom Y, Pan X, Pan Y, Rotate (with a 90° button) and Crop X1 Y1 X2 Y2 in the picture's own pixels,
   each with a slider, a number box and Reset; Copy / Paste between inputs and Reset All */
let POSCLIP=null;const POS_KEYS=["zoom","zx","zy","px","py","rot","cl","cr","ct","cb"];
function srcSize(inp){const e=inp.el;const w=e&&(e.videoWidth||e.naturalWidth||(e.tagName==="CANVAS"?e.width:0)),h=e&&(e.videoHeight||e.naturalHeight||(e.tagName==="CANVAS"?e.height:0));return w&&h?[w,h]:[1920,1080];}
function posPanel(inp,box){
  inp._frame=frameOf(inp);const [iw,ih]=srcSize(inp);
  const sec=document.createElement("div");sec.className="fxsec";sec.innerHTML='Position <span class="spacer"></span>';box.appendChild(sec);
  const mk=(t,title,fn)=>{const b=document.createElement("button");b.type="button";b.className="btn sm";b.textContent=t;b.title=title;b.onclick=fn;sec.appendChild(b);return b;};
  mk("Copy","Copy this input's position and crop",()=>{const F=frameOf(inp);POSCLIP=Object.fromEntries(POS_KEYS.map(k=>[k,F[k]??FR_DEF[k]]));toast("Position copied. Open another input and press Paste.",2200);paste.disabled=false;});
  const paste=mk("Paste","Give this input the copied position and crop",()=>{if(!POSCLIP)return;frameSet(inp,{...POSCLIP});openGrade(inp);toast("Position pasted.",1600);});paste.disabled=!POSCLIP;
  const grid=document.createElement("div");grid.className="posgrid";box.appendChild(grid);
  const colL=document.createElement("div"),colR=document.createElement("div");grid.append(colL,colR);
  // [key, label, min, max, step, to-display, from-display, default shown]
  const rows=[
    [colL,"zoom","Zoom",.25,4,.01,F=>F.zoom/100,v=>({zoom:Math.round(v*100)}),true],
    [colL,"zx","Zoom X",.25,4,.01,F=>F.zx??1,v=>({zx:v})],
    [colL,"zy","Zoom Y",.25,4,.01,F=>F.zy??1,v=>({zy:v})],
    [colL,"px","Pan X",-2,2,.01,F=>F.px/100,v=>({px:Math.round(v*1000)/10}),true],
    [colL,"py","Pan Y",-2,2,.01,F=>F.py/100,v=>({py:Math.round(v*1000)/10}),true],
    [colL,"rot","Rotate",-180,180,1,F=>F.rot,v=>({rot:v}),true],
    [colR,"cl","Crop X1",0,iw,1,F=>Math.round(F.cl/100*iw),v=>({cl:Math.min(45,v/iw*100)}),true],
    [colR,"ct","Crop Y1",0,ih,1,F=>Math.round(F.ct/100*ih),v=>({ct:Math.min(45,v/ih*100)}),true],
    [colR,"cr","Crop X2",0,iw,1,F=>Math.round(iw-F.cr/100*iw),v=>({cr:Math.min(45,(iw-v)/iw*100)}),true],
    [colR,"cb","Crop Y2",0,ih,1,F=>Math.round(ih-F.cb/100*ih),v=>({cb:Math.min(45,(ih-v)/ih*100)}),true]];
  const all=[];
  for(const [col,k,label,mn,mx,step,get,put,bold] of rows){
    const row=document.createElement("div");row.className="posrow";
    row.innerHTML=`<span class="k${bold?" b":""}"></span><input type="range" min="${mn}" max="${mx}" step="${step}" aria-label="${label}"><input type="number" class="inp" min="${mn}" max="${mx}" step="${step}" aria-label="${label} value"><button type="button" class="btn sm">Reset</button>`;
    row.querySelector(".k").textContent=label+":";const r=row.querySelector('input[type="range"]'),n=row.querySelector('input[type="number"]'),rb=row.querySelector("button");
    const show=()=>{const v=get(frameOf(inp));r.value=v;n.value=step<1?(+v).toFixed(2):Math.round(v);};show();all.push(show);
    const setv=v=>{v=Math.max(mn,Math.min(mx,+v));if(!isFinite(v))return;frameSet(inp,put(v));show();};
    r.oninput=()=>setv(r.value);n.onchange=()=>setv(n.value);n.onkeydown=e=>{if(e.key==="Enter")setv(n.value);};
    const reset=()=>{frameSet(inp,{[k]:FR_DEF[k]});show();};rb.onclick=reset;r.ondblclick=reset;
    if(k==="rot"){const turn=document.createElement("button");turn.type="button";turn.className="btn sm rot90";turn.textContent="⟳ 90°";turn.title="Turn a quarter turn";
      turn.onclick=()=>{const F=frameOf(inp);frameSet(inp,{rot:((F.rot+90+540)%360)-180});show();};row.querySelector(".k").appendChild(turn);}
    col.appendChild(row);}
  const ra=document.createElement("button");ra.type="button";ra.className="btn posall";ra.textContent="Reset All";ra.title="Put zoom, pan, rotate and crop back to normal";
  ra.onclick=()=>{frameSet(inp,Object.fromEntries(POS_KEYS.map(k=>[k,FR_DEF[k]])));all.forEach(f=>f());};colR.appendChild(ra);
  const hint=document.createElement("div");hint.className="hint";hint.textContent=`Crop is in the picture's own pixels (${iw}×${ih}). Type a value and press Enter, or double-click a slider to reset it.`;colR.appendChild(hint);
  // soften and vignette stay as before
  for(const [k,label,mn,mx,step] of [["blur","Soften (blur)",0,30,1],["vig","Vignette (dark edges)",0,100,1]]){const row=document.createElement("div");row.className="fxrow";row.innerHTML=`<span class="k"></span><input type="range" min="${mn}" max="${mx}" step="${step}"><output></output>`;
    row.querySelector(".k").textContent=label;const r=row.querySelector("input"),o=row.querySelector("output"),F=frameOf(inp);r.value=F[k];o.textContent=F[k];
    r.oninput=()=>{o.textContent=r.value;frameSet(inp,{[k]:+r.value});};r.ondblclick=()=>{r.value=FR_DEF[k];r.oninput();};box.appendChild(row);}
  // motion while it is on the program
  {const sec2=document.createElement("div");sec2.className="fxsec";sec2.textContent="Motion on the program";box.appendChild(sec2);const F=frameOf(inp);
    const r1=document.createElement("div");r1.className="fxrow";r1.innerHTML='<span class="k">Style</span><select class="inp" aria-label="Motion style">'+Object.entries(FR_MOTION).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")+'</select>';
    const sel=r1.querySelector("select");sel.value=F.mo||"none";sel.onchange=()=>frameSet(inp,{mo:sel.value});box.appendChild(r1);
    const r2=document.createElement("div");r2.className="fxrow";r2.innerHTML='<span class="k">Speed</span><input type="range" min="10" max="100" step="1"><output></output>';
    const sp=r2.querySelector("input"),so=r2.querySelector("output");sp.value=F.ms==null?50:F.ms;so.textContent=sp.value;sp.oninput=()=>{so.textContent=sp.value;frameSet(inp,{ms:+sp.value});};sp.ondblclick=()=>{sp.value=50;sp.oninput();};box.appendChild(r2);
    const r3=document.createElement("div");r3.className="fxrow";r3.innerHTML='<span class="k">Strength</span><input type="range" min="10" max="100" step="1"><output></output>';
    const st=r3.querySelector("input"),sto=r3.querySelector("output");st.value=F.mst==null?50:F.mst;sto.textContent=st.value;st.oninput=()=>{sto.textContent=st.value;frameSet(inp,{mst:+st.value});};st.ondblclick=()=>{st.value=50;st.oninput();};box.appendChild(r3);
    const r4=document.createElement("div");r4.className="fxrow";r4.innerHTML='<span class="k">Light effect</span><select class="inp" aria-label="Light effect">'+Object.entries(FR_FX).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")+'</select>';
    const fs=r4.querySelector("select");fs.value=F.fx||"none";fs.onchange=()=>frameSet(inp,{fx:fs.value});box.appendChild(r4);
    const r5=document.createElement("div");r5.className="fxrow";r5.innerHTML='<label class="check"><input type="checkbox"> <span>Keep repeating (untick to play once and hold)</span></label>';
    const lp=r5.querySelector("input");lp.checked=F.mlp!==0;lp.onchange=()=>{inp._mt0=now();frameSet(inp,{mlp:lp.checked?1:0});};box.appendChild(r5);
    const hn=document.createElement("div");hn.className="hint";hn.textContent="The preview above moves as it will on the program. Eco mode slows the movement and uses fewer particles. The look is remembered for this input by name, so it comes back with the template.";box.appendChild(hn);}
}
function openGrade(inp){
  grInp=inp;inp._grade=gradeOf(inp);const g=inp._grade,box=$("#grBody");$("#grTitle").textContent=`${inp.name}: picture, colour and LUT`;box.innerHTML="";
  posPanel(inp,box);
  {// green screen (chroma key)
    const h=document.createElement("div");h.className="fxsec";h.innerHTML='Green screen (chroma key) <span class="spacer"></span>';box.appendChild(h);
    const on=document.createElement("div");on.className="fxrow";on.innerHTML='<label class="check"><input type="checkbox" data-k="key"> <span>Remove the key colour (it becomes see-through)</span></label>';box.appendChild(on);
    const cb=on.querySelector("input");cb.checked=!!g.key;cb.onchange=()=>{gradeSet(inp,{key:cb.checked});if(cb.checked&&!X.KEYL().has(inp.id))toast("Tip: tick “Show on top of the program” to put the person over whatever is on Program.",4000);};
    const col=document.createElement("div");col.className="fxrow keycol";
    col.innerHTML='<span class="k">Key colour</span><span class="kbtns"><button class="btn sm" type="button" data-c="#00b140">Green</button><button class="btn sm" type="button" data-c="#0047bb">Blue</button><input type="color" aria-label="Key colour"><button class="btn sm" type="button" data-pick title="Then click the green in the picture on the left">Pick from picture</button></span><output></output>';
    const ci=col.querySelector('input[type="color"]'),co=col.querySelector("output");ci.value=g.kcol||"#00b140";co.textContent=ci.value;
    ci.oninput=()=>{co.textContent=ci.value;gradeSet(inp,{kcol:ci.value,key:true});cb.checked=true;};
    col.querySelectorAll("[data-c]").forEach(b=>b.onclick=()=>{ci.value=b.dataset.c;ci.oninput();});
    col.querySelector("[data-pick]").onclick=()=>{grPick=true;toast("Click the green (or blue) background in the picture on the left.",3500);};
    box.appendChild(col);
    for(const [k,label,mn,mx,def] of [["ksim","Strength (how much is removed)",0,100,40],["ksmo","Edge softness",0,100,15],["kspill","Spill removal (green on hair and edges)",0,100,50]]){
      const row=document.createElement("div");row.className="fxrow";row.innerHTML=`<span class="k"></span><input type="range" min="${mn}" max="${mx}" step="1"><output></output>`;
      row.querySelector(".k").textContent=label;const r=row.querySelector("input"),o=row.querySelector("output");r.value=g[k]??def;o.textContent=r.value;
      r.oninput=()=>{o.textContent=r.value;gradeSet(inp,{[k]:+r.value});};r.ondblclick=()=>{r.value=def;r.oninput();};box.appendChild(row);}
    const ly=document.createElement("div");ly.className="fxrow";ly.innerHTML='<label class="check"><input type="checkbox"> <span><b>Show on top of the program</b> (as a layer: the person over whatever is on Program)</span></label>';
    const lc=ly.querySelector("input");lc.checked=X.KEYL().has(inp.id);lc.onchange=()=>keyLayer(inp.id,lc.checked);box.appendChild(ly);}
  $("#grOn").checked=g.on;
  const sel=$("#grLut");sel.innerHTML='<option value="">No LUT</option><optgroup label="Built-in looks">'+Object.entries(LOOKS).map(([k,[l]])=>`<option value="look:${k}">${l}</option>`).join("")+"</optgroup>"+
    (cubeNames.length?'<optgroup label="Your LUT files">'+cubeNames.map(n=>`<option value="cube:${n.replace(/"/g,"&quot;")}">${n.replace(/[<&]/g,"")}</option>`).join("")+"</optgroup>":"");
  sel.value=g.lut||"";$("#grMix").value=g.lutMix;setTxt($("#grMixV"),g.lutMix+"%");
  for(const [sec,rows] of GR_UI){
    const h=document.createElement("div");h.className="fxsec";h.textContent=sec;box.appendChild(h);
    for(const [k,label,mn,mx,step,u] of rows){
      const row=document.createElement("div");row.className="fxrow";row.innerHTML=`<span class="k"></span><input type="range" min="${mn}" max="${mx}" step="${step}"><output></output>`;
      row.querySelector(".k").textContent=label;const r=row.querySelector("input"),o=row.querySelector("output"),fm=v=>(v>0?"+":"")+v+(u?" "+u:"");
      r.value=g[k];o.textContent=fm(+g[k]);r.setAttribute("aria-label",label);
      r.oninput=()=>{o.textContent=fm(+r.value);gradeSet(inp,{[k]:+r.value});};r.ondblclick=()=>{r.value=0;r.oninput();};
      box.appendChild(row);}
  }
  decorateResets(box);
  if(!$("#dlgGrade").open)$("#dlgGrade").showModal();
  const c=$("#grView"),x=c.getContext("2d");cancelAnimationFrame(grRaf);
  const loop=()=>{if(!$("#dlgGrade").open||grInp!==inp)return;x.fillStyle="#000";x.fillRect(0,0,c.width,c.height);
    if(inp.type==="photos"&&!inp.el)drawInput(x,inp,c.width,c.height,now(),"contain");
    else if(inp.el){const src=grHold?null:gradeFrame(inp,inp.el,{...inp._grade});if(grHold)drawMedia(x,inp.el,c.width,c.height,inp.orient,"contain");else drawFramed(x,inp,src||inp.el,c.width,c.height,"contain");}
    setTxt($("#grState"),grHold?"BEFORE":"AFTER");grRaf=requestAnimationFrame(loop);};loop();
}
let grPick=false;
$("#grView").addEventListener("click",e=>{if(!grPick||!grInp||!grInp.el)return;grPick=false;
  const c=document.createElement("canvas"),r=$("#grView").getBoundingClientRect(),W=$("#grView").width,H=$("#grView").height;c.width=W;c.height=H;const x=c.getContext("2d",{willReadFrequently:true});
  drawMedia(x,grInp.el,W,H,grInp.orient,"contain");const px=Math.round((e.clientX-r.left)/r.width*W),py=Math.round((e.clientY-r.top)/r.height*H);
  const d=x.getImageData(Math.max(0,px-2),Math.max(0,py-2),5,5).data;let R=0,G=0,B=0,n=0;for(let i=0;i<d.length;i+=4){R+=d[i];G+=d[i+1];B+=d[i+2];n++;}
  const hex="#"+[R,G,B].map(v=>Math.round(v/n).toString(16).padStart(2,"0")).join("");gradeSet(grInp,{kcol:hex,key:true});openGrade(grInp);toast("Key colour picked: "+hex,2000);});
$("#grOn").onchange=()=>gradeSet(grInp,{on:$("#grOn").checked});
$("#grLut").onchange=()=>gradeSet(grInp,{lut:$("#grLut").value});
$("#grMix").oninput=()=>{setTxt($("#grMixV"),$("#grMix").value+"%");gradeSet(grInp,{lutMix:+$("#grMix").value});};
$("#grReset").onclick=()=>{gradeSet(grInp,{...GR_DEF});openGrade(grInp);};
["pointerdown","pointerup","pointerleave"].forEach(ev=>$("#grBefore").addEventListener(ev,e=>{grHold=ev==="pointerdown";}));
$("#grLoad").onclick=()=>$("#grFile").click();
$("#grFile").onchange=async e=>{
  const files=[...e.target.files];e.target.value="";let last="";
  for(const f of files){try{const L=parseCube(await f.text());const name=f.name.replace(/\.cube$/i,"").slice(0,60);
      await X.idb().put("lut:"+name,{n:L.n,data:L.data});lutCache.set("cube:"+name,L);if(!cubeNames.includes(name)){cubeNames.push(name);store.set("cubeNames",cubeNames);}last=name;toast(`LUT “${name}” added (${L.n}-point).`,2500);}
    catch(err){toast(`Couldn't use ${f.name}: ${err.message}`,5000);}}
  if(last&&grInp){gradeSet(grInp,{lut:"cube:"+last});openGrade(grInp);}
};
$("#grCopy").onclick=()=>{const g=gradeOf(grInp);let n=0;X.inputs().forEach(i=>{if(i!==grInp&&i.el&&i.type===grInp.type){gradeSet(i,g);n++;}});toast(n?`Copied to ${n} other ${grInp.type==="camera"?"camera":"input"}${n>1?"s":""}.`:"There are no other inputs of this kind.",3000);};

return {gradeOf,gradeActive,gradeFrame,gradeSet,gradeCss,openGrade,lutGet};
};
