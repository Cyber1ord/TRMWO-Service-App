/* TRMWO Service App: more RTMP servers and stream quality
 * Loaded before the app (see index.html). The app calls TRMWO_rtmp() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_rtmp=function(X){
const store=X.store,NET=X.NET,pgm=X.pgm,layA=X.layA,layB=X.layB,streams=X.streams;
const $=X.$,renderDests=(...a)=>X.renderDests(...a),toggleDest=(...a)=>X.toggleDest(...a),toast=(...a)=>X.toast(...a),destinations=(...a)=>X.destinations(...a),streamOpen=(...a)=>X.streamOpen(...a),endLive=(...a)=>X.endLive(...a),setFrameRate=(...a)=>X.setFrameRate(...a);
/* ---------- more RTMP servers: as many as needed, each with its own name, key, quality, light and Start/Stop ---------- */

const xdSave=()=>store.set("xDests",X.XD());
function xdBlock(x){
  const k=x.k,id=k.toLowerCase(),tpl=$('.dest[data-dest="cu"]').cloneNode(true);
  tpl.dataset.dest=id;tpl.classList.add("xd");
  tpl.querySelectorAll("[id]").forEach(el=>{el.id=el.id.replace(/^dCu/,"d"+k);});
  tpl.querySelectorAll("[data-reveal]").forEach(el=>el.dataset.reveal=el.dataset.reveal.replace(/^dCu/,"d"+k));
  tpl.querySelector("[data-sdst]").dataset.sdst=id;tpl.querySelector("[data-sdst]").textContent="Off";
  const sb=tpl.querySelector("[data-sdbtn]");sb.dataset.sdbtn=id;sb.textContent="▶ Start";sb.classList.remove("red");
  const nm=document.createElement("input");nm.className="inp xdname";nm.id="d"+k+"Name";nm.value=x.name;nm.placeholder="Name, e.g. Mixlr";nm.setAttribute("aria-label","Server name");
  tpl.querySelector("b").replaceWith(nm);
  const cb=tpl.querySelector("#d"+k+"On");cb.setAttribute("aria-label","Stream to "+x.name);
  const del=document.createElement("button");del.type="button";del.className="btn sm xddel";del.textContent="Remove";del.title="Remove this server";
  tpl.querySelector(".sdctl").appendChild(del);
  const url=tpl.querySelector("#d"+k+"Url"),key=tpl.querySelector("#d"+k+"Key"),q=tpl.querySelector("#d"+k+"Q"),a=tpl.querySelector("#d"+k+"A");
  url.value=store.get("f:d"+k+"Url","");url.placeholder="rtmp://… or rtmps://…";key.value=store.get("k:d"+k+"Key","");key.type="password";
  cb.checked=!!store.get("f:d"+k+"On",true);if(q)q.value=store.get("f:d"+k+"Q","");if(a)a.value=store.get("f:d"+k+"A","");
  for(const [el,sk] of [[url,"f:d"+k+"Url"],[q,"f:d"+k+"Q"],[a,"f:d"+k+"A"]])if(el){const sv=()=>store.set(sk,el.value);el.addEventListener("input",sv);el.addEventListener("change",sv);}
  key.addEventListener("input",()=>store.set("k:d"+k+"Key",key.value));
  cb.addEventListener("change",()=>{store.set("f:d"+k+"On",cb.checked);renderDests();upNeed();});
  q&&q.addEventListener("change",upNeed);
  nm.addEventListener("input",()=>{x.name=nm.value.trim()||"Server";xdSave();const e=X.DESTS().find(d=>d[0]===k);if(e)e[1]=x.name;X.SHORT()[id]=x.name;cb.setAttribute("aria-label","Stream to "+x.name);$("#sdTop")._sig="";renderDests();});
  tpl.querySelector("[data-reveal]").onclick=e=>{const i=key;i.type=i.type==="password"?"text":"password";e.target.textContent=i.type==="password"?"Show":"Hide";};
  sb.onclick=()=>toggleDest(id);
  del.onclick=()=>{if(X.dActive()(id)){toast("Stop this stream first, then remove it.");return;}
    if(!confirmInline(del,"Remove?"))return;
    X.set_XD(X.XD().filter(y=>y.k!==k));xdSave();const i=X.DESTS().findIndex(d=>d[0]===k);if(i>=0)X.DESTS().splice(i,1);delete X.SHORT()[id];
    ["f:d"+k+"Url","f:d"+k+"On","f:d"+k+"Q","f:d"+k+"A","k:d"+k+"Key"].forEach(sk=>store.set(sk,null));tpl.remove();$("#sdTop")._sig="";renderDests();upNeed();};
  return tpl;
}
// two clicks to remove (no browser pop-up)
function confirmInline(b,txt){if(b._arm&&Date.now()-b._arm<3000)return true;b._arm=Date.now();const old=b.textContent;b.textContent=txt;b.classList.add("red");setTimeout(()=>{b.textContent=old;b.classList.remove("red");b._arm=0;},3000);return false;}
function xdMount(x){X.DESTS().splice(X.DESTS().length-1,0,[x.k,x.name]);X.SHORT()[x.k.toLowerCase()]=x.name;$("#xDests").appendChild(xdBlock(x));}
X.XD().forEach(xdMount);
$("#xdAdd").onclick=()=>{const n=1+X.XD().reduce((m,x)=>Math.max(m,+x.k.slice(1)||0),0),x={k:"X"+n,name:"Server "+(X.XD().length+1)};
  X.XD().push(x);xdSave();store.set("f:d"+x.k+"On",true);xdMount(x);renderDests();upNeed();
  const el=$("#d"+x.k+"Name");el.focus();el.select();el.closest(".dest").scrollIntoView({block:"nearest"});};
