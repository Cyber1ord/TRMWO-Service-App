/* TRMWO Service App: crash recovery
 * Loaded before the app (see index.html). The app calls TRMWO_recovery() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_recovery=function(X){
const TMO=X.TMO,OV=X.OV,store=X.store,tx=X.tx;
const inputsSnapshot=(...a)=>X.inputsSnapshot(...a),snapshot=(...a)=>X.snapshot(...a),byId=(...a)=>X.byId(...a),applySnapshot=(...a)=>X.applySnapshot(...a),inputsRestore=(...a)=>X.inputsRestore(...a),toast=(...a)=>X.toast(...a),finishTx=(...a)=>X.finishTx(...a),cutTo=(...a)=>X.cutTo(...a),renderInputs=(...a)=>X.renderInputs(...a),clkSet=(...a)=>X.clkSet(...a),tmoSet=(...a)=>X.tmoSet(...a),now=(...a)=>X.now(...a),tmPersist=(...a)=>X.tmPersist(...a),tmRender=(...a)=>X.tmRender(...a),renderTmList=(...a)=>X.renderTmList(...a),$=X.$;
/* ---------- v1.29 crash recovery: if the app closes unexpectedly, offer to put everything back ---------- */
const RCV={was:false,sig:"",inp:null,busy:false};
try{RCV.was=localStorage.getItem("trmwo-run")==="1";localStorage.setItem("trmwo-run","1");}catch{}
addEventListener("pagehide",()=>{try{localStorage.setItem("trmwo-run","0");}catch{}});   // a normal close or reload: not a crash
async function rcvSave(){
  if(RCV.busy)return;RCV.busy=true;
  try{
    localStorage.setItem("trmwo-run","1");   // still running (also covers a close that was cancelled)
    const sig=X.inputs().map(i=>i.id+":"+i.name+":"+i.type).join("|");
    if(sig!==RCV.sig||!RCV.inp){RCV.inp=(await inputsSnapshot()).list;RCV.sig=sig;}   // the heavy part only when the inputs changed
    const s=snapshot();s.inputs=RCV.inp;s.prog=byId(X.programId())?.name||"";s.pvw=byId(X.previewId())?.name||"";s.wasRec=!!X.rec().mr;s.wasLive=X.live().state==="live";s.at=Date.now();
    s.tm={idx:X.TM().idx,remain:X.TM().remain,running:X.TM().running};s.ov={clk:X.CLK().on,tmo:TMO.on,tk:!!OV.tk.on,pt:!!OV.pt.on};
    store.set("rcvSave",s);
  }catch(e){}
  RCV.busy=false;
}
setInterval(rcvSave,20000);setTimeout(rcvSave,15000);
async function rcvRestore(withRec){
  const s=store.get("rcvSave",null);if(!s)return;
  try{
    applySnapshot(s);
    if(Array.isArray(s.inputs)&&s.inputs.length){const failed=await inputsRestore(s.inputs);if(failed.length)toast("Couldn't reopen: "+failed.join(", ")+". Check the camera or file and add it again.",6000);}
    const P=X.inputs().find(i=>i.name===s.prog),V=X.inputs().find(i=>i.name===s.pvw);
    if(P){if(tx.active)finishTx();if(P.id!==X.programId())cutTo(P.id);}if(V&&V.id!==X.programId()){X.set_previewId(V.id);renderInputs();}
    if(s.ov){if(s.ov.clk)clkSet(true);if(s.ov.tmo)tmoSet(true);}
    if(s.tm&&X.tmSections()[s.tm.idx]){X.TM().idx=s.tm.idx;X.TM().remain=s.tm.remain-(s.tm.running?Date.now()-s.at:0);X.TM().running=!!s.tm.running;X.TM().last=now();tmPersist();tmRender();renderTmList();}
    toast("Restored: inputs, program, overlays and timer.",4000);
    if(withRec&&s.wasRec&&!X.rec().mr)setTimeout(()=>$("#btnRec").click(),600);
  }catch(e){toast("Couldn't restore everything: "+e.message,6000);}
}
function rcvAsk(){
  const s=store.get("rcvSave",null);if(!s||!RCV.was||Date.now()-s.at>12*3600e3)return;
  const when=new Date(s.at).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"});
  $("#rcvInfo").textContent=`The last saved state is from ${when}: ${(s.inputs||[]).length} input${(s.inputs||[]).length===1?"":"s"}, program “${s.prog||"none"}”${s.wasRec?", recording was running":""}${s.wasLive?", and the stream was live. If the helper is still streaming, it keeps going (viewers see the standby picture meanwhile)":""}.`;
  $("#rcvRecW").hidden=!s.wasRec;$("#rcvRec").checked=!!s.wasRec;
  $("#dlgRcv").showModal();
}
$("#rcvGo").onclick=()=>{const r=$("#rcvRec").checked;$("#dlgRcv").close();rcvRestore(r);};
$("#rcvNo").onclick=()=>{$("#dlgRcv").close();store.set("rcvSave",null);};
if(RCV.was){let n=0;const w=setInterval(()=>{const sp=document.querySelector("#splash");if(++n>80||!sp||getComputedStyle(sp).display==="none"){clearInterval(w);setTimeout(rcvAsk,800);}},500);}
return {RCV,rcvSave,rcvRestore,rcvAsk};
};
