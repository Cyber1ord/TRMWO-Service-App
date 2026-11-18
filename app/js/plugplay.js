/* Revival Studio: plug and play for cameras, capture cards and sound devices (USB and HDMI on this computer)
 * Loaded before the app (see index.html). The app calls TRMWO_plugplay() once.
 * When a new camera, capture card or sound device is plugged in, a card asks "Add it?" (or it is added straight away when
 * "Always add" was chosen). A capture card's own sound (same device) comes with it. Nothing is ever put on Program by itself:
 * a new input waits in Inputs like any other.
 * A device that belongs to an input already (a camera or sound input that dropped out and came back) is not offered: those
 * reconnect by themselves into their own input. Settings: Find → Plug and play. */
window.TRMWO_plugplay=function(X){
const store=X.store,$=X.$;
const C={on:store.get("ppOn",true)!==false,autoCam:!!store.get("ppAutoCam",false),autoSnd:!!store.get("ppAutoSnd",false)};
const PSEUDO=new Set(["default","communications"]);
const clean=l=>String(l||"").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i,"").replace(/^(Default|Communications) - /,"").trim();
const key=d=>d.kind+"|"+(d.deviceId||d.label);
const never=()=>store.get("ppNever",[]);
let known=null,count={video:0,audio:0},queue=[],showing=null,t=0;
async function devices(){try{return (await navigator.mediaDevices.enumerateDevices()).filter(d=>(d.kind==="videoinput"||d.kind==="audioinput")&&!PSEUDO.has(d.deviceId));}catch{return [];}}
/* is this device already used by an input? (then it is not new: it reconnects by itself) */
function used(d){const L=clean(d.label);for(const i of X.inputs()){
    if(d.kind==="videoinput"&&i.type==="camera"&&(i.deviceId===d.deviceId||(L&&clean(i.name)===L.slice(0,28))))return true;
    if(d.kind==="audioinput"&&((i.type==="audioin"&&(i.devId===d.deviceId||(L&&clean(i.devLabel)===L)))||(i.type==="camera"&&i.groupId&&i.groupId===d.groupId)))return true;}
  const mic=X.micDev&&X.micDev();if(d.kind==="audioinput"&&mic&&(mic===d.deviceId))return true;
  return false;}
async function start(){const ds=await devices();known=new Set(ds.map(key));count={video:ds.filter(d=>d.kind==="videoinput").length,audio:ds.filter(d=>d.kind==="audioinput").length};}
async function changed(){if(!known){await start();return;}
  const ds=await devices(),fresh=ds.filter(d=>!known.has(key(d)));
  const nv=ds.filter(d=>d.kind==="videoinput").length,na=ds.filter(d=>d.kind==="audioinput").length;
  const blind=ds.length&&ds.every(d=>!d.deviceId);   // no camera permission yet: devices have no names or ids, only how many there are
  known=new Set(ds.map(key));const grewV=nv>count.video;count={video:nv,audio:na};
  if(!C.on)return;
  if(blind){if(grewV)offer({kind:"blind"});return;}
  const vids=fresh.filter(d=>d.kind==="videoinput"&&!used(d)&&!never().includes(clean(d.label)));
  const sounds=fresh.filter(d=>d.kind==="audioinput"&&!used(d)&&!never().includes(clean(d.label)));
  for(const v of vids){const snd=v.groupId?ds.find(a=>a.kind==="audioinput"&&a.groupId===v.groupId):null;   // a capture card's own sound
    offer({kind:"cam",dev:v,snd});}
  for(const a of sounds){if(vids.some(v=>v.groupId&&v.groupId===a.groupId))continue;offer({kind:"snd",dev:a});}}
try{navigator.mediaDevices.addEventListener("devicechange",()=>{clearTimeout(t);t=setTimeout(changed,1200);});}catch{}   // devices arrive in bursts: wait for them all
setTimeout(start,1500);
/* ---------- adding ---------- */
async function addCam(o){const [w,h]=(($("#camRes")||{}).value||"1920x1080").split("x").map(Number);
  const r=await X.camOpen(o.dev,w,h,"normal");
  if(o.snd&&r.inp&&r.inp.akey&&o.withSound!==false){try{await X.camAudioSet(r.inp,true);}catch{}}
  return r.inp;}
