/* Revival Studio: Super admin panel
 * Loaded before the app (see index.html). The app calls TRMWO_superadmin() once.
 * Opens with Ctrl+Shift+E (Cmd+Shift+E on a Mac). The key is fixed: it cannot be reassigned to anything else, and nothing else can take it.
 * Needs its own password (kept only as a salted hash on this computer). Inside: one switch that locks the menu arrangement and the layout. */
window.TRMWO_superadmin=function(X){
const $=X.$,store=X.store,toast=(...a)=>X.toast(...a);
const dlg=$("#dlgSa"),HOLD="saPass",LOCK="layoutLock";
const hash=async(p,salt)=>{const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("trmwo-superadmin:"+salt+":"+p));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");};
const get=()=>store.get(HOLD,null);
const say=(t,bad)=>{const m=$("#saMsg");m.textContent=t||"";m.className="hint"+(bad?" warn":"");};
let tries=0,wait=0;
const locked=()=>!!store.get(LOCK,false);
function applyLock(){
  const on=locked();document.body.classList.toggle("layoutlocked",on);
  const s=$("#layoutSel");if(s)s.disabled=on;
  if(on&&document.body.classList.contains("arranging")){const d=$("#arrDone");if(d)d.click();}
  const t=$("#saLockTxt");if(t)t.textContent=on?"Locked":"Unlocked";
  const b=$("#saLock");if(b){b.setAttribute("aria-pressed",String(on));b.textContent=on?"Unlock menu arrangement and layout":"Lock menu arrangement and layout";}
}
function show(which){["saGate","saSet","saMain"].forEach(id=>$("#"+id).hidden=id!==which);say("");
  if(which==="saGate"){$("#saPw").value="";setTimeout(()=>$("#saPw").focus(),30);}
  if(which==="saSet"){$("#saNew").value="";$("#saNew2").value="";setTimeout(()=>$("#saNew").focus(),30);}}
function open(){if(dlg.open)return;show(get()?"saGate":"saSet");applyLock();dlg.showModal();}
$("#saGo").onclick=async()=>{
  const g=get();if(!g)return;const now=Date.now();if(now<wait){say("Too many tries. Wait a few seconds.",true);return;}
  if(await hash($("#saPw").value,g.s)===g.h){tries=0;show("saMain");applyLock();}
  else{tries++;if(tries>=3){wait=Date.now()+5000*Math.min(tries-2,6);}say("Wrong password.",true);$("#saPw").value="";}
};
$("#saPw").addEventListener("keydown",e=>{if(e.key==="Enter")$("#saGo").click();});
$("#saSetGo").onclick=async()=>{
  const a=$("#saNew").value,b=$("#saNew2").value;
  if(a.length<6){say("Use at least 6 characters.",true);return;}
  if(a!==b){say("The two passwords are not the same.",true);return;}
  const s=crypto.getRandomValues(new Uint32Array(4)).join("-");store.set(HOLD,{s,h:await hash(a,s)});toast("Super admin password set. Keep it safe: it cannot be recovered.",4000);show("saMain");applyLock();
};
$("#saNew2").addEventListener("keydown",e=>{if(e.key==="Enter")$("#saSetGo").click();});
$("#saLock").onclick=()=>{store.set(LOCK,!locked());applyLock();toast(locked()?"Menu arrangement and layout are locked.":"Menu arrangement and layout are unlocked.",2500);};
$("#saChg").onclick=()=>show("saSet");
$("#sa2Close").onclick=()=>dlg.close();
dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close();});
dlg.addEventListener("close",()=>{$("#saPw").value="";$("#saNew").value="";$("#saNew2").value="";});
/* the fixed key: it always opens this panel and nothing else, whatever the key settings say */
const isKey=e=>(e.ctrlKey||e.metaKey)&&e.shiftKey&&!e.altKey&&(e.code==="KeyE"||(e.key||"").toLowerCase()==="e");
window.addEventListener("keydown",e=>{if(!isKey(e))return;e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)open();},true);
applyLock();
return {open,locked,applyLock,KEY:"Ctrl+Shift+E"};
};
