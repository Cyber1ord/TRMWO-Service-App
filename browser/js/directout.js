/* Revival Studio: direct output of the picture to each screen
 * Loaded before the app (see index.html). The app calls TRMWO_directout() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_directout=function(X){
const store=X.store,OUTS=X.OUTS,outWin=X.outWin,outScale=X.outScale,streams=X.streams,OUT_FPS=X.OUT_FPS,OUT_SIZES=X.OUT_SIZES,OUT_FITS=X.OUT_FITS,OUT_DEF_SRC=X.OUT_DEF_SRC,outCfg=X.outCfg;
const ocfg=(...a)=>X.ocfg(...a),$=X.$,outSource=(...a)=>X.outSource(...a),$$=(...a)=>X.$$(...a),outSrc=(...a)=>X.outSrc(...a),toast=(...a)=>X.toast(...a),screenKey=(...a)=>X.screenKey(...a),screenName=(...a)=>X.screenName(...a),findScreens=(...a)=>X.findScreens(...a),setCls=(...a)=>X.setCls(...a),renderScreens=(...a)=>X.renderScreens(...a),srcCanvas=(...a)=>X.srcCanvas(...a),fillScreenSelects=(...a)=>X.fillScreenSelects(...a);
/* ---------- direct output: the picture is copied graphics card to graphics card into each output window's own canvas,
   instead of going through a video stream (which reads every frame back to the processor). Lower load, no delay, no dropped frames. ---------- */
