/* Revival Studio: starting the stream helper
 * Loaded before the app (see index.html). The app calls TRMWO_helperstart() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_helperstart=function(X){
const store=X.store;
const helperHttp=(...a)=>X.helperHttp(...a),$=X.$,toast=(...a)=>X.toast(...a),findScreens=(...a)=>X.findScreens(...a),listMics=(...a)=>X.listMics(...a),hpList=(...a)=>X.hpList(...a),openDrawer=(...a)=>X.openDrawer(...a),checkHelper=(...a)=>X.checkHelper(...a),closeDrawer=(...a)=>X.closeDrawer(...a),$$=(...a)=>X.$$(...a),fmtTime=(...a)=>X.fmtTime(...a),now=(...a)=>X.now(...a),renderStats=(...a)=>X.renderStats(...a);
/* ---------- the helper: start it with one click when it isn't running, and let it start with the computer ---------- */
const HLP={up:null,tries:0,asked:false};
async function helperUp(){for(const base of ["",helperHttp()]){try{const ctl=new AbortController();setTimeout(()=>ctl.abort(),2000);const r=await fetch(base+"/health",{cache:"no-store",signal:ctl.signal});if(r.ok){const j=await r.json();if(j&&j.app==="trmwo")return j;}}catch{}}return null;}
function helperBar(show){
  let el=$("#helperBar");
  if(!show){if(el){el.remove();toast("The helper is running. Streaming and recording are ready.",3000);}return;}
  if(el)return;
  el=document.createElement("div");el.id="helperBar";el.className="issuebar helperbar";el.setAttribute("role","alert");
  el.innerHTML=`<b>⚠ The TRMWO helper isn't running</b> <span>Streaming, recording and saving need it.</span> <button class="btn sm primary" type="button" data-a="start">Start helper</button> <button class="btn sm" type="button" data-a="how">How?</button> <button class="btn sm" type="button" data-a="x" aria-label="Hide">✕</button>`;
  el.querySelector('[data-a="start"]').onclick=startHelper;
  el.querySelector('[data-a="how"]').onclick=()=>toast(navigator.platform.startsWith("Mac")?"Open Revival Studio from Applications (or run “Start TRMWO (Mac).command” from the browser version). Tip: in the app, Stream settings → “Start the helper with the computer”.":"Open Revival Studio from the Start menu, or double-click “Start TRMWO (Windows).bat”. The installer can start the helper with Windows, so this never happens again.",9000);
  el.querySelector('[data-a="x"]').onclick=()=>el.remove();
  document.body.appendChild(el);
}
function startHelper(){
  // trmwo:// is registered by the installed app; the browser asks once whether to open it (tick “Always allow”)
  const f=document.createElement("iframe");f.style.display="none";f.src="trmwo://start";document.body.appendChild(f);setTimeout(()=>f.remove(),3000);
  toast("Starting the helper… If the browser asks, choose Open (and tick “Always allow”).",5000);HLP.tries=0;
}
async function helperWatch(){
  const j=await helperUp();const up=!!j;
  if(up!==HLP.up){HLP.up=up;if(up){helperBar(false);if(j.autostart!=null)$("#hlpAuto")&&($("#hlpAuto").checked=!!j.autostart);}else if(location.protocol!=="file:"||store.get("expectHelper",false))helperBar(true);}
  if(up)store.set("expectHelper",true);
}
setTimeout(helperWatch,2500);setInterval(helperWatch,4000);
/* in a normal browser the app can't approve itself: one button asks for everything it needs, once */
async function permState(){const o={};for(const n of ["camera","microphone","window-management"]){try{o[n]=(await navigator.permissions.query({name:n})).state;}catch{o[n]="n/a";}}return o;}
async function askAllPermissions(){
  const got=[];
  try{const st=await navigator.mediaDevices.getUserMedia({audio:true,video:true});st.getTracks().forEach(t=>t.stop());got.push("camera and microphone");}catch{try{const st=await navigator.mediaDevices.getUserMedia({audio:true});st.getTracks().forEach(t=>t.stop());got.push("microphone");}catch{}}
  if("getScreenDetails" in window){try{await findScreens(true);got.push("screens");}catch{}}
  try{const w=window.open("about:blank","trmwo-poptest","popup,width=10,height=10");if(w){w.close();got.push("pop-ups");}else toast("Pop-ups are blocked: click the icon at the right of the address bar and choose “Always allow pop-ups” for this app.",8000);}catch{}
  listMics&&listMics();hpList&&hpList();
  const el=$("#permBar");el&&el.remove();store.set("permAsked",true);
  if(got.length)toast("Allowed: "+got.join(", ")+".",3500);
}
setTimeout(async()=>{
  if(store.get("permAsked",false))return;
  const st=await permState(),need=Object.values(st).some(v=>v==="prompt");if(!need)return;
  try{const h=await (await fetch("/health",{cache:"no-store"})).json();if(h&&h.desktop)return;}catch{}   // the installed app approves these by itself
  const el=document.createElement("div");el.id="permBar";el.className="issuebar";el.setAttribute("role","alert");
  el.innerHTML=`<b>One-time setup</b> <span>Let the app use the camera, microphone, all screens and pop-ups (for output windows).</span> <button class="btn sm primary" type="button">Allow all</button> <button class="btn sm" type="button" aria-label="Later">Later</button>`;
  const [a,l]=el.querySelectorAll("button");a.onclick=askAllPermissions;l.onclick=()=>{el.remove();store.set("permAsked",true);};
  document.body.appendChild(el);
},6000);
async function autostartUi(){const el=$("#hlpAuto");if(!el)return;try{const j=await (await fetch(helperHttp()+"/autostart",{cache:"no-store"})).json();el.checked=!!j.on;el.disabled=!j.supported;}catch{el.disabled=true;}}
$("#hlpAuto")&&$("#hlpAuto").addEventListener("change",async e=>{try{const j=await (await fetch(helperHttp()+"/autostart?on="+(e.target.checked?1:0),{method:"POST",headers:{"x-trmwo":"autostart"}})).json();e.target.checked=!!j.on;toast(j.on?"The helper will start with the computer, in the background.":"The helper won't start with the computer.",3000);}catch{toast("The helper isn't running, so this can't be changed now.",3000);autostartUi();}});
function streamOpen(){return X.drawerKey()==="stream"&&!$("#drawer").hidden;}
function openStreamDlg(tab){openDrawer("stream");if(tab)$(`[data-drawer="stream"] .subtabs [data-ov="${tab}"]`)?.click();}
async function engineUi(){try{const h=await (await fetch(helperHttp()+"/health",{cache:"no-store"})).json(),L=h.lgpl||{},o=$('#streamEng option[value="lgpl"]');
  o.disabled=!L.available;o.textContent=L.available?`LGPL ffmpeg (${L.openh264?"OpenH264":""}${L.openh264&&L.videotoolbox?" · ":""}${L.videotoolbox?"Apple encoder":""}${!L.openh264&&!L.videotoolbox?"graphics card only":""})`:"LGPL ffmpeg (not included in this copy)";
  if(!L.available&&$("#streamEng").value==="lgpl")$("#streamEng").value="std";}catch{}}