// how much upload the ticked servers need together
function upNeed(){const el=$("#upNeed");if(!el)return;const ds=destinations(),ak=+$("#streamAk").value||160;
  const kb=ds.reduce((t,d)=>t+(d.kbps||streamKbps())+(d.akbps||ak),0),n=ds.length;
  if(!n){el.textContent="";return;}
  const have=NET&&NET.up?NET.up*8/1000:0;
  el.textContent=`${n} stream${n>1?"s":""} ticked: about ${(kb/1000).toFixed(1)} Mbps of upload needed together${n>2?". If your internet is slow, stream once to a service like Restream and let it send to the others":""}.`;
  el.classList.toggle("warn",n>1&&X.live().state==="live"&&have>0&&have<kb*.9);}
["#streamQ","#streamKbps","#streamAk"].forEach(id=>$(id).addEventListener("change",upNeed));
X.DESTS().forEach(([k])=>{const c=$("#d"+k+"On");c&&c.addEventListener("change",upNeed);});
setInterval(()=>{if(streamOpen())upNeed();},3000);upNeed();

$("#btnEndOk").onclick=()=>{$("#dlgEnd").close();endLive();};
/* stream quality: resolution, frame rate, bitrate */
const RATES={360:[[600,"Low · 0.6 Mbps"],[900,"Recommended · 0.9 Mbps"],[1300,"High · 1.3 Mbps"]],480:[[1000,"Low · 1 Mbps"],[1500,"Recommended · 1.5 Mbps"],[2200,"High · 2.2 Mbps"]],720:[[2500,"Low · 2.5 Mbps (mobile data)"],[4000,"Recommended · 4 Mbps"],[6000,"High · 6 Mbps"]],
  1080:[[4500,"Low · 4.5 Mbps"],[6000,"Recommended · 6 Mbps"],[9000,"High · 9 Mbps"]],
  1440:[[9000,"Low · 9 Mbps"],[13000,"Recommended · 13 Mbps"],[18000,"High · 18 Mbps"]],
  2160:[[20000,"Low · 20 Mbps"],[30000,"Recommended · 30 Mbps"],[45000,"High · 45 Mbps"]]};
