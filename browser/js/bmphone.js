/* Phone (Blackmagic Camera): the card in the Add input window.
 * The native engine listens at rtmp://<this computer>:1936/live and the phone (Blackmagic Camera app) sends its picture to it.
 * This part draws the card (address, port, key, QR code, plain-English state) and starts or stops the listening.
 * window.TRMWO_bmphone.card(P, X): P is the pane to fill, X hands over {store, toast, helperHttp, inputs, addPhoneInput, removeInput}. */
(function(){
"use strict";
const PORT_DEFAULT=1936;   // 1935 is the Zoom / network input's
const esc=s=>String(s).replace(/[<>&"]/g,"");
const newKey=()=>{const a="abcdefghjkmnpqrstuvwxyz23456789",b=crypto.getRandomValues(new Uint8Array(16));return "rs-"+[...b].map(x=>a[x%a.length]).join("");};
const clock=ms=>{try{return new Date(ms).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});}catch{return "";}};
let seen=false;   // the phone has been connected at least once since this input was added (to say "stopped" rather than "waiting")

// the sentence for the state (plain English); pure, so the test can check it
function describe(eng,inp,es){
  if(!eng)return {t:"Stopped. Press “Start listening” and the phone can connect.",k:"stopped"};
  if(!inp)return {t:"Stopped. Press “Start listening” and the phone can connect.",k:"stopped"};
  if(!es)return {t:"Starting up…",k:"waiting"};
  if(es.error)return {t:/already used/i.test(es.error)?"This port is used by another program. Stop listening, pick another port, and start again.":"Can't listen: "+es.error+".",k:"problem"};
  if(es.state==="receiving"){seen=true;return {t:"Connected: receiving "+es.w+"×"+es.h+(es.fps?" at "+Math.round(es.fps)+" frames a second":"")+".",k:"connected"};}
  if(es.state==="refused")return {t:"A phone tried to connect with the wrong key"+(es.lastRefusedAt?" at "+clock(es.lastRefusedAt):"")+" and was turned away. Check the key on the phone.",k:"problem"};
  return {t:seen?"The phone stopped sending. Waiting for it to start again…":"Waiting for the phone…",k:"waiting"};
}

function drawQr(cv,text){
  const rows=window.TRMWO_QR?window.TRMWO_QR(text):null,x=cv.getContext("2d"),n=rows?rows.length:0,q=4,px=Math.max(3,Math.floor(220/(n+2*q)||3));
  cv.width=cv.height=(n+2*q)*px||220;x.fillStyle="#fff";x.fillRect(0,0,cv.width,cv.height);
  if(!rows){return false;}
  x.fillStyle="#000";for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(rows[r][c])x.fillRect((c+q)*px,(r+q)*px,px,px);return true;
}

function card(P,X){
  const store=X.store,have=()=>X.inputs().find(i=>i.bmd)||null;
  const eng=()=>!!(window.TRMWO_ENG&&window.TRMWO_ENG.on());
  const d=document.createElement("div");d.className="netin";
  d.innerHTML=`<div class="line"><label class="field" style="width:110px"><span>Port</span><input class="inp" id="bmPort" type="number" min="1024" max="65535"></label>
    <label class="field grow"><span>Stream key (like a password for the phone)</span><input class="inp" id="bmKey" spellcheck="false"></label>
    <button class="btn" id="bmNew" type="button" style="align-self:flex-end" title="Make a new key">New key</button></div>
    <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start;margin-top:8px">
      <canvas id="bmQr" width="220" height="220" style="background:#fff;border-radius:6px;max-width:100%" aria-label="QR code with the address and key"></canvas>
      <div class="grow" style="min-width:240px"><div class="niurl" id="bmUrl"></div><div class="hint" id="bmState" role="status" aria-live="polite"></div></div></div>
    <div class="hint"><b>On the iPhone:</b> open the Blackmagic Camera app, go to <i>Live stream</i> and choose a custom RTMP server. Type the <b>Server</b> and the <b>Key</b> shown here (or scan the picture), keep sound on the phone off, then start streaming. The phone and this computer must be on the same Wi-Fi or network.</div>
    <div class="hint">The first time, Windows asks if the engine may use the network: tick <b>Private networks</b>. The phone's sound is not used (the church sound comes from the mixer). If the phone stops or loses Wi-Fi, this waits and takes it again when it comes back.</div>`;
  P.appendChild(d);
  const port=d.querySelector("#bmPort"),key=d.querySelector("#bmKey"),url=d.querySelector("#bmUrl"),st=d.querySelector("#bmState"),qr=d.querySelector("#bmQr"),mk=d.querySelector("#bmNew");
  port.value=store.get("bmPort",PORT_DEFAULT);key.value=store.get("bmKey","")||newKey();store.set("bmKey",key.value);
  let ip="";
  const cleanKey=()=>key.value.replace(/[^\w-]/g,"");
  const server=()=>`rtmp://${ip||"this-computer"}:${+port.value||PORT_DEFAULT}/live`;
  const paint=()=>{
    const inp=have(),k=cleanKey();
    url.innerHTML=`Server: <code>${esc(server())}</code> &nbsp; Key: <code>${esc(k)}</code>`;
    drawQr(qr,server()+"/"+k);
    port.disabled=key.disabled=mk.disabled=!!inp;
    const es=inp&&window.TRMWO_ENG?window.TRMWO_ENG.inputStatus(inp.id):null;
    const s=describe(eng(),inp,es);st.textContent=s.t;st.dataset.state=s.k;st.style.color=s.k==="connected"?"#2e9e5b":s.k==="problem"?"#d9822b":"";
    go.textContent=inp?"Stop listening":"Start listening";go.disabled=!inp&&!eng();
    if(!eng()&&!inp)st.textContent="Turn on the native engine first (the phone input needs it). Until then, use Zoom / network.";
    if(!ip)url.insertAdjacentHTML("beforeend",`<div class="hint">Looking for this computer's network address…</div>`);
  };
  const go=document.createElement("button");go.type="button";go.className="btn primary";go.id="bmGo";
  go.onclick=()=>{
    const inp=have();
    if(inp){X.removeInput(inp.id);seen=false;paint();return;}
    key.value=cleanKey()||newKey();store.set("bmKey",key.value);store.set("bmPort",+port.value||PORT_DEFAULT);
    const a=X.addPhoneInput(+port.value||PORT_DEFAULT,key.value);if(a)X.toast("Listening for the phone. Start streaming from the Blackmagic Camera app.",3500);paint();
  };
  P.appendChild(go);
  port.onchange=()=>{store.set("bmPort",+port.value||PORT_DEFAULT);paint();};
  key.onchange=()=>{key.value=cleanKey()||newKey();store.set("bmKey",key.value);paint();};
  mk.onclick=()=>{key.value=newKey();store.set("bmKey",key.value);paint();};
  (async()=>{try{const j=await (await fetch(X.helperHttp()+"/ingest/state",{cache:"no-store"})).json();ip=(j&&j.ips&&j.ips[0])||"";}catch{}paint();})();
  paint();
  const t=setInterval(()=>{if(!d.isConnected){clearInterval(t);return;}paint();},1000);
}
window.TRMWO_bmphone={card,describe,drawQr};
})();