const DIRECT=new Set();   // {w,kind,ctx,last}
const outDirectOn=()=>store.get("outDirect",true);
function outConnect(w,kind){
  for(const d of DIRECT)if(d.w===w)DIRECT.delete(d);
  const v=w.document.getElementById("v"),cv=w.document.getElementById("c");
  if(outDirectOn()&&cv&&cv.getContext){
    try{v.pause();v.srcObject=null;v.hidden=true;}catch{}cv.hidden=false;
    const ctx=cv.getContext("2d",{alpha:false});
    if(ctx){DIRECT.add({w,kind,cv,ctx,last:0});return;}
  }
  cv&&(cv.hidden=true);v.hidden=false;v.srcObject=outStream(kind);v.play().catch(()=>{});
}
function drawDirectOutputs(){
  if(!DIRECT.size)return;const t=performance.now();
  for(const d of DIRECT){
    if(!d.w||d.w.closed){DIRECT.delete(d);continue;}
    const c=ocfg(d.kind);if(t-d.last<1000/c.fps-3)continue;d.last=t;
    const src=OUTS[d.kind].canvas();if(!src||!src.width)continue;
    const [w,h]=c.size==="src"?[src.width,src.height]:c.size.split("x").map(Number);
    if(d.cv.width!==w||d.cv.height!==h){d.cv.width=w;d.cv.height=h;}
    try{d.ctx.drawImage(src,0,0,w,h);}catch(e){DIRECT.delete(d);try{outConnect(d.w,d.kind);}catch{}}
  }
}
$("#outDirect").checked=outDirectOn();$("#outDirect").onchange=e=>{store.set("outDirect",e.target.checked);for(const k of Object.keys(OUTS))if(outWin[k]&&!outWin[k].closed)outConnect(outWin[k],k);ALLW.forEach(w=>{if(w&&!w.closed)outConnect(w,"program");});};
// called from the render loop: copy the app's picture into any resized outputs
function drawOutScales(){for(const [k,sc] of Object.entries(outScale)){if(outWin[k]&&!outWin[k].closed)sc.ctx.drawImage(sc.src,0,0,sc.canvas.width,sc.canvas.height);}}
function outStream(kind){
  const c=ocfg(kind),old=streams[kind];
  if(old&&old!==X._pgmStream())old.getTracks().forEach(t=>t.stop());
  streams[kind]=outSource(kind).captureStream(c.fps);return streams[kind];
}
function renderOutCfg(){
  $$(".outcfg[data-out]").forEach(box=>{
    const k=box.dataset.out,c=ocfg(k);
    box.innerHTML=`<label class="osrc">Shows<select class="inp" data-f="src">${outSrcOptions(k)}</select></label>
      <label class="check otag"${outSrc(k)==="pvw"?"":" hidden"}><input type="checkbox" data-f="tag"${c.tag!==false?" checked":""}> PREVIEW label on this screen</label>
      <label>Frame rate<select class="inp" data-f="fps">${OUT_FPS.map(f=>`<option value="${f}">${f} fps</option>`).join("")}</select></label>
      <label>Output size<select class="inp" data-f="size">${Object.entries(OUT_SIZES).map(([v,t])=>`<option value="${v}">${t}</option>`).join("")}</select></label>
      <label>Picture<select class="inp" data-f="fit">${Object.entries(OUT_FITS).map(([v,t])=>`<option value="${v}">${t}</option>`).join("")}</select></label>`;
    box.querySelectorAll("select").forEach(sel=>{sel.value=sel.dataset.f==="src"?outSrc(k):String(c[sel.dataset.f]);if(sel.dataset.f==="src"&&sel.value!==outSrc(k))sel.value=OUT_DEF_SRC[k]||"pgm";
      sel.onchange=()=>{c[sel.dataset.f]=sel.dataset.f==="fps"?+sel.value:sel.value;store.set("outCfg",outCfg);
        if(sel.dataset.f==="src"){box.querySelector(".otag").hidden=sel.value!=="pvw";const name=sel.selectedOptions[0].textContent;const w=outWin[k];if(w&&!w.closed){outConnect(w,k);toast(`${OUTS[k].name} now shows: ${name}`,2500);}else toast(`${OUTS[k].name} will show: ${name}`,2000);return;}
        outApply(k);};});
    const tg=box.querySelector('[data-f="tag"]');tg.onchange=()=>{c.tag=tg.checked;store.set("outCfg",outCfg);};
  });
  OUTCFG_SIG=outSrcSig();
}
// the pictures an output can show
function outSrcOptions(k){
  const o=[["pgm","Program (what goes to the stream)"],["pvw","Preview (the next shot – not for the congregation)"],["proj","Projector (verses, lyrics, points)"],["stage","Stage timer"],["stat","System status board"]];
  X.inputs().filter(i=>i.type!=="audio"&&i.type!=="audioin").forEach((i,n)=>{o.push(["in:"+i.id,`Input ${X.inputs().indexOf(i)+1}: ${i.name} (clean)`]);o.push(["inx:"+i.id,`Input ${X.inputs().indexOf(i)+1}: ${i.name} + overlays`]);});
  const cur=outSrc(k);if(!o.some(x=>x[0]===cur))o.push([cur,"(an input that was closed)"]);
  return o.map(([v,l])=>`<option value="${v}">${l.replace(/[<&]/g,"")}</option>`).join("");
}
let OUTCFG_SIG="";const outSrcSig=()=>X.inputs().map(i=>i.id+":"+i.name).join("|");
setInterval(()=>{if(!$("#drawer").hidden&&X.drawerKey()==="outputs"&&outSrcSig()!==OUTCFG_SIG)renderOutCfg();},1500);
// change the settings of an open output without closing it
function outApply(kind){
  const w=outWin[kind];if(!w||w.closed)return;
  try{const fit=ocfg(kind).fit;w.document.getElementById("v").style.objectFit=fit;w.document.getElementById("c").style.objectFit=fit;outConnect(w,kind);}catch(e){console.warn(e);}
  toast(`${OUTS[kind].name} output updated.`,1500);
}
function openOutput(kind){
  const o=OUTS[kind],canvas=o.canvas();
  if(!canvas.captureStream){toast("This browser can't open output windows. Use Chrome or Edge.");return;}
  if(outWin[kind]&&!outWin[kind].closed){outWin[kind].close();outWin[kind]=null;outStatus();return;}   // the button closes an open output
  const idx=$(o.sel).value,scr=idx!==""?X.screenList()[+idx]:null;
  store.set("outScr:"+kind,scr?screenKey(scr):"");
  const w=outWindow(kind,scr,"trmwo-"+kind+(scr&&scr.id?"@"+scr.id:""));if(!w){toast("Pop-up blocked. Allow pop-ups for this page, then try again.");return;}
  outWin[kind]=w;outWin[kind+"Scr"]=scr?screenName(scr,+idx):"a window";outStatus();
  toast(`${o.name} opened${scr?" on "+screenName(scr,+idx):""}.`,4000);
}
// one output window showing an output, placed on a screen (or a plain window when no screen is given)
function outWindow(kind,scr,name){
  const o=OUTS[kind];
  const feat=scr?`popup,left=${scr.availLeft},top=${scr.availTop},width=${scr.availWidth},height=${scr.availHeight}`:"popup,width=960,height=540";
  const w=window.open("",name,feat);
  if(!w)return null;
  try{if(scr){w.moveTo(scr.availLeft,scr.availTop);w.resizeTo(scr.availWidth,scr.availHeight);}}catch{}
  const c=ocfg(kind),T=scr?{l:scr.left,t:scr.top,w:scr.width,h:scr.height}:null;
  w.document.open();
  w.document.write(`<!doctype html><title>${o.name} · TRMWO</title><style>html,body{margin:0;height:100%;background:#000;overflow:hidden;cursor:none}video,canvas{width:100%;height:100%;object-fit:${c.fit};display:block}canvas{position:fixed;inset:0}.h{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);color:#fff;background:#000c;border:1px solid #fff4;font:600 20px system-ui;padding:14px 22px;border-radius:10px;cursor:pointer;transition:opacity .5s;text-align:center}.h small{display:block;font-weight:400;font-size:14px;opacity:.75;margin-top:4px}</style><video id="v" autoplay muted playsinline></video><canvas id="c" width="16" height="9" hidden></canvas><div class="h" id="h" hidden></div><script>
const h=document.getElementById("h"),T=${JSON.stringify(T)};
// full screen on the screen chosen in Outputs, even if the window opened somewhere else
async function fs(){if(document.fullscreenElement)return;let opt={};
  try{if(T&&window.getScreenDetails){const d=await getScreenDetails();const s=d.screens.find(x=>x.left===T.l&&x.top===T.t)||d.screens.find(x=>x.width===T.w&&x.height===T.h&&!x.isPrimary);if(s)opt={screen:s};}}catch(e){}
  document.documentElement.requestFullscreen(opt).catch(()=>document.documentElement.requestFullscreen().catch(()=>{}));}
document.addEventListener("click",fs);document.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" ")fs();});
document.addEventListener("dblclick",()=>{if(document.fullscreenElement)document.exitFullscreen();});
document.addEventListener("fullscreenchange",()=>{h.style.opacity=document.fullscreenElement?0:1;});
setTimeout(()=>{if(document.fullscreenElement)h.style.opacity=0;},100);
<\/script>`);
  w.document.close();
  outConnect(w,kind);
  // some systems open the window on the main screen: move it again once it exists
  if(scr)setTimeout(()=>{try{if(Math.abs(w.screenX-scr.availLeft)>40||Math.abs(w.screenY-scr.availTop)>40){w.moveTo(scr.availLeft,scr.availTop);w.resizeTo(scr.availWidth,scr.availHeight);}}catch{}},400);
  return w;
}
/* the program on every other connected screen at once (the screen the app is on stays free); press again to close them */
const ALLW=[];
async function programAllScreens(){
  const open=ALLW.filter(w=>w&&!w.closed);
  if(open.length){open.forEach(w=>{try{w.close();}catch{}});ALLW.length=0;allUi();toast("The program is off the other screens.",2500);return;}
  if(!("getScreenDetails" in window)){toast("This browser can't reach the other screens by itself. Use Edge or Chrome, or open the program from Outputs and drag it across.",6000);return;}
  await findScreens(true);   // always a fresh list: screens plugged in since the app started are included
  if(!X.screenList().length){toast("No screens found. Allow window management when the browser asks, then press again.",5000);return;}
  const cx=window.screenX+window.outerWidth/2,cy=window.screenY+window.outerHeight/2;
  const others=X.screenList().filter(sc=>"app" in sc?!sc.app:!(cx>=sc.left&&cx<sc.left+sc.width&&cy>=sc.top&&cy<sc.top+sc.height));
  if(!others.length){toast("Only this screen is connected. Connect the projector or TV and set Windows/Mac to Extend (not Duplicate).",6000);return;}
  let n=0;others.forEach((sc,i)=>{const w=outWindow("program",sc,"trmwo-all-"+i+(sc.id?"@"+sc.id:""));if(w){ALLW.push(w);n++;}});
  allUi();toast(n?`Program is on ${n} screen${n>1?"s":""}.`:"Pop-ups are blocked. Allow pop-ups for this app, then press again.",5000);
}
function allUi(){const b=$("#btnAllScreens");if(!b)return;const n=ALLW.filter(w=>w&&!w.closed).length;b.classList.toggle("onair",n>0);b.innerHTML=n?`⛶ Off all screens <kbd>${n}</kbd>`:"⛶ All screens";b.title=n?`The program is on ${n} other screen${n>1?"s":""}: click to take it off`:"Show the program on every other connected screen (projectors, TVs) at once";
  const v=$("#vxAll");if(v){v.innerHTML=n?`⛶ Off all screens<small>${n} screen${n>1?"s":""}</small>`:"⛶ All screens";v.title=b.title;v.classList.toggle("onair",n>0);}}
