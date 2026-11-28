/* Revival Studio: live streaming through the stream helper
 * Loaded before the app (see index.html). The app calls TRMWO_streaming() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_streaming=function(X){
const store=X.store,pgm=X.pgm,PERF=X.PERF,audio=X.audio;
const $=X.$,toast=(...a)=>X.toast(...a),$$=(...a)=>X.$$(...a),streamOpen=(...a)=>X.streamOpen(...a),openStreamDlg=(...a)=>X.openStreamDlg(...a),fmtTime=(...a)=>X.fmtTime(...a),now=(...a)=>X.now(...a),setCls=(...a)=>X.setCls(...a),ensureAudio=(...a)=>X.ensureAudio(...a),resHeight=(...a)=>X.resHeight(...a),fillRates=(...a)=>X.fillRates(...a),applyProgramRes=(...a)=>X.applyProgramRes(...a),streamKbps=(...a)=>X.streamKbps(...a),byId=(...a)=>X.byId(...a),drawInput=(...a)=>X.drawInput(...a);
/* ---------- live streaming through the stream helper ---------- */
const live={ws:null,mr:null,state:"off",start:0,stats:null,warn:"",dests:[],ds:{},standby:false,resuming:false,rcTimer:null};
window.TRMWO_streamPress=()=>!!live.press;   // other parts (Autopilot's face looks) hold back while the stream is short of power
const DESTS=[["Yt","YouTube"],["Fb","Facebook"],["Cu","your RTMP server"],["Nw","the network output"]];   // extra servers added by the operator are pushed here (X1, X2…)
const SHORT={yt:"YouTube",fb:"Facebook",cu:"RTMP",nw:"Network"};
// small plain icons for the stream lights (not the services' own logos)
const SDI=d=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+d+'</svg>';
const SDICON={yt:SDI('<rect x="2.5" y="5" width="19" height="13" rx="3"/><path d="M10 9l5 3-5 3z" fill="currentColor" stroke="none"/>'),
  fb:SDI('<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c3 3 3 16 0 19M12 2.5c-3 3-3 16 0 19"/>'),
  cu:SDI('<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19 5a10 10 0 0 1 0 14M5 19A10 10 0 0 1 5 5"/>'),
  nw:SDI('<rect x="9" y="2.5" width="6" height="5" rx="1"/><rect x="2.5" y="16.5" width="6" height="5" rx="1"/><rect x="15.5" y="16.5" width="6" height="5" rx="1"/><path d="M12 7.5v5M5.5 16.5v-4h13v4"/>')};
// a logo picture per destination, added by the operator (for example the official YouTube or Facebook logo); kept on this computer
const destLogo=id=>store.get("dlogo:"+id,"");
function setDestLogo(id,file){
  if(!file){store.set("dlogo:"+id,"");logoUi();$("#sdTop")._sig="";renderDests();return;}
  const img=new Image(),u=URL.createObjectURL(file);img.onload=()=>{const h=64,w=Math.max(1,Math.round(img.width*h/img.height));const c=document.createElement("canvas");c.width=Math.min(w,200);c.height=h;
    const x=c.getContext("2d");x.drawImage(img,0,0,c.width,h);URL.revokeObjectURL(u);store.set("dlogo:"+id,c.toDataURL("image/png"));logoUi();$("#sdTop")._sig="";renderDests();toast("Logo added.",1600);};
  img.onerror=()=>{URL.revokeObjectURL(u);toast("Couldn't open that picture. Use a PNG, JPG or SVG file.");};img.src=u;}
function logoUi(){$$(".dest[data-dest]").forEach(box=>{const id=box.dataset.dest;let row=box.querySelector(".dlogo");
  if(!row){row=document.createElement("div");row.className="dlogo";row.innerHTML='<span>Logo on the top bar:</span><img hidden alt=""><button class="btn sm" type="button" data-lg="pick">Choose picture…</button><button class="btn sm" type="button" data-lg="rm" hidden>Remove</button><input type="file" accept="image/*" hidden>';box.appendChild(row);}
  if(row._id!==id){row._id=id;const f=row.querySelector("input");row.querySelector('[data-lg="pick"]').onclick=()=>f.click();f.onchange=()=>{if(f.files[0])setDestLogo(id,f.files[0]);f.value="";};
    row.querySelector('[data-lg="rm"]').onclick=()=>setDestLogo(id,null);}
  const lg=destLogo(id),im=row.querySelector("img");im.hidden=!lg;if(lg)im.src=lg;row.querySelector('[data-lg="rm"]').hidden=!lg;});}
