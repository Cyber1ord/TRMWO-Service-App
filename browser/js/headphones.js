/* TRMWO Service App: headphone output and the mixer
 * Loaded before the app (see index.html). The app calls TRMWO_headphones() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_headphones=function(X){
const store=X.store,audio=X.audio,strips=X.strips,micSel=X.micSel,FX_PRESETS=X.FX_PRESETS,FX_DEF=X.FX_DEF;
const mxOf=(...a)=>X.mxOf(...a),$=X.$,ensureAudio=(...a)=>X.ensureAudio(...a),toast=(...a)=>X.toast(...a),setTxt=(...a)=>X.setTxt(...a),pureSet=(...a)=>X.pureSet(...a),pureUi=(...a)=>X.pureUi(...a),streamProtectApply=(...a)=>X.streamProtectApply(...a),pi=(...a)=>X.pi(...a),helperHttp=(...a)=>X.helperHttp(...a),camAudioSet=(...a)=>X.camAudioSet(...a),mixCfg=(...a)=>X.mixCfg(...a),mixToggleMute=(...a)=>X.mixToggleMute(...a),balTxt=(...a)=>X.balTxt(...a),mixSet=(...a)=>X.mixSet(...a),mixSave=(...a)=>X.mixSave(...a),sndToggle=(...a)=>X.sndToggle(...a),fxActive=(...a)=>X.fxActive(...a),fxOf=(...a)=>X.fxOf(...a),mxCustom=(...a)=>X.mxCustom(...a),openMx=(...a)=>X.openMx(...a),rstBtn=(...a)=>X.rstBtn(...a),applyMaster=(...a)=>X.applyMaster(...a),applyStrip=(...a)=>X.applyStrip(...a),mxApply=(...a)=>X.mxApply(...a),stOf=(...a)=>X.stOf(...a),renderInputs=(...a)=>X.renderInputs(...a),fxSet=(...a)=>X.fxSet(...a),decorateResets=(...a)=>X.decorateResets(...a);
/* ---------- headphone output: its own sound device, fed by the Headphones rows of every Channel Matrix ---------- */
const HP={on:store.get("hpOn",!!store.get("hpDev","")),el:null,dev:store.get("hpDev",""),label:store.get("hpLabel",""),vol:store.get("hpVol",80),missing:false,lvl:-90};
function hpInit(ctx){
  audio.hp=ctx.createGain();audio.hpOut=ctx.createGain();audio.hp.connect(audio.hpOut);
  audio.hpMaster=ctx.createGain();audio.hpMaster.gain.value=0;audio.mOut.connect(audio.hpMaster);audio.hpMaster.connect(audio.hpOut);
  audio.hpAn=ctx.createAnalyser();audio.hpAn.fftSize=1024;audio.hpOut.connect(audio.hpAn);
  audio.hpDest=ctx.createMediaStreamDestination();audio.hpOut.connect(audio.hpDest);
  HP.el=new Audio();HP.el.srcObject=audio.hpDest.stream;HP.el.autoplay=false;
  hpVolApply();hpStart();
}
// nothing ticked for headphones anywhere → the headphones hear the full master mix, so a headset is never silent by mistake
function hpFallback(){if(!audio.hpMaster)return;let any=false;for(const st of [...strips.values(),...(audio.mst?[audio.mst]:[])]){const m=mxOf(st.key);if(m[2].some(Boolean)||m[3].some(Boolean)){any=true;break;}}
  audio.hpMaster.gain.setTargetAtTime(any||SOLO.size?0:1,audio.ctx.currentTime,.05);HP.fromMaster=!any&&!SOLO.size;hpStatus();}
/* Solo (PFL): hear only the chosen input(s) in the headphones. It taps the sound before the fader, so a muted or quiet input can still be
   checked, and nothing that goes to the stream, the recording or the screens is touched. */