setInterval(allUi,2000);
function outStatus(){
  {const open=outWin.stage&&!outWin.stage.closed,b=$("#btnStageOut");if(b){setCls(b,"onair",!!open);b.setAttribute("aria-pressed",String(!!open));b.title=open?`Timer is showing on ${outWin.stageScr}. Click to close it (K).`:"Show the timer on its own screen, as set in Outputs (K)";}}
  for(const [k,o] of Object.entries(OUTS)){
    const open=outWin[k]&&!outWin[k].closed,st=$(o.st),b=$(o.btn);
    {const tx=open?`Open on ${outWin[k+"Scr"]}`:"Closed";if(st.textContent!==tx)st.textContent=tx;if(st.classList.contains("on")!==!!open)st.classList.toggle("on",!!open);}
    {const tx=open?"Close":"Open";if(b.textContent!==tx)b.textContent=tx;if(b.classList.contains("primary")!==!open)b.classList.toggle("primary",!open);}
  }
  try{renderScreens();}catch{}
}
setInterval(outStatus,1500);
/* extra screen outputs, as many as needed */
let XOUTS=store.get("xOuts",[]).filter(x=>!x.auto);const saveX=()=>store.set("xOuts",XOUTS.filter(x=>!x.auto));   // outputs made from an input's "Send out" menu are not kept for the next start
function xoutMount(x){
  const k=x.k,id=k[0].toUpperCase()+k.slice(1);
  OUTS[k]={name:x.name,canvas:()=>srcCanvas(outSrc(k)),sel:"#outScr"+id,btn:"#btnOut"+id,st:"#ost"+id};
  const row=document.createElement("div");row.className="outrow xout";row.dataset.k=k;row.hidden=!!x.auto;
  row.innerHTML=`<div><input class="inp xoname" aria-label="Output name"><span class="hint">Pick what it shows below</span></div><select class="inp" id="outScr${id}" aria-label="Screen for this output"></select><button class="btn primary sm" id="btnOut${id}">Open</button><span class="ost" id="ost${id}"></span><button class="btn sm xorm" type="button" title="Remove this output">Remove</button><div class="outcfg" data-out="${k}"></div>`;
  const nm=row.querySelector(".xoname");nm.value=x.name;nm.oninput=()=>{x.name=nm.value.trim()||"Screen output";OUTS[k].name=x.name;saveX();};
  row.querySelector("#btnOut"+id).onclick=()=>openOutput(k);
  row.querySelector(".xorm").onclick=e=>{const b=e.target;if(outWin[k]&&!outWin[k].closed){toast("Close this output first.",2000);return;}
    if(!b.dataset.sure){b.dataset.sure=1;b.textContent="Sure?";b.classList.add("red");setTimeout(()=>{delete b.dataset.sure;b.textContent="Remove";b.classList.remove("red");},3000);return;}
    XOUTS=XOUTS.filter(y=>y.k!==k);saveX();delete OUTS[k];delete outCfg[k];store.set("outCfg",outCfg);row.remove();};
  $("#xOuts").appendChild(row);
}
XOUTS.forEach(xoutMount);
$("#btnAddOut").onclick=()=>{const n=1+XOUTS.reduce((m,x)=>Math.max(m,+x.k.slice(1)||0),0),x={k:"x"+n,name:"Screen output "+(3+XOUTS.length+1)};
  XOUTS.push(x);saveX();ocfg(x.k).src="pgm";store.set("outCfg",outCfg);xoutMount(x);fillScreenSelects();renderOutCfg();outStatus();
  const el=$(`.xout[data-k="${x.k}"] .xoname`);el.focus();el.select();};