async function add(o){try{
    if(o.kind==="cam"){const inp=await addCam(o);X.toast(`Added: ${inp.name}${o.snd&&o.withSound!==false?" with its sound":""}. It is in Inputs; put it on Preview when you need it.`,5000);X.logEv("Plug and play: added "+inp.name,"info");X.flash&&X.flash(inp);}
    else if(o.kind==="snd"){const inp=await X.addAudioInput(o.dev.deviceId,clean(o.dev.label));X.toast(`Added the sound input: ${inp.name}. It is in the Audio panel, starting at its normal level.`,5000);X.logEv("Plug and play: added sound input "+inp.name,"info");}}
  catch(e){X.toast(`Couldn't open ${clean(o.dev&&o.dev.label)||"the new device"}. It may be in use by another app, or need a moment: try Add camera.`,6000);}}
/* ---------- the card ---------- */
function offer(o){if(o.kind==="cam"&&C.autoCam){add(o);return;}if(o.kind==="snd"&&C.autoSnd){add(o);return;}
  if(queue.some(q=>q.dev&&o.dev&&key(q.dev)===key(o.dev))||(showing&&showing.dev&&o.dev&&key(showing.dev)===key(o.dev)))return;
  queue.push(o);if(!showing)next();}
function css(){if($("#ppCss"))return;const s=document.createElement("style");s.id="ppCss";s.textContent=
  "#ppCard{position:fixed;right:16px;bottom:16px;z-index:9001;width:min(380px,calc(100vw - 32px));background:#121821;color:#e6edf5;border:1px solid #2f6a4a;border-radius:12px;padding:14px;box-shadow:0 10px 30px #000a;font:13px system-ui,sans-serif}"+
  "#ppCard b{display:block;font-size:14px;margin-bottom:4px}#ppCard p{margin:0 0 10px;color:#9db4cf}#ppCard .row{display:flex;flex-wrap:wrap;gap:6px}#ppCard label{display:flex;gap:6px;align-items:center;margin:0 0 10px;color:#c9d6e6}"+
  "#ppCard .lnk{background:none;border:0;color:#7f93ab;font:12px system-ui;padding:6px 2px;cursor:pointer;text-decoration:underline}#ppCard[hidden]{display:none}";document.head.appendChild(s);}
function next(){showing=queue.shift()||null;let c=$("#ppCard");if(!showing){if(c)c.hidden=true;return;}css();
  if(!c){c=document.createElement("div");c.id="ppCard";c.setAttribute("role","dialog");c.setAttribute("aria-live","polite");document.body.appendChild(c);}
  const o=showing,name=clean(o.dev&&o.dev.label)||"";
  if(o.kind==="blind")c.innerHTML=`<b>📷 A new camera was plugged in</b><p>Choose it in Add camera (the app has not been allowed to see camera names yet).</p><div class="row"><button class="btn primary sm" id="ppAdd" type="button">Add camera…</button><button class="btn sm" id="ppNo" type="button">Not now</button></div>`;
  else if(o.kind==="cam")c.innerHTML=`<b>📷 New camera plugged in</b><p>${esc(name||"A camera or capture card")}</p>${o.snd?`<label><input type="checkbox" id="ppSnd" checked> With its sound (${esc(clean(o.snd.label)||"from the same device")})</label>`:""}<div class="row"><button class="btn primary sm" id="ppAdd" type="button">Add it</button><button class="btn sm" id="ppAlways" type="button">Always add new cameras</button><button class="btn sm" id="ppNo" type="button">Not now</button><button class="lnk" id="ppNever" type="button">Never this one</button></div>`;
  else c.innerHTML=`<b>🎚 New sound device plugged in</b><p>${esc(name||"A sound input")}</p><div class="row"><button class="btn primary sm" id="ppAdd" type="button">Add it as a sound input</button><button class="btn sm" id="ppAlways" type="button">Always add new sound devices</button><button class="btn sm" id="ppNo" type="button">Not now</button><button class="lnk" id="ppNever" type="button">Never this one</button></div>`;
  c.hidden=false;
  const done=()=>{clearTimeout(c._t);next();};
  c._t=setTimeout(done,45000);   // not answered: it goes away (the device can still be added with Add camera)
  $("#ppAdd").onclick=()=>{if(o.kind==="blind"){X.openAddCam();done();return;}if($("#ppSnd"))o.withSound=$("#ppSnd").checked;done();add(o);};
  $("#ppNo").onclick=done;
  const al=$("#ppAlways");if(al)al.onclick=()=>{if(o.kind==="cam"){C.autoCam=true;store.set("ppAutoCam",true);}else{C.autoSnd=true;store.set("ppAutoSnd",true);}
    if($("#ppSnd"))o.withSound=$("#ppSnd").checked;done();add(o);X.toast("New "+(o.kind==="cam"?"cameras":"sound devices")+" will be added by themselves. Change it in Find → Plug and play.",5000);};
  const nv=$("#ppNever");if(nv)nv.onclick=()=>{const l=never();if(name&&!l.includes(name)){l.push(name);store.set("ppNever",l.slice(-100));}done();};}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