const SOLO=new Set();
function soloNode(st){if(!st||!audio.hpOut)return null;if(!st.solo){st.solo=audio.ctx.createGain();st.solo.gain.value=0;try{st.pan.connect(st.solo);st.solo.connect(audio.hpOut);}catch{}}return st.solo;}
function soloApply(){
  if(!audio.ctx||!audio.hp)return;const t=audio.ctx.currentTime;
  for(const st of strips.values()){const n=soloNode(st);if(n)n.gain.setTargetAtTime(SOLO.has(st.key)?1:0,t,.03);}
  audio.hp.gain.setTargetAtTime(SOLO.size?0:1,t,.03);hpFallback();soloRefresh();
}
function soloRefresh(){for(const b of document.querySelectorAll("[data-solo-k],.tile .so")){const k=b.dataset.soloK||b.dataset.k,on=SOLO.has(k);b.classList.toggle("on",on);b.setAttribute("aria-pressed",String(on));}
  const h=$("#hpTop");if(h)h.classList.toggle("solo",SOLO.size>0);}
function soloToggle(key){
  ensureAudio();if(!strips.has(key)){toast("That input has no sound to solo.",1800);return;}
  if(SOLO.has(key))SOLO.delete(key);else SOLO.add(key);
  if(SOLO.size&&!HP.on){$("#hpTop").click();}
  soloApply();toast(SOLO.size?"Solo: headphones hear only "+[...SOLO].map(k=>strips.get(k)?.name||k).join(", ")+".":"Solo off: headphones are back to normal.",2200);
}
function soloClear(){if(!SOLO.size)return;SOLO.clear();soloApply();}
function hpVolApply(){if(audio.hpOut)audio.hpOut.gain.setTargetAtTime(HP.vol/100,audio.ctx.currentTime,.03);setTxt($("#hpVolV"),HP.vol+"%");}
async function hpStart(){
  if(!HP.el)return;
  if(!HP.dev||!HP.on){HP.el.pause();hpStatus();return;}
  if(typeof HP.el.setSinkId!=="function"){HP.el.pause();hpStatus("This browser can't choose a separate headphone device. Use Edge or Chrome.");return;}
  try{await HP.el.setSinkId(HP.dev==="default"?"":HP.dev);HP.missing=false;await HP.el.play();hpStatus();}
  catch(e){HP.el.pause();HP.missing=true;hpStatus("The headphone device isn't available. Plug it in or choose another.");}
}
let outDevs=[];
async function hpList(){
  try{const devs=await navigator.mediaDevices.enumerateDevices();outDevs=devs.filter(d=>d.kind==="audiooutput");}catch{outDevs=[];}
  const sel=$("#hpDev");if(!sel)return;
  sel.innerHTML='<option value="">Headphones: off</option>'+outDevs.filter(d=>d.deviceId!=="communications").map((d,i)=>`<option value="${d.deviceId}">${(d.deviceId==="default"?"Computer default: ":"")+(d.label||"Sound output "+(i+1)).replace(/[<&]/g,"")}</option>`).join("");
  if(HP.dev&&HP.dev!=="default"){
    const d=outDevs.find(d=>d.deviceId===HP.dev)||(HP.label&&outDevs.find(d=>d.label===HP.label));
    if(d){if(d.deviceId!==HP.dev){HP.dev=d.deviceId;store.set("hpDev",HP.dev);}if(HP.missing){HP.missing=false;toast("Headphones are back: "+(d.label||"headphone device"),2500);hpStart();}}
    else if(outDevs.length&&outDevs.some(x=>x.label)&&!HP.missing){HP.missing=true;HP.el&&HP.el.pause();toast("⚠ The headphone device was unplugged. The stream and recording are not affected.",5000);}
  }
  sel.value=[...sel.options].some(o=>o.value===HP.dev)?HP.dev:(HP.missing?"":HP.dev?"":"");
  if(HP.missing&&HP.label){const o=document.createElement("option");o.value=HP.dev;o.textContent="⚠ "+HP.label+" (not connected)";sel.appendChild(o);sel.value=HP.dev;}
  hpStatus();
}
function hpStatus(msg){const el=$("#hpStat");if(!el)return;
  el.className="hpstat"+(msg||HP.missing?" bad":HP.dev&&HP.on?" ok":"");
  hpTopUi();el.textContent=msg||(HP.missing?"Not connected":!HP.dev||!HP.on?"Off":HP.fromMaster?"Hearing the full master mix":"Hearing the channels you set to Solo");}