$("#btnOutProgram").onclick=()=>openOutput("program");$("#btnOutProjector").onclick=()=>openOutput("projector");$("#btnOutStage").onclick=()=>openOutput("stage");$("#btnOutStatus").onclick=()=>openOutput("status");


/* ---------- one input to a screen (HDMI): the "Send out" menu on each input uses a hidden screen output of its own ---------- */
const inScrKey=id=>{const x=XOUTS.find(y=>y.inId===id);return x?x.k:null;};
const inScrOn=id=>{const k=inScrKey(id);return !!(k&&outWin[k]&&!outWin[k].closed);};
function inScrOff(id){const k=inScrKey(id);if(!k)return;
  if(outWin[k]&&!outWin[k].closed)openOutput(k);
  XOUTS=XOUTS.filter(y=>y.k!==k);delete OUTS[k];delete outCfg[k];store.set("outCfg",outCfg);const row=document.querySelector(`.xout[data-k="${k}"]`);if(row)row.remove();outStatus();}
function inScrSet(id,idx){
  const inp=X.inputs().find(i=>i.id===id);if(!inp)return;
  let k=inScrKey(id);
  if(k&&outWin[k]&&!outWin[k].closed)openOutput(k);   // the button closes an open output: moves it to the new screen below
  if(!k){const n=1+XOUTS.reduce((m,x)=>Math.max(m,+x.k.slice(1)||0),0);k="x"+n;const x={k,name:inp.name,inId:id,auto:true};XOUTS.push(x);ocfg(k).src="in:"+id;saveX();xoutMount(x);fillScreenSelects();}
  OUTS[k].name=inp.name;ocfg(k).src="in:"+id;
  const sel=$(OUTS[k].sel);if(sel)sel.value=String(idx);
  openOutput(k);outStatus();
}
return {drawDirectOutputs,drawOutScales,renderOutCfg,openOutput,ALLW,programAllScreens,outStatus,inScrOn,inScrSet,inScrOff};
};