/* ---------- settings ---------- */
function openSettings(){css();let d=$("#dlgPlug");
  if(!d){d=document.createElement("dialog");d.id="dlgPlug";d.style.cssText="width:min(480px,calc(100vw - 24px));background:var(--panel,#151a22);color:var(--fg,#e8ecf2);border:1px solid var(--line-2,#33404f);border-radius:12px;padding:18px";document.body.appendChild(d);
    d.innerHTML=`<h3 style="margin:0 0 6px">Plug and play</h3><div class="hint">For cameras, capture cards and sound devices plugged into this computer (USB and HDMI). A new input is never put on Program by itself.</div>
    <label class="check" style="display:flex;gap:8px;margin:10px 0"><input type="checkbox" id="ppOnC"><span><b>Notice new devices</b> and ask “Add it?”</span></label>
    <label class="check" style="display:flex;gap:8px;margin:10px 0"><input type="checkbox" id="ppAutoC"><span><b>Add new cameras and capture cards by themselves</b> (with their own sound)</span></label>
    <label class="check" style="display:flex;gap:8px;margin:10px 0"><input type="checkbox" id="ppAutoS"><span><b>Add new sound devices by themselves</b> as sound inputs</span></label>
    <div class="hint" id="ppNevH"></div>
    <div class="hint" style="margin-top:8px">Cameras and sound inputs that drop out (a loose cable, a capture card resetting) come back by themselves into the same input, with the same settings.</div>
    <div class="line" style="justify-content:flex-end;gap:8px;margin-top:14px"><button class="btn" id="ppClr" type="button">Forget “never” devices</button><button class="btn primary" id="ppDone" type="button">Done</button></div>`;
    $("#ppOnC").onchange=e=>{C.on=e.target.checked;store.set("ppOn",C.on);};$("#ppAutoC").onchange=e=>{C.autoCam=e.target.checked;store.set("ppAutoCam",C.autoCam);};
    $("#ppAutoS").onchange=e=>{C.autoSnd=e.target.checked;store.set("ppAutoSnd",C.autoSnd);};
    $("#ppClr").onclick=()=>{store.set("ppNever",[]);$("#ppNevH").textContent="";};$("#ppDone").onclick=()=>d.close();}
  $("#ppOnC").checked=C.on;$("#ppAutoC").checked=C.autoCam;$("#ppAutoS").checked=C.autoSnd;
  const nv=never();$("#ppNevH").textContent=nv.length?"Never offered: "+nv.join(", "):"";
  try{d.showModal();}catch{d.show();}}
const api={open:openSettings,changed,C,state:()=>({known:known?known.size:0,queue:queue.length,showing:!!showing})};window.TRMWO_PLUG=api;return api;
};
