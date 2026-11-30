/* Revival Studio: internet backup (the settings box under Stream, and the pop-ups)
 * Loaded before the app (see index.html). The app calls TRMWO_netbackup() once.
 * The work is done by the helper (stream-helper.js, "internet backup"): it tests each connection, ties the stream to one that works,
 * and on Windows moves Wi-Fi to the backup Wi-Fi network when the main one has no internet. This file shows the settings, what is
 * happening now, and a pop-up whenever a connection changes. */
window.TRMWO_netbackup=function(X){
const $=X.$,toast=(...a)=>X.toast(...a),http=p=>X.helperHttp()+p;
const N={j:null,lastEv:0,first:true,profiles:[],win:false};
const post=(p,b)=>fetch(http(p),{method:"POST",headers:{"content-type":"application/json","x-trmwo":"clip"},body:JSON.stringify(b||{})}).then(r=>r.json());
async function poll(){try{const r=await fetch(http("/net-state"),{cache:"no-store"});if(!r.ok)return;N.j=await r.json();}catch{return;}
  const ev=N.j.ev;if(ev&&ev.id!==N.lastEv){if(!N.first&&Date.now()-ev.at<30000)toast("Internet: "+ev.text,ev.kind==="warn"?9000:7000);N.lastEv=ev.id;}N.first=false;ui();}
const esc=t=>String(t).replace(/[<&>"]/g,"");
function ui(){const box=$("#netBox");if(!box||!N.j)return;const j=N.j;
  $("#netOn").checked=!!j.on;$("#netPrefer").value=j.prefer||"lan";
  const now=j.ifs.map(i=>`${i.name===j.path?"● ":""}${i.kind==="wifi"?"Wi-Fi"+(j.wlan&&j.wlan.ssid?" “"+esc(j.wlan.ssid)+"”"+(j.wlan.signal?" "+j.wlan.signal+"%":""):""):"Cable ("+esc(i.name)+")"}: ${i.down?"no internet":i.ms>=0?i.ms+" ms":"testing"}`).join(" · ");
  $("#netNow").textContent=j.ifs.length?now+(j.ifs.length>1?" — ● the stream goes this way":""):"No network connection found.";
  $("#netMode").textContent=j.ifs.length>1?"Two connections: if one stops, the stream moves to the other with a pause of only 2–3 seconds.":
    j.ifs.length===1&&j.ifs[0].kind==="wifi"?(j.win?"Wi-Fi only: if it has no internet, Wi-Fi moves to the backup network. The stream pauses for about 5–15 seconds while it does.":"Wi-Fi only: moving between Wi-Fi networks by itself works on Windows."):"Plug in a network cable as well as Wi-Fi for a switch with no gap.";
  $("#netUse").disabled=j.ifs.filter(i=>!i.down).length<2;$("#netWifi").disabled=!j.win||!(j.wifiA&&j.wifiB);
  const lg=$("#netLog");lg.textContent=(j.log||[]).slice(0,4).map(e=>new Date(e.at).toTimeString().slice(0,5)+"  "+e.text).join("\n");lg.hidden=!(j.log||[]).length;}
async function profiles(){try{const r=await (await fetch(http("/net-profiles"),{cache:"no-store"})).json();N.profiles=r.profiles||[];N.win=!!r.win;}catch{}
  for(const id of ["#netWA","#netWB"]){const s=$(id),cur=N.j?(id==="#netWA"?N.j.wifiA:N.j.wifiB):"";s.innerHTML=`<option value="">${id==="#netWA"?"(the one it is on)":"(none)"}</option>`+N.profiles.map(p=>`<option>${esc(p)}</option>`).join("")+(cur&&!N.profiles.includes(cur)?`<option>${esc(cur)}</option>`:"");s.value=cur||"";}
  $("#netWifiRow").hidden=!N.win;$("#netNoWin").hidden=N.win;}
function wire(){if(!$("#netBox"))return;
  const save=()=>post("/net-cfg",{on:$("#netOn").checked,prefer:$("#netPrefer").value,wifiA:$("#netWA").value,wifiB:$("#netWB").value}).then(j=>{N.j=j;ui();}).catch(()=>toast("The internet backup needs the app's helper (the installed app).",5000));
  for(const id of ["#netOn","#netPrefer","#netWA","#netWB"])$(id).addEventListener("change",save);
  $("#netUse").onclick=async()=>{const j=N.j;if(!j)return;const o=j.ifs.find(i=>i.name!==j.path&&!i.down);if(!o)return;const r=await post("/net-switch",{to:o.name});if(r.error)toast(r.error,5000);else{N.j=r;ui();}};
  $("#netWifi").onclick=async()=>{const j=N.j;if(!j)return;const to=j.wlan&&(j.wlan.ssid===j.wifiB)?j.wifiA:j.wifiB;if(!to)return;await post("/net-switch",{wifi:true,to});toast("Moving Wi-Fi to “"+to+"”…",4000);};
  new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting))profiles();}).observe($("#netBox"));}
wire();setInterval(poll,4000);poll();
function open(){try{X.openDrawer("stream");}catch{}setTimeout(()=>{const t=document.querySelector('[data-ov="squal"]');if(t&&t.getAttribute("aria-selected")!=="true")t.click();setTimeout(()=>{const ad=$("#streamAdv");if(ad)ad.open=true;const b=$("#netBox");if(b)b.scrollIntoView({block:"center"});},200);},250);}   // the box is on the Quality & standby tab
return {poll,N,open};
};