$("#hpDev").addEventListener("change",async e=>{ensureAudio();HP.dev=e.target.value;HP.on=!!HP.dev;store.set("hpOn",HP.on);HP.label=outDevs.find(d=>d.deviceId===HP.dev)?.label||"";HP.missing=false;store.set("hpDev",HP.dev);store.set("hpLabel",HP.label);await hpStart();
  if(HP.dev&&!outDevs.some(d=>d.label))toast("Allow the microphone once so the headphone devices show their names.",4000);});
$("#hpDev").addEventListener("focus",()=>hpList());
function hpTopUi(){const b=$("#hpTop");if(!b)return;const on=!!(HP.on&&HP.dev&&!HP.missing);b.setAttribute("aria-pressed",String(on));b.querySelector(".hps").textContent=on?"On":HP.on&&HP.missing?"No device":"Off";
  b.title=on?"Headphones are ON: you hear the program sound in your headphones. Click to switch off.":"Headphones are OFF. Click to hear the program sound in your headphones (the stream and recording are never affected).";}
$("#hpTop").addEventListener("click",async()=>{ensureAudio();HP.on=!HP.on;store.set("hpOn",HP.on);
  if(HP.on&&!HP.dev){HP.dev="default";HP.label="";store.set("hpDev",HP.dev);store.set("hpLabel","");}   // nothing chosen yet: the computer's own sound output
  HP.missing=false;await hpStart();await hpList();hpTopUi();toast(HP.on?"Headphones on.":"Headphones off.",1400);});