let helperT;$("#relayUrl").addEventListener("input",()=>{clearTimeout(helperT);helperT=setTimeout(checkHelper,500);});
$("#btnStreamSet").onclick=()=>streamOpen()?closeDrawer():openStreamDlg();
$$("[data-reveal]").forEach(b=>b.onclick=()=>{const i=$("#"+b.dataset.reveal);if(i&&i._kv&&window.TRMWO_KV)return window.TRMWO_KV.kvReveal(i,b);i.type=i.type==="password"?"text":"password";b.textContent=i.type==="password"?"Show":"Hide";});
setInterval(()=>{
  if(X.live().state==="live"){const aq=Object.values(X.live().aq||{}).sort((x,y)=>x.h-y.h)[0],lp=$("#livePill"),txt="LIVE "+fmtTime((now()-X.live().start)/1000)+(aq?" · REDUCED "+aq.h+"p":"");
    if(lp.textContent!==txt)lp.textContent=txt;const cls="pill "+(aq?"warn":"live");if(lp.className!==cls)lp.className=cls;   // amber while a destination is lowered by the automatic quality
    X.live().tick=(X.live().tick||0)+1;if(X.live().tick%4===0){X.live().kbps=Math.round(X.live().bytes*8/1000/2);X.live().bytes=0;}
    if(X.live().ws&&X.live().ws.bufferedAmount>6e6){X.live().warn="The internet upload is too slow for this quality. Choose a lower quality next time.";renderStats();$("#livePill").classList.add("warn");}}
},500);
window.addEventListener("beforeunload",e=>{if(X.live().state==="live"||X.rec().mr){e.preventDefault();e.returnValue="";}});
return {autostartUi,streamOpen,openStreamDlg,engineUi};
};