function nwUrl(){const lat="latency=200000&pkt_size=1316";
  if($("#dNwMode").value==="caller"){const h=$("#dNwHost").value.trim().replace(/^srt:\/\//i,"");return h?`srt://${h}?mode=caller&${lat}`:"";}
  return `srt://0.0.0.0:${Math.max(1024,Math.min(65535,+$("#dNwPort").value||9000))}?mode=listener&${lat}`;}
function destOf(k,name){
  const id=k.toLowerCase(),q=($("#d"+k+"Q")?.value||"").split(":"),ak=+($("#d"+k+"A")?.value||0)||0;
  const qual={h:+q[0]||0,kbps:+q[1]||0,akbps:ak};
  if(id==="nw"){const u=nwUrl();return {id,name,url:u,key:"-",full:u,ok:!!u,...qual};}
  const url=$("#d"+k+"Url").value.trim(),kEl=$("#d"+k+"Key"),key=window.TRMWO_KV?window.TRMWO_KV.kvKey(kEl):kEl.value.trim();
  return {id,name,url,key,full:url&&key?url.replace(/\/+$/,"")+"/"+key:url,ok:/^rtmps?:\/\//i.test(url),...qual};}
const destOut=x=>({id:x.id,name:x.name,url:x.full,maxH:x.id==="fb"?1080:0,h:x.h,kbps:x.kbps,akbps:x.akbps});
// network output help text, with this computer's address for vMix
async function nwUi(){
  const caller=$("#dNwMode").value==="caller";$("#dNwPortWrap").hidden=caller;$("#dNwHostWrap").hidden=!caller;
  if(caller){$("#dNwHint").textContent="The other computer must be waiting for an SRT stream (listener) on that port.";return;}
  let ip="this computer's address";try{const h=await (await fetch("/health",{cache:"no-store"})).json();if(h.ips&&h.ips.length)ip=h.ips[0];}catch{}
  $("#dNwHint").textContent=`On the other computer, connect to srt://${ip}:${+$("#dNwPort").value||9000} (SRT caller). Only computers on the same network can connect; the computer may ask to allow it.`;
}
["#dNwMode","#dNwPort"].forEach(id=>$(id).addEventListener("change",nwUi));
function destinations(all){
  const out=[];
  for(const [k,name] of DESTS){if(all||$("#d"+k+"On").checked)out.push(destOf(k,name));}
  return out;
}
// state of each destination while a stream is on: off | connecting | live | retrying | error
const dState=id=>live.ds[id]?.state||"off";
const dActive=id=>["connecting","live","retrying"].includes(dState(id));
// one light per destination, shared by the top bar, the Status board and the System monitor:
// grey = off, amber = connecting, reconnecting or weak, red = failed or too slow ("the internet can't keep up")
function destLight(id){
  const st=dState(id),i=live.ds[id]||{},hl=i.health||"good";
  if(st==="live")return hl==="good"?{color:"good",text:"running well",note:""}:hl==="weak"?{color:"weak",text:"weak",note:i.note||"the internet is slow"}:{color:"bad",text:"not keeping up",note:i.note||"the internet can't keep up"};
  if(st==="connecting")return {color:"weak",text:"connecting",note:""};
  if(st==="retrying")return {color:"weak",text:"reconnecting",note:i.message||""};
  if(st==="error")return {color:"bad",text:"failed",note:i.message||""};
  return {color:"off",text:"off",note:""};
}
function destList(){   // the streams that are on (or were just on), for the boards
  return Object.keys(live.ds).filter(id=>dState(id)!=="off").map(id=>{const l=destLight(id);return {id,name:destName(id),light:l.color,text:l.text,note:l.note,kbps:live.ds[id].kbps||0};});
}
function destReady(d){if(!d.ok||!d.key){toast(d.id==="nw"?"Type the other computer's address and port, for example 192.168.1.20:9000.":!d.ok?`The ${d.name} server address should start with rtmp:// or rtmps://.`:`Add the ${d.name} stream key.`);streamOpen()||openStreamDlg();window._sdTab&&window._sdTab(d.id);return false;}return true;}
function renderDests(){
  const top=$("#sdTop");if(!top)return;
  const ticked=destinations().map(d=>d.id),show=[...new Set([...ticked,...Object.keys(live.ds).filter(dActive)])];
  const sig=show.join(",")+"|"+show.map(id=>dState(id)+(live.ds[id]?.health||"")+(live.ds[id]?.note||"")).join(",");
  if(top._sig!==sig){top._sig=sig;top.innerHTML="";
    for(const id of show){const st=dState(id),b=document.createElement("button");b.type="button";
      const hl=live.ds[id]?.health||"good";
      b.className="btn sdi";
      // the platform's logo (added by the operator in Stream settings) or a plain icon, with its light:
      // green = live, amber = connecting / reconnecting / weak, red = not connected, grey = off
      const lc=destLight(id).color;
      const dot=document.createElement("i");dot.className="hdot "+lc;
      const ic=document.createElement("span");ic.className="sdic";const lg=destLogo(id);if(lg){const im=new Image();im.src=lg;im.alt="";ic.appendChild(im);ic.classList.add("logo");}else ic.innerHTML=SDICON[id]||SDICON.cu;
      b.append(ic,dot);b.setAttribute("aria-label",SHORT[id]||id);
      b.title=st==="off"||st==="error"?`Start streaming to ${SHORT[id]} only`:`${SHORT[id]}: ${st==="live"?{good:"running well",weak:"weak",bad:"not connected"}[hl]:st}${live.ds[id]?.note?" ("+live.ds[id].note+")":""}. Click to stop this stream only.`;
      b.onclick=()=>toggleDest(id);top.appendChild(b);}}
  $$("[data-sdst]").forEach(el=>{const id=el.dataset.sdst,st=dState(id),info=live.ds[id]||{};
    el.textContent=st==="live"?"LIVE "+(info.since?fmtTime((now()-info.since)/1000):"")+(live.aq&&live.aq[id]?" · "+live.aq[id].h+"p":""):st==="retrying"?"Reconnecting…":st==="connecting"?"Connecting…":st==="error"?"Failed":"Off";
    el.className="sdst"+(st==="live"?" live":st==="error"?" err":st!=="off"?" wait":"");
    if(dActive(id)){const dot=document.createElement("i");dot.className="hdot "+(st==="live"?info.health||"good":"bad");el.prepend(dot);
      if(info.note&&st==="live"){const n=document.createElement("span");n.className="sdnote";n.textContent=info.note+". Lower this stream's quality or restart it.";el.append(n);}}
    el.title=info.message||"";});
  const sb=$("#btnStandby");if(sb){sb.hidden=live.state!=="live";sb.classList.toggle("on",live.standby);sb.textContent=live.standby?"● STANDBY":"Standby";}
  $$("[data-sdbtn]").forEach(b=>{const on=dActive(b.dataset.sdbtn);b.textContent=on?"■ Stop":"▶ Start";b.classList.toggle("red",on);});
}
setInterval(()=>{if(live.state!=="off")renderDests();railLive();},1000);
// the Stream button on the left turns green while any stream is live
function railLive(){const b=$("#btnStreamSet");if(!b)return;const on=live.state!=="off"&&Object.keys(live.ds).some(id=>dState(id)==="live");setCls(b,"onair",on);b.title=on?"Stream settings (live now)":"Stream settings";}
// start or stop one destination on its own
function toggleDest(id){
  const k=id[0].toUpperCase()+id.slice(1),d=destOf(k,DESTS.find(x=>x[0]===k)[1]);
  if(dActive(id)){
    const others=Object.keys(live.ds).filter(x=>x!==id&&dActive(x));
    if(!others.length){endLive();return;}                       // the last one: end the whole stream
    try{live.ws.send(JSON.stringify({type:"dest",action:"stop",id}));}catch{}
    live.ds[id]={...live.ds[id],state:"off"};renderDests();toast(`Stopped streaming to ${d.name}. The others carry on.`,3000);return;
  }
  if(!destReady(d))return;
  if(id!=="nw"&&!$("#d"+k+"On").checked){$("#d"+k+"On").checked=true;$("#d"+k+"On").dispatchEvent(new Event("change"));}
  if(live.state==="off"){goLive([d]);return;}
  if(live.state!=="live"){toast("The stream is still starting. Try again in a moment.");return;}
  live.ds[id]={state:"connecting"};live.dests=[...live.dests.filter(x=>x.id!==id),d];renderDests();
  live.ws.send(JSON.stringify({type:"dest",action:"start",...destOut(d)}));
  toast(`Starting ${d.name}…`,2500);
}
$$("[data-sdbtn]").forEach(b=>b.onclick=()=>toggleDest(b.dataset.sdbtn));
function setLive(state){
  live.state=state;const p=$("#livePill");p.className="pill"+(state==="live"?" live":state==="off"?"":" warn");
  p.textContent={off:"OFF AIR",connecting:"CONNECTING…",live:"LIVE 00:00:00",ending:"ENDING…"}[state];
  const label=state==="off"?null:state==="connecting"?"Connecting…":"End all";
  [["#btnLive","Go live"],["#btnLive2","Start all"]].forEach(([s,l])=>{const b=$(s);b.textContent=label||l;b.classList.toggle("red",state!=="off");b.classList.toggle("primary",state==="off");});
  $("#btnLiveRest").hidden=state!=="live";
  if(state==="off"){live.ds={};live.standby=false;live.resuming=false;clearTimeout(live.rcTimer);live.aq={};live.aqAt={};aqPop();}
  renderDests();railLive();
}
function liveCleanup(){
  try{if(live.mr&&live.mr.state!=="inactive")live.mr.stop();}catch{}
  try{if(live.ws){live.ws.onclose=null;live.ws.close();}}catch{}
  live.ws=null;live.mr=null;pcmStop();live.stats=null;live.warn="";live.info="";
}
function failLive(msg){liveCleanup();setLive("off");$("#streamStats").textContent=msg;toast(msg,7000);}
function endedLive(note){liveCleanup();setLive("off");$("#streamStats").textContent="Stream ended.";toast(note||"The stream has ended.");}
function renderStats(){
  const s=live.stats;if(!s)return;
  const on=live.dests.filter(d=>dActive(d.id));
  const txt=(live.standby?"STANDBY PICTURE ON AIR · ":"")+`On air to ${on.map(d=>d.name+(dState(d.id)==="live"?"":" ("+dState(d.id)+")")).join(" + ")||"no destination"} · ${pgm.height}p · ${s.fps??PERF.fps} fps · upload ${s.out?aqRate(s.out):(live.kbps||"…")+" kbps"} · speed ${s.speed}x · ${String(s.time).split(".")[0]}`;
  const mx=live.native?`\nSound: in the native engine${live.mixStat?` · lock ${Math.abs(live.mixStat.ms)<40?"holding":"correcting"} (${live.mixStat.ms>0?"+":""}${live.mixStat.ms} ms, ${live.mixStat.ppm>0?"+":""}${live.mixStat.ppm} ppm${live.mixStat.covers?", "+live.mixStat.covers+" short dropout"+(live.mixStat.covers>1?"s":"")+" covered":""})${live.mixStat.live?"":" · NO SOUND INPUT"}`:" · starting"}`:live.mixer?`\nSound: straight from the mixer (${(live.mixStat&&live.mixStat.name)||mixerDev()})${live.mixStat?` · lock ${Math.abs(live.mixStat.ms)<40?"holding":"correcting"} (${live.mixStat.ms>0?"+":""}${live.mixStat.ms} ms, ${live.mixStat.ppm>0?"+":""}${live.mixStat.ppm} ppm)`:" · starting"}`:"";
  const lk=live.native||live.mixer?mx:live.direct&&live.lock&&live.lock.t0?`\nSound lock: ${Math.abs(live.lock.ms)<40?"holding":"correcting"} (${live.lock.ms>0?"+":""}${live.lock.ms} ms, correcting ${live.lock.ppm>0?"+":""}${live.lock.ppm} ppm${live.lock.fixes?", "+live.lock.fixes+" jump"+(live.lock.fixes>1?"s":"")+" repaired":""}${live.covers?", "+live.covers+" short dropout"+(live.covers>1?"s":"")+" covered":""})`:"";
  const aql=Object.entries(live.aq||{}).map(([id,a])=>`\nAutomatic quality: ${destName(id)} lowered to ${a.h}p · ${aqRate(a.kbps)} (your setting ${a.fullH}p · ${aqRate(a.fullKbps)} returns by itself)`).join("");
  const pr=live.press?`\nPictures: ${live.press.fps} a second for now, so the sound stays clean (the computer is behind; full rate returns by itself)`:"";
  if(live.warn&&live.warnAt&&now()-live.warnAt>120000&&!live.press)live.warn="";   // an old warning goes away after 2 calm minutes
  $("#streamStats").textContent=txt+(live.info?"\nVideo: "+live.info:"")+aql+pr+lk+(live.warn?"\n⚠ "+live.warn:"");$("#livePill").title=txt;
}
/* ---------- automatic quality: the helper lowers a destination when the internet can't carry it, and puts it back by itself ---------- */
const aqRate=k=>k>=1000?(k/1000).toFixed(1).replace(/\.0$/,"")+" Mbps":k+" kbps";
function aqPop(kind,title,body,ms){
  let p=document.getElementById("aqPop");clearTimeout(aqPop.t);
  if(!kind){if(p)p.hidden=true;return;}
  if(!p){p=document.createElement("div");p.id="aqPop";p.setAttribute("role","alert");
    p.style.cssText="position:fixed;right:18px;top:calc(var(--hdr,52px) + 12px);z-index:90;width:min(430px,calc(100vw - 36px));border-radius:12px;padding:13px 40px 13px 16px;border:1px solid;box-shadow:0 14px 40px #000c;font-size:15px;line-height:1.4";
    p.innerHTML='<b style="display:block;font:700 18px var(--cond);letter-spacing:.05em;margin-bottom:3px"></b><span></span><button type="button" aria-label="Close" style="position:absolute;right:8px;top:6px;background:none;border:0;color:inherit;font-size:18px;cursor:pointer;padding:4px 8px">✕</button>';
    p.querySelector("button").onclick=()=>aqPop();document.body.appendChild(p);}
  const warn=kind==="down";p.style.background=warn?"#2a1c05":"#08251a";p.style.borderColor=warn?"#f2a134":"#39d98a";p.style.color=warn?"#ffe2b0":"#c9f5e0";
  p.querySelector("b").textContent=title;p.querySelector("b").style.color=warn?"#ffb648":"#39d98a";p.querySelector("span").textContent=body;p.hidden=false;
  aqPop.t=setTimeout(()=>aqPop(),ms||15000);
}
function aqMsg(m){
  live.aq=live.aq||{};live.aqAt=live.aqAt||{};live.aqAt[m.id]=now();
  const nm=m.name||destName(m.id),cur=`${m.h}p · ${aqRate(m.kbps)}`,full=`${m.fullH}p · ${aqRate(m.fullKbps)}`;
  if(m.level>0)live.aq[m.id]={level:m.level,h:m.h,kbps:m.kbps,fullH:m.fullH,fullKbps:m.fullKbps};else delete live.aq[m.id];
  if(m.dir==="down")aqPop("down","⚠ Network slowed down",`${nm} was lowered to ${cur} so it keeps playing smoothly. It goes back to your setting (${full}) by itself when the network improves. Viewers may see a short pause while it changes.`,20000);
  else if(m.level>0)aqPop("up","Network is improving",`${nm} was raised to ${cur}. It is still below your setting (${full}) and keeps climbing by itself.`,10000);
  else aqPop("up","✓ Network is back",`${nm} is restored to your setting: ${full}.`,10000);
  renderDests();renderStats();
}
const aqAny=()=>{const a=live.aq||{},ids=Object.keys(a);return ids.length?a[ids.sort((x,y)=>a[x].h-a[y].h)[0]]:null;};
/* "Graphics card" on a computer with no graphics-card video encoder: the helper would encode the picture a second time on the processor
   (the heaviest way). Instead the browser's picture is passed straight on, as "Automatic" does. "Processor only" is always kept as chosen. */
function hwCheck(){return new Promise(res=>{try{fetch(X.helperHttp()+"/hw-encoder",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(j=>{if(j&&typeof j.hw==="string")live.hw=j.hw;res();}).catch(()=>res());}catch{res();}});}
setTimeout(hwCheck,1500);
/* Both lighter routes are on (they can be switched off in storage: hwFallback / sfGen = false). They were held back for a day because
   a rare 10 ms sound gap came more often with them; the gap was the computer briefly not handing over the microphone's sound, and the
   sound route now covers such dropouts (see the worklet), so they are back. */
const HW_FALLBACK=store.get("hwFallback",false)===true;   // off by default again until tried on real Windows PCs (1.45.1)
function effEnc(){const v=$("#streamEnc").value;return HW_FALLBACK&&v==="hardware"&&live.hw===""?"auto":v;}
function goLive(...a){live.encWarned=false;live.press=null;live.warn="";SF.cap=0;
  // going live straight after start-up, before the helper has finished looking for a graphics-card encoder: wait for the answer (up to 8 s),
  // so "Graphics card" on a computer without one still takes the light route
  if(HW_FALLBACK&&$("#streamEnc").value==="hardware"&&live.hw===undefined){if(live.hwWait)return;live.hwWait=true;
    Promise.race([hwCheck(),new Promise(r=>setTimeout(r,8000))]).then(()=>{live.hwWait=false;if(live.state==="off")goLive0(...a);});return;}
  hwCheck();return goLive0(...a);}
function goLive0(only){
  if(live.state==="connecting")return;
  if(live.state!=="off"&&!Array.isArray(only)){$("#dlgEnd").showModal();return;}
  const d=Array.isArray(only)?only:destinations();
  if(!d.length){toast("Turn on YouTube, Facebook or another destination first.");streamOpen()||openStreamDlg();return;}
  const bad=d.find(x=>!x.ok||!x.key);
  if(bad){toast(!bad.ok?`The ${bad.name} server address should start with rtmp:// or rtmps://.`:`Add the ${bad.name} stream key.`);streamOpen()||openStreamDlg();return;}
  if(!window.MediaRecorder||!pgm.captureStream){toast("Streaming needs Chrome or Edge on a computer.");return;}
  ensureAudio();if(!audio.dest){toast("Audio couldn't start, so the stream can't begin. Reload the page and try again.");return;}
  if($("#streamCap")?.checked!==false&&Math.max(pgm.height,resHeight())>1080){   // 1440p/4K would make the computer fall behind and Facebook needs its own copy
    const was=pgm.height+"p";$("#streamRes").value="1920x1080";fillRates();applyProgramRes();toast(`The picture was ${was}. It is now Full HD 1080p so the stream stays smooth.`,5000);}
  live.dests=d;live.ds={};d.forEach(x=>live.ds[x.id]={state:"connecting"});setLive("connecting");$("#streamStats").textContent="Connecting to the stream helper…";
  let ws;try{ws=liveSocket();}catch{failLive("The stream helper address isn't valid. It is usually ws://localhost:8090.");return;}
  const timer=setTimeout(()=>{if(live.state==="connecting")failLive("Can't reach the stream helper. Start it on this computer (see the setup guide), then press Go live again.");},6000);
  live.timer=timer;live.mime=pickStreamMime();
  live.direct=routeDirect();live.mixer=!!mixerDev()&&live.direct;live.mixStat=null;
  if($("#streamRoute").value==="mixer"&&!mixerDev())toast("Sound route is “Straight from the mixer”, but no mixer input is picked (Stream settings → Quality): the app's own sound is used.",6000);
  live.native=!!(window.TRMWO_ENG&&window.TRMWO_ENG.on());   // the native engine has the cameras and the sound: it streams by itself
  ws.onopen=()=>ws.send(JSON.stringify({type:"start",native:live.native,mixer:live.mixer?mixerDev():"",encoder:effEnc(),hwFallback:effEnc()!==$("#streamEnc").value,engine:$("#streamEng").value,inputH264:live.mime.h264&&canKeyframe(),autoStandby:$("#sbAuto").checked,autoQuality:!$("#streamAq")||$("#streamAq").checked,seamlessAq:!!($("#streamAqSeamless")&&$("#streamAqSeamless").checked),outputs:d.map(destOut),audioProtect:store.get("streamProtect",true)!==false,audioKbps:+$("#streamAk").value||160,direct:live.direct,aacEncoder:$("#streamAac").value,directMs:+$("#streamDms").value||0,directRate:audio.ctx?audio.ctx.sampleRate:48000,audioCh:+$("#streamAch").value||2,videoKbps:streamKbps(),fps:+$("#streamFps").value||30,width:pgm.width,height:pgm.height}));
}
/* the helper's address for the stream and recordings. With the usual setting and the app opened from the helper itself, the address
   the page came from is used (the same rule as helperHttp), so a helper on another port still works */
const relayAddr=()=>{const v=$("#relayUrl").value.trim()||"ws://localhost:8090";
  if(/^(?:ws|http)s?:\/\/(?:localhost|127\.0\.0\.1):8090\/?$/i.test(v)&&/^https?:$/.test(location.protocol)&&/^(?:localhost|127\.0\.0\.1)$/.test(location.hostname))return location.origin.replace(/^http/i,"ws");
  return v;};
function liveSocket(){const ws=new WebSocket(relayAddr());live.ws=ws;ws.onmessage=e=>{if(typeof e.data!=="string")return;let m;try{m=JSON.parse(e.data);}catch{return;}if(live.ws===ws)liveMsg(m);};ws.onclose=()=>{if(live.ws===ws)liveClosed();};return ws;}
const destName=id=>live.dests.find(x=>x.id===id)?.name||SHORT[id]||id;
function liveMsg(m){
  if(m.type==="ready"){clearTimeout(live.timer);if(m.native){live.native=true;live.start=now();setLive("live");$("#streamStats").textContent="On air through the native engine to "+live.dests.map(d=>d.name).join(" + ")+". Waiting for the first figures…";return;}sendStandbyImage();startEncoder();}
  else if(m.type==="resumed"){
    const off=Date.now()-now();live.resuming=false;clearTimeout(live.timer);
    live.aq={};(m.dests||[]).forEach(d=>{if(d.aq)live.aq[d.id]=d.aq;});
    live.ds={};(m.dests||[]).forEach(d=>{live.ds[d.id]={state:d.state==="stopped"?"off":d.state,health:d.health,note:d.note||"",since:d.since?d.since-off:0};
      if(!live.dests.some(x=>x.id===d.id)){const k=d.id[0].toUpperCase()+d.id.slice(1),e=DESTS.find(x=>x[0]===k);live.dests.push(e?destOf(k,e[1]):{id:d.id,name:d.name||d.id});}});
    live.standby=!!m.manualStandby||!!m.standby;live.mime=live.mime||pickStreamMime();live.direct=!!m.direct;live.mixer=!!m.mixer;
    if(m.native){live.native=true;live.start=m.started?m.started-off:now();setLive("live");renderDests();return;}
    sendStandbyImage();startEncoder(m.started?m.started-off:0);
  }
  else if(m.type==="stats"){live.stats=m;if(m.out>=0)live.kbps=m.out;renderStats();}
  else if(m.type==="standby"){live.standby=!!m.on;renderDests();renderStats();if(m.on)toast("Viewers now see the standby picture.",3500);else toast("The program is back on the stream.",2500);}
  else if(m.type==="dest"){
    const prev=live.ds[m.id]||{},st=m.state==="stopped"?"off":m.state;
    if(prev.state==="off"&&st!=="off"&&st!=="error")return;                 // a late message after it was stopped here
    live.ds[m.id]={...prev,state:st,health:m.health||prev.health||"good",note:"note" in m?m.note:prev.note||"",message:m.message||prev.message||"",since:st==="live"?(prev.since||now()):prev.since,kbps:m.kbps??prev.kbps};
    const nm=destName(m.id);
    if(st==="live"&&prev.state!=="live"&&!(live.aqAt&&live.aqAt[m.id]&&now()-live.aqAt[m.id]<30000))toast(`${nm} is live.`,2500);   // not after an automatic quality change: its own pop-up says it
    if(st==="retrying"&&prev.state!=="retrying")toast(`${nm} lost its connection. It keeps reconnecting by itself until you stop it.`,4500);
    if(st==="live"&&m.health==="weak"&&prev.health!=="weak")toast(`${nm} is weak: ${m.note||"the internet can't keep up"}. Lower its quality or restart it if it stays amber.`,6000);
    if(st==="error")toast(`${nm} couldn't start: ${m.message||"check its address and key"}`,7000);
    renderDests();renderStats();
  }
  else if(m.type==="quality"){aqMsg(m);}
  else if(m.type==="log"){if(m.level==="warn"){live.warn=m.message;live.warnAt=now();}else{if(m.cause&&live.warn)live.warn="";if(m.cause)toast(m.message,4000);}renderStats();}
  else if(m.type==="pressure"){live.press=m.level?m:null;SF.cap=m.level?m.fps:0;renderStats();}   // the computer is behind: fewer pictures a second, the sound untouched
  else if(m.type==="mixer"){live.mixStat=m;}
  else if(m.type==="mixer-failed"){live.mixer=false;live.mixStat=null;toast("The mixer input couldn't be used ("+m.message+"). The app's own sound is on the stream instead.",8000,"warn");X.logEv&&X.logEv("Mixer sound failed: "+m.message);
    pcmStart().catch(e=>failLive("No sound route could start: "+e.message));}
  else if(m.type==="info"){live.info=m.message;live.enc=m.enc||"";renderStats();encWarn(m);}
  else if(m.type==="error"){clearTimeout(live.timer);if(live.resuming){live.resuming=false;}failLive(m.message);}
  else if(m.type==="ended"){if(live.state==="ending"||!m.message)endedLive(live.resuming?"The stream had already ended.":"");else failLive("The stream stopped: "+m.message);}
}
// losing the helper connection never ends the stream: the helper keeps it going and the app reconnects
function liveClosed(){
  clearTimeout(live.timer);
  if(live.state==="ending"){endedLive();return;}
  if(live.state==="connecting"&&!live.resuming){failLive("Can't reach the stream helper. Start it on this computer (see the setup guide), then press Go live again.");return;}
  if(live.state==="off")return;
  try{if(live.mr&&live.mr.state!=="inactive"){live.mr.ondataavailable=null;live.mr.stop();}}catch{}live.mr=null;live.ws=null;pcmStop();
  if(!live.resuming){live.resuming=true;live.lostAt=now();toast("Lost touch with the stream helper. Reconnecting; the stream keeps running.",5000);}
  $("#streamStats").textContent="Reconnecting to the stream helper… The stream keeps running"+($("#sbAuto").checked?" (viewers see the standby picture meanwhile).":".");
  clearTimeout(live.rcTimer);live.rcTimer=setTimeout(liveReconnect,2000);
}
function liveReconnect(){
  if(live.state==="off"||!live.resuming)return;
  let ws;try{ws=liveSocket();}catch{live.rcTimer=setTimeout(liveReconnect,3000);return;}
  ws.onopen=()=>ws.send(JSON.stringify({type:"resume"}));
}
// after a reload or crash: pick up a stream the helper is still running
async function liveProbe(){
  if(live.state!=="off")return;
  let ws;try{ws=new WebSocket(relayAddr());}catch{return;}
  const done=()=>{try{ws.onclose=null;ws.close();}catch{}};setTimeout(done,4000);
  ws.onopen=()=>ws.send(JSON.stringify({type:"hello"}));
  ws.onmessage=e=>{let m;try{m=JSON.parse(e.data);}catch{return;}if(m.type!=="hello")return;done();
    if(m.live&&live.state==="off"){ensureAudio();if(!audio.dest)return;live.dests=[];live.ds={};live.resuming=true;setLive("connecting");
      $("#streamStats").textContent="A stream is still running. Reconnecting to it…";toast("Your stream was still running. Reconnecting to it…",4000);liveReconnect();}};
  ws.onerror=()=>{};
}
setTimeout(liveProbe,1800);
function liveSend(o){try{if(live.ws&&live.ws.readyState===1){live.ws.send(JSON.stringify(o));return true;}}catch{}return false;}
// the picture viewers see while the standby is on
function standbyImage(){
  const c=document.createElement("canvas");c.width=pgm.width;c.height=pgm.height;const g=c.getContext("2d"),W=c.width,H=c.height;
  const gr=g.createRadialGradient(W/2,H*.42,H*.05,W/2,H/2,W*.75);gr.addColorStop(0,"#1d2a44");gr.addColorStop(1,"#05070c");g.fillStyle=gr;g.fillRect(0,0,W,H);
  const lg=document.querySelector(".sp-logo")||document.querySelector(".brand .logo");
  try{if(lg&&lg.complete&&lg.naturalWidth){const sz=H*.34;g.save();g.beginPath();g.arc(W/2,H*.4,sz/2,0,7);g.clip();g.drawImage(lg,W/2-sz/2,H*.4-sz/2,sz,sz);g.restore();}}catch{}
  g.fillStyle="#fff";g.textAlign="center";g.textBaseline="middle";g.font=`600 ${Math.round(H*.055)}px system-ui,Segoe UI,sans-serif`;
  const t=($("#sbText").value||"").trim()||"Please stay with us. We'll be right back.";g.fillText(t,W/2,H*.7,W*.9);
  g.fillStyle="#f2b134";g.font=`500 ${Math.round(H*.032)}px system-ui,Segoe UI,sans-serif`;g.fillText("Showcasing Jesus to the World",W/2,H*.79,W*.9);
  return c.toDataURL("image/png");
}
function sendStandbyImage(){liveSend({type:"standby-image",png:standbyImage()});}
$("#sbText").addEventListener("change",()=>{if(live.state==="live")sendStandbyImage();});
$("#sbAuto").addEventListener("change",()=>{if(liveSend({type:"standby-set",auto:$("#sbAuto").checked}))toast($("#sbAuto").checked?"The standby picture will show by itself if the app's picture stops.":"The standby picture will only show when you press Standby.",4000);});
$("#btnStandby").onclick=()=>{if(live.state!=="live")return;if(!liveSend({type:"standby-set",on:!live.standby}))toast("Reconnecting to the stream helper. Try again in a moment.");};
/* what the stream shows: the program, or any one input on its own, without touching the screens in church */
const SF={c:null,x:null,st:null,fps:0,cap:0,lastT:0,gen:null,w:null,busy:0};
/* The stream takes each picture straight from the program (no copy of the whole picture every frame) through a track the page feeds
   itself (Chrome, Edge and the desktop app). A separate picture is drawn only when the stream shows one input on its own. Browsers
   without that track (Safari) copy the program into a picture of the stream's own, as before. */
const MSTG=window["MediaStreamTrackGenerator"];   // Chrome only (no type for it in the standard list)
const SF_GEN=typeof MSTG==="function"&&typeof VideoFrame==="function"&&store.get("sfGen",false)===true;   // off by default again (see above)
function sfCanvas(){
  if(!SF.c){SF.c=document.createElement("canvas");SF.x=SF.c.getContext("2d",{alpha:false});}
  if(SF.c.width!==pgm.width||SF.c.height!==pgm.height){SF.c.width=pgm.width;SF.c.height=pgm.height;if(!SF_GEN)SF.st=null;}
}
function streamVideo(){
  const fps=+$("#streamFps").value||30;
  if(SF_GEN){
    if(!SF.gen||SF.gen.readyState==="ended"){SF.gen=new MSTG({kind:"video"});SF.w=SF.gen.writable.getWriter();SF.st=new MediaStream([SF.gen]);SF.busy=0;}
    SF.fps=fps;SF.lastT=0;drawStreamFeed(now());return SF.st;
  }
  sfCanvas();
  if(!SF.st||SF.fps!==fps||!SF.st.getVideoTracks()[0]||SF.st.getVideoTracks()[0].readyState==="ended"){SF.st=SF.c.captureStream(fps);SF.fps=fps;}
  drawStreamFeed(now());return SF.st;
}
function drawStreamFeed(t){
  if(!SF.st||live.state==="off")return;
  // fewer pictures a second while the computer is behind (the helper says how many): no picture is made in between; each picture that
  // is made keeps its real time, so sound and picture stay together. The fed track also keeps to the chosen pictures a second.
  const lim=SF.cap||(SF_GEN?SF.fps:0);
  if(lim){if(t-(SF.lastT||0)<1000/lim-4)return;SF.lastT=t;}
  const v=$("#streamSrc").value,inp=v!=="program"&&byId(+v);
  if(SF_GEN){
    let src=pgm;if(inp){sfCanvas();drawInput(SF.x,inp,SF.c.width,SF.c.height,t);src=SF.c;}
    if(SF.busy>2)return;   // the encoder hasn't taken the last pictures yet: don't pile them up
    let f;try{f=new VideoFrame(src,{timestamp:Math.round(performance.now()*1000),alpha:"discard"});}catch{return;}
    SF.busy++;SF.w.write(f).then(()=>{SF.busy--;},()=>{SF.busy--;try{f.close();}catch{}});
    return;
  }
  if(inp)drawInput(SF.x,inp,SF.c.width,SF.c.height,t);else SF.x.drawImage(pgm,0,0);
}
function sfOptions(){
  const opts=[["program","Stream: program"],...X.inputs().filter(i=>i.type!=="audio"&&i.type!=="audioin").map(i=>[String(i.id),"Stream: "+i.name])],sig=opts.map(o=>o.join("=")).join("|");
  const cur=$("#streamSrc").value;
  for(const id of ["#streamSrc","#streamSrc2"]){const sel=$(id);if(sel._sig!==sig){sel._sig=sig;sel.innerHTML=opts.map(([v,l])=>`<option value="${v}">${l.replace(/[<&]/g,"")}</option>`).join("");}sel.value=opts.some(o=>o[0]===cur)?cur:"program";}
  if(!opts.some(o=>o[0]===cur)&&cur!=="program")sfSet("program",true);
  $("#streamSrc").classList.toggle("alt",$("#streamSrc").value!=="program");
}
function sfSet(v,quiet){$("#streamSrc").value=v;$("#streamSrc2").value=v;$("#streamSrc").classList.toggle("alt",v!=="program");
  if(!quiet){const inp=v!=="program"&&byId(+v);toast(inp?`The stream now shows “${inp.name}”. The screens in church keep showing the program.`:"The stream shows the program again.",3500);}}
$("#streamSrc").onchange=()=>sfSet($("#streamSrc").value);$("#streamSrc2").onchange=()=>sfSet($("#streamSrc2").value);
$("#sfSnd").onchange=()=>{ensureAudio();if(audio.sGain)audio.sGain.gain.setTargetAtTime($("#sfSnd").value==="off"?0:1,audio.ctx.currentTime,.05);toast($("#sfSnd").value==="off"?"The stream is silent now. The sound in church is unchanged.":"The stream has the program sound again.",3000);};
setInterval(sfOptions,1000);setTimeout(sfOptions,300);
/* Direct sound route: an AudioWorklet (its own thread, so the busy page can't make it stutter) hands raw 32-bit sound to the helper in small blocks.
 * Every message carries one tag byte first: 0 = picture (WebM), 1 = sound. */
/* Sound routes: "mixer" (the helper takes the sound straight from the mixer's USB input: the page's load can't touch it), "direct"
   (the page sends raw sound), "standard" (the browser packs sound with the picture). The mixer route rides on the direct one: if the
   helper can't open the input, the page starts sending its own sound at once (the direct route). */
/* the list of sound inputs (asked from the helper); the choice is kept by name */
async function mixerList(){const sel=$("#streamMixer");if(!sel)return;
  try{const r=await fetch(X.helperHttp()+"/mixer-inputs",{cache:"no-store"});const j=r.ok?await r.json():null;const L=(j&&j.inputs)||[];const want=store.get("streamMixerDev","");
    sel.innerHTML='<option value="">'+(L.length?"(pick the mixer)":"(no sound inputs found)")+'</option>'+L.map(x=>`<option></option>`).join("");
    L.forEach((x,i)=>{const o=sel.options[i+1];o.value=x.id;o.textContent=x.name;});
    if(want&&!L.some(x=>x.id===want)){const o=document.createElement("option");o.value=want;o.textContent=want+" (not found now)";sel.appendChild(o);}
    sel.value=want||"";}catch{}}
function mixerUi(){const r=$("#streamMixerRow");if(r)r.hidden=$("#streamRoute").value!=="mixer";}
setTimeout(()=>{const sel=$("#streamMixer");if(!sel)return;sel.onchange=()=>store.set("streamMixerDev",sel.value);const re=$("#streamMixerRe");if(re)re.onclick=mixerList;
  $("#streamRoute").addEventListener("change",()=>{mixerUi();if($("#streamRoute").value==="mixer")mixerList();});mixerUi();mixerList();},2000);
const mixerDev=()=>{const e=$("#streamMixer");return $("#streamRoute").value==="mixer"&&e&&e.value?e.value:"";};
const routeDirect=()=>(($("#streamRoute").value==="direct"||$("#streamRoute").value==="mixer")&&!!(audio.ctx&&audio.ctx.audioWorklet)&&!!audio.sTap)||!!mixerDev();
/* The Direct route's sound, with a clock lock.
   The picture is timed by the computer's clock and the sound by the sound card's clock. The two are never exactly alike, so over a long
   service they drift apart (YouTube then drops and stutters the sound; Facebook repairs it quietly). The worklet below re-times the sound by
   a few parts per million (far too little to hear) so that the number of samples sent always matches the computer's clock.
   r = how many incoming samples are used for each outgoing one (1 = untouched). A 32-point windowed-sinc filter keeps the high notes clean. */
const PCM_CODE=`const TAPS=32,PH=256,FC=0.94,TB=new Float32Array((PH+1)*TAPS);
const I0=x=>{let s=1,t=1;for(let k=1;k<26;k++){t*=(x/(2*k))*(x/(2*k));s+=t;}return s;},BETA=9,H=TAPS/2;
for(let p=0;p<=PH;p++){const f=p/PH;let sum=0;for(let t=0;t<TAPS;t++){const x=t-(H-1)-f,u=x/H,w=Math.abs(u)<1?I0(BETA*Math.sqrt(1-u*u))/I0(BETA):0;
  const v=(Math.abs(x)<1e-9?FC:Math.sin(Math.PI*FC*x)/(Math.PI*x))*w;TB[p*TAPS+t]=v;sum+=v;}for(let t=0;t<TAPS;t++)TB[p*TAPS+t]/=sum;}
class P extends AudioWorkletProcessor{
constructor(){super();this.n=2048;this.k=0;this.b=new Float32Array(this.n*2);this.r=1;this.pos=0;this.pad=0;this.skip=0;
  this.hl=new Float32Array(TAPS+128);this.hr=new Float32Array(TAPS+128);this.fill=TAPS;   // the last few samples are kept so the filter can look back
  // dropout cover: the last 20 ms of real sound (hp/hq, a ring), and the one period being repeated over a dropout (cl/cr)
  this.cn=960;this.cp=480;this.hp=new Float32Array(this.cn);this.hq=new Float32Array(this.cn);this.hi=0;this.cl=new Float32Array(this.cn);this.cr=new Float32Array(this.cn);
  this.ci=0;this.cg=1;this.zr=0;this.xf=0;this.zmax=Math.round(sampleRate*.08);this.live=false;this.covers=0;
  this.D=32;this.ql=new Float32Array(32);this.qr=new Float32Array(32);this.qd=new Uint8Array(32);this.qi=0;this.dz=0;this.cov=false;
  this.port.onmessage=e=>{const m=e.data||{};if(typeof m.r==="number")this.r=Math.max(.995,Math.min(1.005,m.r));if(m.pad>0)this.pad+=m.pad|0;if(m.skip>0)this.skip+=m.skip|0;};}
cover(){   // when a dropout starts: find the sound's repeat length (its pitch period, 2-10 ms) and keep playing the last period
  const n=this.cn,h=this.hp,q=this.hq,at=k=>{const m=((this.hi-1-k)%n+n)%n;return h[m]+q[m];};   // k samples back from the newest
  let best=480,bs=-1e9;
  for(let P=96;P<=480;P++){let c=0,e1=0,e2=0;for(let k=0;k<240;k++){const u=at(k),v=at(k+P);c+=u*v;e1+=u*u;e2+=v*v;}const sc=c/Math.sqrt(e1*e2+1e-12);if(sc>bs){bs=sc;best=P;}}
  this.cp=best;for(let k=0;k<best;k++){const m=((this.hi-best+k)%n+n)%n;this.cl[k]=h[m];this.cr[k]=q[m];}
  this.ci=0;this.cg=1;this.covers++;this.port.postMessage({cov:this.covers});}
out(l,r){this.b[this.k*2]=l;this.b[this.k*2+1]=r;if(++this.k>=this.n){const o=this.b;this.b=new Float32Array(this.n*2);this.k=0;this.port.postMessage(o.buffer,[o.buffer]);}}
process(i){const x=i[0]||[],a=x[0],c=x[1]||a,L=128;
  while(this.pad>0){this.out(0,0);this.pad--;}   // a large gap (the sound engine stopped for a moment): filled once with silence
  let s=0;if(this.skip>0){s=Math.min(L,this.skip);this.skip-=s;}
  const hl=this.hl,hr=this.hr,T=TAPS;let f=this.fill;
  for(let j=s;j<L;j++){let l=a?a[j]:0,r=c?c[j]:0;
    // a dropout: the sound falls to digital nothing (below -94 dB) for a moment because the computer was too busy to hand over the
    // microphone's sound. Samples wait 32 places (0.7 ms) so a dropout is known before it goes out; then, after real sound, it is
    // covered by repeating the sound's last period (its pitch, so the join is seamless) for up to 80 ms, fading over the second half,
    // and the sound coming back is blended in over 1 ms. Longer than 80 ms is real silence (a mute) and stays silent.
    const dead=l<2e-5&&l>-2e-5&&r<2e-5&&r>-2e-5;this.dz=dead?this.dz+1:0;
    if(this.dz>this.D&&this.live&&!this.cov){this.cov=true;this.zr=0;this.cover();}
    const qi=this.qi,ol=this.ql[qi],or=this.qr[qi],od=this.qd[qi];this.ql[qi]=l;this.qr[qi]=r;this.qd[qi]=dead?1:0;this.qi=qi+1>=this.D?0:qi+1;
    l=ol;r=or;
    if(this.cov&&od){
      if(++this.zr>this.zmax){this.cov=false;this.live=false;l=0;r=0;}
      else{const h=this.zmax/2,g=this.zr<=h?1:(this.zmax-this.zr)/h;l=this.cl[this.ci]*g;r=this.cr[this.ci]*g;if(++this.ci>=this.cp)this.ci=0;this.cg=g;}
    }else{
      if(this.cov){this.cov=false;this.xf=48;}
      if(this.xf>0){const w=1-this.xf/48,g=this.cg;l=l*w+this.cl[this.ci]*g*(1-w);r=r*w+this.cr[this.ci]*g*(1-w);if(++this.ci>=this.cp)this.ci=0;this.xf--;}
      if(!od){this.live=true;this.hp[this.hi]=l;this.hq[this.hi]=r;if(++this.hi>=this.cn)this.hi=0;}
    }
    hl[f]=l;hr[f]=r;f++;}
  // write every outgoing sample whose 8 neighbours are in hand
  while(this.pos+T<=f){const ip=Math.floor(this.pos),fr=this.pos-ip,pf=fr*PH,p0=Math.floor(pf),w=pf-p0,o0=p0*T,o1=o0+T;let l=0,r=0;
    for(let t=0;t<T;t++){const k=TB[o0+t]*(1-w)+TB[o1+t]*w;l+=hl[ip+t]*k;r+=hr[ip+t]*k;}this.out(l,r);this.pos+=this.r;}
  const keep=Math.max(0,Math.floor(this.pos));if(keep>0){hl.copyWithin(0,keep,f);hr.copyWithin(0,keep,f);f-=keep;this.pos-=keep;}this.fill=f;
  return true;}}
registerProcessor("trmwo-pcm",P);`;
async function pcmStart(){
  pcmStop();const ctx=audio.ctx;
  if(!live.pcmReady){const url=URL.createObjectURL(new Blob([PCM_CODE],{type:"text/javascript"}));try{await ctx.audioWorklet.addModule(url);live.pcmReady=ctx;}finally{URL.revokeObjectURL(url);}}
  const node=new AudioWorkletNode(ctx,"trmwo-pcm",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[1]});
  const mute=ctx.createGain();mute.gain.value=0;
  /* the clock lock: count what has been sent, compare with the computer's clock, and steer the worklet gently */
  const K=live.lock={t0:0,sent:0,best:1e9,at:0,r:1,ms:0,ppm:0,fixes:0,skew:live.lockSkew||0},rate=ctx.sampleRate;
  const wall=()=>performance.now()*(1+K.skew/1e6);   // skew: only for testing the lock with a deliberately wrong clock
  node.port.onmessage=e=>{if(e.data&&e.data.cov){live.covers=e.data.cov;return;}const ws=live.ws;if(!ws||ws.readyState!==1)return;
    try{ws.send(new Blob([new Uint8Array([1]),e.data]));}catch{}
    const t=wall();if(!K.t0){K.t0=t;K.at=t;K.sent=0;return;}K.sent+=e.data.byteLength/8;
    const off=(t-K.t0)/1000-K.sent/rate;   // seconds the sound is behind the clock (+) or ahead of it (-)
    if(off<K.best)K.best=off;              // a busy moment delays a message; the least-delayed one in each window is the true figure
    if(t-K.at<4000)return;const o=K.best;K.best=1e9;K.at=t;K.ms=Math.round(o*1000);
    if(Math.abs(o)>.25){   // far out (the sound engine paused, or the computer slept): put it right at once
      const n=Math.round(Math.abs(o)*rate);node.port.postMessage(o>0?{pad:n}:{skip:n});K.fixes++;K.at=t+1500;return;}
    K.i=Math.max(-.0012,Math.min(.0012,(K.i||0)+o*.0015));   // remembers the steady difference between the two clocks, so the gap closes to zero
    const r=1-Math.max(-.002,Math.min(.002,o*.02+K.i));K.r=r;K.ppm=Math.round((1-r)*1e6);node.port.postMessage({r});};
  audio.sTap.connect(node);node.connect(mute);mute.connect(ctx.destination);live.pcm={node,mute};
}
function pcmStop(){const p=live.pcm;live.pcm=null;if(!p)return;try{p.node.port.onmessage=null;audio.sTap.disconnect(p.node);p.node.disconnect();p.mute.disconnect();}catch{}}
function pickStreamMime(){
  const enc=effEnc();
  const types=(enc==="software"||enc==="hardware"?["video/webm;codecs=vp8,opus","video/webm;codecs=h264,opus","video/webm"]:["video/webm;codecs=h264,opus","video/webm;codecs=vp8,opus","video/webm"])
    .concat(["video/mp4;codecs=avc1.640028,mp4a.40.2","video/mp4;codecs=avc1,mp4a.40.2","video/mp4"]);   // Safari makes MP4
  const type=types.find(t=>MediaRecorder.isTypeSupported(t))||"";return {type,h264:/h264|avc1|mp4/.test(type)};
}
// Chrome and Edge 128+ honour a keyframe interval for recordings; YouTube needs one at least every 4 s
function canKeyframe(){const m=navigator.userAgent.match(/(?:Chrome|Edg)\/(\d+)/);return !!m&&+m[1]>=128;}   // Safari: the helper re-encodes
async function startEncoder(resumedAt){
  const direct=live.direct!==undefined?live.direct:routeDirect();live.direct=direct;
  if(direct&&!live.mixer){try{await pcmStart();}catch(e){try{live.ws.send(JSON.stringify({type:"stop"}));}catch{}failLive("The Direct sound route couldn't start: "+e.message+". Choose Sound route: Standard.");return;}}
  const tracks=[...streamVideo().getVideoTracks(),...(direct?[]:(audio.sDest||audio.dest).stream.getAudioTracks())];
  const type=direct?live.mime.type.replace(/,\s*opus/,""):live.mime.type,pass=live.mime.h264&&canKeyframe()&&effEnc()!=="software"&&effEnc()!=="hardware";
  // when the helper passes the video straight on, the browser's bitrate is what viewers get; otherwise send extra so re-encoding stays clean
  const vbps=pass?streamKbps()*1000:Math.min(80e6,Math.max(5e6,streamKbps()*1500));
  let mr;try{mr=new MediaRecorder(new MediaStream(tracks),{mimeType:type,videoBitsPerSecond:vbps,...(direct?{}:{audioBitsPerSecond:192000}),videoKeyFrameIntervalDuration:2000});}
  catch(e){try{live.ws.send(JSON.stringify({type:"stop"}));}catch{}failLive("The browser couldn't start the stream encoder: "+e.message);return;}
  live.bytes=0;live.kbps=0;
  mr.ondataavailable=e=>{if(e.data.size&&live.ws&&live.ws.readyState===1){live.ws.send(direct?new Blob([new Uint8Array([0]),e.data]):e.data);live.bytes+=e.data.size;}};
  mr.start(100);live.mr=mr;live.start=resumedAt||now();setLive("live");$("#streamStats").textContent="On air to "+live.dests.map(d=>d.name).join(" + ")+". Waiting for the first figures…";
  if(resumedAt)toast("Back in touch with the stream helper. The program is on the stream again.",4000);
  else toast("You're live on "+live.dests.map(d=>d.name).join(" and ")+". It can take 10–20 seconds to appear.",5000);
}
/* say once per stream when the video is being made on the processor instead of a graphics chip: the usual reason a light PC struggles */
function encWarn(m){if(live.encWarned)return;
  const say=t=>{live.encWarned=true;toast("⚠ "+t,12000);X.log&&X.log("Encoder: "+t);};
  if(m.enc==="cpu")say("The stream is being made by the processor ("+(m.encName||"software")+"), because no graphics encoder was found. Expect high processor use; the Low-power profile helps. Updating the graphics driver can bring the graphics encoder back.");
  else if(m.enc==="browser"&&$("#streamEnc").value==="hardware")say("No graphics-card encoder was found on this computer, so the stream is sent as the app makes it (the lightest way) instead of being encoded a second time on the processor. To encode on the processor anyway, choose Video encoding: Processor only.");
  else if(m.enc==="browser"&&X.browserEnc&&X.browserEnc()===false)say("The app's own video encoder is running on the processor on this computer. Expect high processor use; the Low-power profile helps. Updating the graphics driver usually fixes this.");}
function endLive(){
  if(!live.ws||live.ws.readyState!==1){if(live.resuming){toast("Can't reach the stream helper right now, so the stream may still be running. Reconnecting; press End all again in a moment.",6000);return;}setLive("off");return;}
  setLive("ending");
  try{if(live.mr&&live.mr.state!=="inactive")live.mr.stop();}catch{}
  setTimeout(()=>{try{live.ws&&live.ws.send(JSON.stringify({type:"stop"}));}catch{}},500);
  setTimeout(()=>{if(live.state==="ending")endedLive();},9000);
}
for(const id of ["#btnLive","#btnLive2"]){const el=$(id);el&&el.addEventListener("click",e=>{if(live.state==="off"&&!X.PRE().go){e.stopImmediatePropagation();e.preventDefault();X.preOpen()();}},true);}
$("#btnLive").onclick=()=>goLive();$("#btnLive2").onclick=()=>goLive();
$("#btnLiveRest").onclick=()=>{const add=destinations().filter(x=>!dActive(x.id));if(!add.length){toast("Every ticked stream is already running.");return;}add.forEach(x=>toggleDest(x.id));};
$("#dNwOn").checked=false;   // the network output is started on its own (Outputs), never by Go live
DESTS.forEach(([k])=>$("#d"+k+"On").addEventListener("change",renderDests));renderDests();
return {live,DESTS,SHORT,setDestLogo,logoUi,destOf,nwUi,destinations,dState,dActive,destLight,destList,destReady,renderDests,railLive,toggleDest,setLive,renderStats,goLive,relayAddr,liveSend,drawStreamFeed,sfSet,endLive};
};