function resHeight(){return +($("#streamRes").value.split("x")[1])||1080;}
function rateList(){const f=(+$("#streamFps").value||30)>30?1.5:1;return RATES[resHeight()].map(([k,l])=>[Math.round(k*f/500)*500,f>1?l.replace(/[\d.]+ Mbps/,()=>(Math.round(k*f/500)*500/1000)+" Mbps"):l]);}
function fillRates(){
  const sel=$("#streamQ"),prev=sel.value,list=rateList();
  sel.innerHTML=list.map(([k,l])=>`<option value="${k}">${l}</option>`).join("")+'<option value="custom">Custom…</option>';
  sel.value=list.some(([k])=>String(k)===prev)||prev==="custom"?prev:String(list[1][0]);
  qualityUi();
}
function streamKbps(){return $("#streamQ").value==="custom"?Math.max(1000,Math.min(60000,+$("#streamKbps").value||6000)):+$("#streamQ").value;}
function qualityUi(){
  $("#customWrap").hidden=$("#streamQ").value!=="custom";
  const kb=streamKbps(),h=resHeight(),notes=[`Needs an upload speed of at least ${Math.ceil(kb*1.3/1000)} Mbps.`];
  if(h>1080&&$("#streamCap")?.checked!==false)notes.push("Above 1080p: it will be lowered to 1080p when you go live (change this with the tick box below).");if(h>1080)notes.push("Facebook only takes up to 1080p, so it automatically gets its own Full HD copy while YouTube gets the full picture.");
  if(h>=1440)notes.push("2K and 4K need a powerful computer. Cameras below this resolution are scaled up.");
  if((+$("#streamFps").value)>30)notes.push("60 fps needs more computer power and bitrate.");
  {const e=$("#streamEnc").value;if(e==="hardware"||e==="software")notes.push("For the cleanest sound choose \"Browser encodes, helper passes it on\": with the graphics card or processor the helper has to decode and re-encode the picture too, and when it falls behind the sound can crackle.");}
  $("#qualityHint").textContent=notes.join(" ");
}
let appliedRes="";
function applyProgramRes(){
  const [w,h]=$("#streamRes").value.split("x").map(Number),fps=+$("#streamFps").value||30,key=w+"x"+h+"@"+fps;
  if(key===appliedRes)return;
  if(X.live().state!=="off"||X.rec().mr){toast("End the stream and recording before changing the resolution or frame rate.");const [aw,ah]=[pgm.width,pgm.height];$("#streamRes").value=aw+"x"+ah;fillRates();return;}
  appliedRes=key;pgm.width=w;pgm.height=h;layA.width=layB.width=w;layA.height=layB.height=h;X.fitCache().clear();
  if(X._pgmStream()){X._pgmStream().getTracks().forEach(tr=>tr.stop());X.set__pgmStream(null);streams.program=null;}
  setFrameRate(fps);
}
$("#streamRes").addEventListener("change",()=>{fillRates();applyProgramRes();});
$("#streamFps").addEventListener("change",()=>{fillRates();applyProgramRes();});
$("#streamQ").addEventListener("change",qualityUi);$("#streamKbps").addEventListener("input",qualityUi);
$("#streamEnc").addEventListener("change",qualityUi);qualityUi();
fillRates();applyProgramRes();

function helperHttp(){const v=($("#relayUrl").value.trim()||"ws://localhost:8090");
  // served by the app's own helper (the installed app): talk to the address the page came from, whatever port it uses
  if(/^(?:ws|http)s?:\/\/(?:localhost|127\.0\.0\.1):8090\/?$/i.test(v)&&/^https?:$/.test(location.protocol)&&/^(?:localhost|127\.0\.0\.1)$/.test(location.hostname))return location.origin;
  return v.replace(/^ws/i,"http").replace(/\/+$/,"");}
async function checkHelper(){
  const msg=$("#helperMsg"),ban=$("#helperBanner");
  msg.textContent="Checking for the stream helper…";
  try{const ctl=new AbortController();setTimeout(()=>ctl.abort(),2500);
    const r=await fetch(helperHttp()+"/health",{signal:ctl.signal});const j=await r.json();
    msg.innerHTML=(j.desktop?"<b>Streaming is built in.</b> ":"<b>Stream helper is running.</b> ")+(j.live?"A stream is on air.":"Ready to go live.")+(j.hw&&j.hw!=="checking"?` Graphics-card encoding is available (${j.hw}).`:j.hw===""?" No graphics-card encoder found; the browser or processor will encode.":"");ban.style.borderColor="#2fbf7166";}
  catch{msg.innerHTML="<b>Stream helper not found.</b> Press <b>Start helper</b> at the top of the app (installed app), or double-click <b>Start TRMWO (Windows).bat</b> / run <code>node stream-helper.js</code>.";ban.style.borderColor="";}
}
return {upNeed,resHeight,fillRates,streamKbps,qualityUi,applyProgramRes,helperHttp,checkHelper};
};