$("#hpVol").value=HP.vol;$("#hpVol").addEventListener("input",e=>{HP.vol=+e.target.value;store.set("hpVol",HP.vol);ensureAudio();hpVolApply();});
$("#hpVol").addEventListener("dblclick",e=>{e.target.value=80;e.target.dispatchEvent(new Event("input"));});
try{navigator.mediaDevices.addEventListener("devicechange",()=>hpList());}catch{}hpTopUi();$("#pureBtn").addEventListener("click",()=>pureSet(!audio.pure));pureUi();
$("#streamProtect").checked=store.get("streamProtect",true)!==false;$("#streamProtect").addEventListener("change",e=>{store.set("streamProtect",e.target.checked);ensureAudio();streamProtectApply();toast(e.target.checked?"Stream protection on.":"Stream protection off: keep the meter out of the red.",2500);});
/* ---- theme: dark, light or automatic ---- */
function themeApply(mode){const light=mode==="light"||(mode==="auto"&&matchMedia("(prefers-color-scheme: light)").matches);
  document.documentElement.dataset.theme=light?"light":"dark";const b=$("#themeBtn");
  if(b){b.firstElementChild.innerHTML=pi(mode==="auto"?"auto":light?"sun":"moon",16);b.querySelector(".hps").textContent=mode==="auto"?"Auto":light?"Light":"Dark";}
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content",light?"#e9edf3":"#0c1015");}
if(!["dark","light","auto"].includes(X.THEME()))X.set_THEME("dark");themeApply(X.THEME());
$("#themeBtn").addEventListener("click",()=>{X.set_THEME(X.THEME()==="dark"?"light":X.THEME()==="light"?"auto":"dark");store.set("uiTheme",X.THEME());themeApply(X.THEME());toast("Theme: "+(X.THEME()==="auto"?"automatic (follows the computer)":X.THEME())+".",1600);});
try{matchMedia("(prefers-color-scheme: light)").addEventListener("change",()=>{if(X.THEME()==="auto")themeApply("auto");});}catch{}

/* ---- software updates: the desktop app checks GitHub, downloads quietly and installs when it is closed (see Credits) ---- */
const UPDX={notified:"",url:""};
async function updGet(){try{const r=await fetch(helperHttp()+"/update/state",{cache:"no-store"});return r.ok?await r.json():null;}catch{return null;}}
const updPost=p=>fetch(helperHttp()+"/update/"+p,{method:"POST",headers:{"x-trmwo":"update"}}).then(r=>r.json()).catch(()=>({ok:false}));
function updPaint(u){
  const t=$("#crUpd");if(!t)return;const st=u&&u.state||"none";let msg="",showCheck=true,dis=false,ins=false,opn=false;
  if(st==="none"){msg="This browser version is updated by replacing its folder with the new one. The desktop app updates itself.";showCheck=false;}
  else if(st==="dev"||st==="unavailable"){msg="Automatic updates work in the installed app.";showCheck=false;}
  else if(st==="checking"){msg="Checking for updates…";dis=true;}
  else if(st==="downloading"){msg=`Downloading version ${u.latest}… ${u.progress||0}%`;dis=true;}
  else if(st==="ready"){msg=`Version ${u.latest} is ready. It installs when you close the app, or you can restart now.`;ins=true;}
  else if(st==="available"){msg=`Version ${u.latest} is available.`;opn=true;UPDX.url=u.url||"";}
  else if(st==="current")msg="You have the latest version.";
  else if(st==="error")msg="Couldn't check for updates right now. Check the internet connection.";
  t.textContent=msg;const c=$("#updCheck");c.hidden=!showCheck;c.disabled=dis;$("#updInstall").hidden=!ins;$("#updOpen").hidden=!opn;
}
async function updPoll(){
  const u=await updGet();updPaint(u);const k=u&&(u.state==="ready"||u.state==="available")?u.state+u.latest:"";
  const b=$("#updTop");if(b)b.hidden=!k;
  if(k&&UPDX.notified!==k){UPDX.notified=k;toast(u.state==="ready"?`Version ${u.latest} is ready. It installs when you close the app, or press Update in the top bar.`:`Version ${u.latest} is available. See Credits.`,9000);}
}
$("#updCheck").onclick=async()=>{await updPost("check");for(const d of [800,2500,6000])setTimeout(updPoll,d);updPaint({state:"checking"});};
$("#updInstall").onclick=async()=>{if((X.live().state==="live"||X.rec().mr)&&!confirm("A stream or recording is running. Installing now stops it. Install anyway?"))return;const r=await updPost("install");if(!r.ok)toast("Couldn't start the update. It installs when you close the app.",4000);};
$("#updOpen").onclick=()=>{if(UPDX.url){try{window.open(UPDX.url,"_blank","noopener");}catch{}toast("Download page: "+UPDX.url,6000);}};
$("#updTop").onclick=()=>$("#btnCredits").click();
setTimeout(updPoll,9000);setInterval(updPoll,60000);

hpList();setTxt($("#hpVolV"),HP.vol+"%");

// on/off button on an input: camera sound on/off; video and screen sound mute
function inputAudioToggle(inp){if(!inp.akey)return;if(inp.type==="camera")camAudioSet(inp,!mixCfg(inp.akey).a);else mixToggleMute(inp.akey);}
function inputAudioOn(inp){if(!inp.akey)return false;const cf=mixCfg(inp.akey);return inp.type==="camera"?!!(cf.a&&inp.aSrc)&&!cf.m:!cf.m;}

/* the mixer panel */
let mixT=0;function renderMixerSoon(){if(mixT)return;mixT=requestAnimationFrame(()=>{mixT=0;renderMixer();});}
function mixFlash(key){setTimeout(()=>{const el=$(`.mx[data-k="${CSS.escape(key)}"]`);if(el){el.scrollIntoView({block:"center"});el.classList.remove("flash");void el.offsetWidth;el.classList.add("flash");}},80);}
function syncMixRow(key){const el=$(`.mx[data-k="${CSS.escape(key)}"]`);if(!el)return;const cf=mixCfg(key);
  const v=el.querySelector(".vol"),b=el.querySelector(".bal");if(+v.value!==cf.v)v.value=cf.v;if(+b.value!==cf.p)b.value=cf.p;
  setTxt(v.nextElementSibling,cf.v+"%");setTxt(b.nextElementSibling,balTxt(cf.p));}
function renderMixer(){
  const box=$("#mixList");if(!box)return;
  if(micSel.parentNode)micSel.remove();
  box.innerHTML="";
  const rows=[["master","Master (stream + recording)",{kind:"master"}]];
  if(strips.has("mic"))rows.push(["mic","Microphone",strips.get("mic")]);
  X.inputs().forEach(i=>{if(i.akey&&strips.has(i.akey))rows.push([i.akey,i.name,strips.get(i.akey)]);});
  [...strips.values()].filter(s=>s.kind==="snd").forEach(s=>rows.push([s.key,s.name,s]));
  for(const [key,name,st] of rows){
    const cf=mixCfg(key),kind=st.kind,inp=st.inp;
    const camOff=kind==="cam"&&!(cf.a&&inp&&inp.aSrc);
    const el=document.createElement("div");el.className="mx"+(kind==="master"?" master":"")+(cf.m||camOff?" off":"");el.dataset.k=key;
    el.innerHTML=`<div class="mxn"><b></b><span class="mxsig">No sound</span></div><div class="mxb"></div><div class="mxm"><i></i></div><div class="mxscale"><span>-60</span><span>-40</span><span>-20</span><span>-10</span><span>0 dB</span></div>
      <span class="k">Vol</span><input type="range" class="vol" min="0" max="200" value="${cf.v}"><output>${cf.v}%</output>
      <span class="k">Bal</span><input type="range" class="bal" min="-100" max="100" step="5" value="${cf.p}"><output>${balTxt(cf.p)}</output>`;
    el.querySelector("b").textContent=name;
    const vol=el.querySelector(".vol"),bal=el.querySelector(".bal");
    vol.setAttribute("aria-label",name+" volume");bal.setAttribute("aria-label",name+" balance, left to right");
    vol.oninput=()=>{mixSet(key,"v",+vol.value);setTxt(vol.nextElementSibling,vol.value+"%");};
    vol.ondblclick=()=>{vol.value=100;vol.oninput();};
    bal.oninput=()=>{mixSet(key,"p",+bal.value);setTxt(bal.nextElementSibling,balTxt(+bal.value));};
    bal.ondblclick=()=>{bal.value=0;bal.oninput();};
    const bx=el.querySelector(".mxb"),nm=el.querySelector(".mxn");
    if(kind==="mic"){nm.appendChild(micSel);}
    if(kind==="cam"&&inp){
      const sel=document.createElement("select");sel.className="inp";sel.setAttribute("aria-label",name+" sound input");
      sel.innerHTML='<option value="">Sound input: automatic</option>'+X.audioDevs().filter(d=>d.deviceId&&d.deviceId!=="default"&&d.deviceId!=="communications").map((d,i)=>`<option value="${d.deviceId}">${(d.label||"Sound input "+(i+1)).replace(/[<&]/g,"")}</option>`).join("");
      sel.value=cf.dev&&[...sel.options].some(o=>o.value===cf.dev)?cf.dev:"";
      sel.onchange=()=>{cf.dev=sel.value;cf.devLabel=X.audioDevs().find(d=>d.deviceId===sel.value)?.label||"";mixSave();camAudioSet(inp,true);};nm.appendChild(sel);
      const on=document.createElement("button");on.className="btn sm "+(camOff?"":"green");on.textContent=camOff?"Sound off":"Sound on";
      on.title="Use this camera's own sound in the mix";on.onclick=()=>camAudioSet(inp,camOff);bx.appendChild(on);
    }
    if(kind==="snd"){const i=+key.split(":")[1];const pb=document.createElement("button");pb.className="btn sm "+(X.sndRt()[i].on?"red":"");pb.textContent=X.sndRt()[i].on?"■ Stop":"▶ Play";pb.onclick=()=>sndToggle(i);bx.appendChild(pb);}
    const fb=document.createElement("button");fb.className="btn sm fxb"+(fxActive(fxOf(key))?" fxon":"");fb.textContent="FX";fb.title="Audio effects: EQ, gate, compressor, reverb, delay"+(key==="master"?", limiter":"");fb.onclick=()=>openFx(key,name);bx.appendChild(fb);
    {const sc=document.createElement("select");sc.className="inp mxsel"+(X.mxMode(key)!=="normal"?" fxon":"");sc.title="Sound comes from: fix a microphone that is only on the left or only on the right, mix to mono, or swap the sides";
      [["normal","Both sides"],["left","Left only → both"],["right","Right only → both"],["mono","Mix to mono"],["swap","Swap L / R"]].forEach(([v,t])=>{const o=document.createElement("option");o.value=v;o.textContent=t;sc.appendChild(o);});
      if(X.mxMode(key)==="custom"){const o=document.createElement("option");o.value="custom";o.textContent="Custom";sc.appendChild(o);}
      sc.value=X.mxMode(key);sc.onchange=()=>{if(sc.value!=="custom")X.mxQuick(key,sc.value);renderMixer();toast(name+" sound from: "+sc.options[sc.selectedIndex].textContent+".",1800);};bx.appendChild(sc);}
    bx.appendChild(rstBtn("Reset "+name+": volume 100%, balance centre, not muted, normal sound sides",()=>{const c=mixCfg(key);c.v=100;c.p=0;c.m=false;delete c.mx;mixSave();
      if(key==="master")applyMaster();else applyStrip(strips.get(key));try{mxApply(stOf(key));}catch{}renderMixer();renderInputs&&renderInputs();toast(name+" is back to normal.",1600);}));
    if(key!=="master"){const sb=document.createElement("button");sb.className="btn sm sobtn"+(SOLO.has(key)?" on":"");sb.dataset.soloK=key;sb.innerHTML="&#127911; Solo";sb.title="Hear only this input in the headphones. The stream and recording are not changed.";sb.onclick=()=>soloToggle(key);bx.appendChild(sb);}
    const mu=document.createElement("button");mu.className="btn sm"+(cf.m?" muted":"");mu.textContent=cf.m?"Muted":"Mute";mu.setAttribute("aria-pressed",String(!!cf.m));mu.onclick=()=>mixToggleMute(key);bx.appendChild(mu);
    if(st.an){st.bar=el.querySelector(".mxm i");st.sig=el.querySelector(".mxsig");}else if(kind==="master"){MIXBAR.master=el.querySelector(".mxm i");MIXBAR.sig=el.querySelector(".mxsig");}
    box.appendChild(el);
  }
  if(!strips.has("mic")){const h=document.createElement("div");h.className="hint";h.textContent="Click anywhere in the app to start the sound engine.";box.prepend(h);}
}
const MIXBAR={master:null,sig:null};
/* the effects window for one mixer channel */
const FX_UI=[
  ["Input",[["trim","Trim (input gain)",-24,24,.5,"dB"]]],
  ["Equaliser",[["hp","Low cut (rumble, wind, stage noise)",0,300,10,"Hz"],["lo","Bass (120 Hz)",-15,15,.5,"dB"],["mid","Middle",-15,15,.5,"dB"],["midF","Middle frequency",200,6000,50,"Hz"],["hi","Treble (8 kHz)",-15,15,.5,"dB"]]],
  ["Noise gate",[["gate","Gate on: silences the mic between words (cuts room noise and hiss)",0,1,1,"sw"],["gTh","Gate opens above",-80,-10,1,"dB"],["gRel","Gate closes over",20,1000,10,"ms"]]],
  ["Compressor",[["comp","Compressor on: evens out loud and soft parts",0,1,1,"sw"],["cTh","Threshold",-60,0,1,"dB"],["cR","Ratio",1,20,.5,":1"],["cA","Attack",1,100,1,"ms"],["cRel","Release",20,1000,10,"ms"],["mk","Make-up gain",0,24,.5,"dB"]]],
  ["Time and space",[["dly","Delay (line up the sound with a late camera)",0,1000,5,"ms"],["rev","Reverb",0,100,1,"%"],["revS","Reverb size (room → hall)",.4,4,.1,"s"],["echo","Echo",0,100,1,"%"],["eT","Echo time",50,1000,10,"ms"],["eF","Echo repeats",0,85,1,"%"]]],
  ["Limiter",[["lim","Limiter on: never lets the sound go above the ceiling (stops distortion on the stream)",0,1,1,"sw"],["limC","Ceiling",-12,0,.5,"dB"]]]
];
let fxKey=null,fxRaf=0;
function fxFmt(k,v,u){if(u==="sw")return "";if(k==="hp"&&!v)return "Off";if(u===":1")return v+":1";if(u==="Hz"&&v>=1000)return (v/1000).toFixed(v%1000?1:0)+" kHz";return (u==="dB"&&v>0?"+":"")+v+" "+u;}
function openFx(key,name){
  fxKey=key;const f=fxOf(key),box=$("#fxBody");$("#fxTitle").textContent=`${name}: audio effects`;box.innerHTML="";
  $("#fxPreset").innerHTML='<option value="">Choose a preset…</option>'+Object.entries(FX_PRESETS).map(([k,[l]])=>`<option value="${k}">${l}</option>`).join("");
  $("#fxOn").checked=f.on;
  for(const [sec,rows] of FX_UI){
    if(sec==="Limiter"&&key!=="master"&&!f.lim)continue;
    const h=document.createElement("div");h.className="fxsec";h.textContent=sec;box.appendChild(h);
    for(const [k,label,mn,mx,step,u] of rows){
      const row=document.createElement("div");row.className="fxrow";
      if(u==="sw"){row.innerHTML=`<label class="check"><input type="checkbox"> <span></span></label>`;const c=row.querySelector("input");c.checked=!!f[k];row.querySelector("span").textContent=label;c.onchange=()=>fxSet(key,{[k]:c.checked});}
      else{row.innerHTML=`<span class="k"></span><input type="range" min="${mn}" max="${mx}" step="${step}"><output></output>`;row.querySelector(".k").textContent=label;
        const r=row.querySelector("input"),o=row.querySelector("output");r.value=f[k];o.textContent=fxFmt(k,+f[k],u);r.setAttribute("aria-label",label);
        r.oninput=()=>{o.textContent=fxFmt(k,+r.value,u);fxSet(key,{[k]:+r.value});};
        r.ondblclick=()=>{r.value=FX_DEF[k];r.oninput();};}
      box.appendChild(row);
    }
  }
  decorateResets(box);
  if(!$("#dlgFx").open)$("#dlgFx").showModal();
  cancelAnimationFrame(fxRaf);const meter=()=>{if(!$("#dlgFx").open)return;
    const n=fxKey==="master"?audio.mfx:strips.get(fxKey)?.fx;
    if(n){const gr=Math.min(0,n.comp.reduction||0)+Math.min(0,n.lim.reduction||0);$("#fxGr").style.width=Math.min(100,-gr*4)+"%";setTxt($("#fxGrV"),gr<-.2?gr.toFixed(1)+" dB":"0 dB");}
    fxRaf=requestAnimationFrame(meter);};meter();
}
$("#fxOn").onchange=()=>fxSet(fxKey,{on:$("#fxOn").checked});
$("#fxPreset").onchange=()=>{const p=FX_PRESETS[$("#fxPreset").value];if(!p)return;const cf=mixCfg(fxKey);cf.fx={...FX_DEF,...p[1]};fxSet(fxKey,{});openFx(fxKey,$("#fxTitle").textContent.replace(/: audio effects$/,""));toast(`${p[0]} applied. Fine-tune with the sliders.`,2500);};
$("#fxMx").onclick=()=>{const k=fxKey,n=$("#fxTitle").textContent.replace(/: audio effects$/,"");$("#dlgFx").close();openMx(k,n);};
$("#fxReset").onclick=()=>{const cf=mixCfg(fxKey);cf.fx={...FX_DEF};fxSet(fxKey,{});openFx(fxKey,$("#fxTitle").textContent.replace(/: audio effects$/,""));};
return {HP,hpInit,hpFallback,SOLO,soloToggle,hpList,themeApply,updPoll,inputAudioToggle,inputAudioOn,renderMixerSoon,mixFlash,syncMixRow,renderMixer,MIXBAR};
};
