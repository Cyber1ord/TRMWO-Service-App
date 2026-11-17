/* Revival Studio: the system monitor: processor, memory, frames, encoders, disk, graphics card
 * Loaded before the app (see index.html). The app calls TRMWO_sysmon() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_sysmon=function(X){
const PERF=X.PERF,PF=X.PF,ECO=X.ECO;
const $=X.$,helperHttp=(...a)=>X.helperHttp(...a),streamKbps=(...a)=>X.streamKbps(...a),gpuInfo=(...a)=>X.gpuInfo(...a),setTxt=(...a)=>X.setTxt(...a),toast=(...a)=>X.toast(...a),ecoSet=(...a)=>X.ecoSet(...a),ecoApply=(...a)=>X.ecoApply(...a);
/* ---------- system monitor: processor, memory, frames, encoders, disk, graphics card ---------- */
const SYS={j:null,ok:false,fail:0,warn:""};
let sysBase=null;
async function sysPoll(){
  const detail=$("#dlgSys").open?1:0,folder=encodeURIComponent(($("#rcHDir")?.value||"").trim());
  for(const base of sysBase!=null?[sysBase]:["",helperHttp()]){
    try{const r=await fetch(`${base}/sys?detail=${detail}&folder=${folder}`,{cache:"no-store"});if(r.ok){SYS.j=await r.json();SYS.ok=true;SYS.fail=0;sysBase=base;sysUi();return;}}catch{}
  }
  SYS.fail++;if(SYS.fail>2){SYS.ok=false;sysBase=null;}sysUi();
}
setInterval(sysPoll,2000);setTimeout(sysPoll,800);
const gb=b=>b>=1e9?(b/1e9).toFixed(1)+" GB":(b/1e6).toFixed(0)+" MB";
const hm=sec=>{sec=Math.max(0,sec|0);const h=sec/3600|0,m=(sec/60|0)%60;return h?`${h} h ${m} min`:`${m} min`;};
function sysRows(){
  const j=SYS.j,rows=[],lvl=(v,a,r)=>v==null?"":v>=r?"bad":v>=a?"warn":"ok";
  const tgt=typeof X.targetFps()!=="undefined"?X.targetFps():30,drops=(PERF.drops||[]).reduce((a,b)=>a+b,0);
  if(SYS.ok&&j){
    rows.push({k:"Processor (whole computer)",v:j.cpu==null?"…":Math.round(j.cpu)+"%",bar:j.cpu,c:lvl(j.cpu,70,85),note:j.cpu>=85?"Very busy: lower the stream size or frame rate, or close other programs.":j.model?`${j.model}, ${j.cores} cores`:""});
    const tr=j.procs.reduce((a,p)=>a+(p.cpu||0),0)+(j.helper||0);
    rows.push({k:"TRMWO encoding and streaming",v:Math.round(tr)+"%",bar:tr,c:"",note:j.procs.length?"The helper and its "+j.procs.length+" encoder"+(j.procs.length>1?"s":"")+" (ffmpeg)":"Nothing encoding right now"});
    const used=1-j.mem.free/j.mem.total;rows.push({k:"Memory",v:`${gb(j.mem.total-j.mem.free)} of ${gb(j.mem.total)}`,bar:used*100,c:lvl(used*100,85,93),note:used>.93?"Almost full: close other programs.":`${gb(j.mem.free)} free`});
    if(j.gpu)rows.push({k:"Graphics card"+(j.gpu.name?" ("+j.gpu.name+")":""),v:(j.gpu.util!=null?Math.round(j.gpu.util)+"%":"")+(j.gpu.temp?` · ${j.gpu.temp} °C`:""),bar:j.gpu.util,c:lvl(Math.max(j.gpu.util||0,(j.gpu.temp||0)>=85?100:0),80,92),note:(j.gpu.temp||0)>=85?"Running hot: check the computer's fans.":""});
    for(const p of j.procs)rows.push({k:p.label,v:(p.speed!=null?p.speed.toFixed(2)+"x":"…")+(p.cpu!=null?` · CPU ${Math.round(p.cpu)}%`:""),bar:p.speed!=null?Math.min(100,p.speed*100):null,c:p.speed==null?"":p.speed<.9?"bad":p.speed<.98?"warn":"ok",note:p.speed!=null&&p.speed<.98?"Can't keep up: the stream or recording will stutter. Lower the quality or use the graphics card for encoding.":"1.00x = keeping up"});
    if(j.disk){const kb=(streamKbps?streamKbps():6000)+(+$("#streamAk")?.value||160),left=j.disk.free*8/1000/kb;
      rows.push({k:"Recording space",v:gb(j.disk.free)+" free",bar:100*(1-j.disk.free/j.disk.total),c:left<1200?"bad":left<3600?"warn":"ok",note:`About ${hm(left)} of recording left at the current quality`});}
  }
  {const g=gpuInfo();rows.push({k:"Graphics card drawing the app",v:g.soft?"OFF (software)":"On",bar:null,c:g.soft?"bad":"ok",note:g.soft?"Turn on graphics acceleration in Edge or Chrome settings (System), then restart the app.":g.name});}
  rows.push({k:"Picture: frames per second",v:`${PERF.fps||0} of ${tgt}`,bar:100*(PERF.fps||0)/tgt,c:(PERF.fps||0)<tgt*.6?"bad":(PERF.fps||0)<tgt*.88?"warn":"ok",note:drops?`${Math.round(drops)} frames dropped in the last minute`:"No dropped frames in the last minute"});
  {const ks=Object.keys(PF.avg).sort((a,b)=>PF.avg[b]-PF.avg[a]),tot=ks.reduce((a,k)=>a+PF.avg[k],0);
   rows.push({k:"This app's own work (one core)",v:tot.toFixed(1)+"%",bar:tot,c:lvl(tot,60,90),note:ECO.on?"Eco mode is on":"Biggest first; Eco mode lowers the small ones"});
   for(const k of ks.slice(0,5))rows.push({k:"   · "+k,v:PF.avg[k].toFixed(1)+"%",bar:Math.min(100,PF.avg[k]),c:"",note:""});}
  rows.push({k:"Render time per frame",v:(PERF.avg||0).toFixed(1)+" ms",bar:100*(PERF.avg||0)/(1000/tgt),c:lvl(100*(PERF.avg||0)/(1000/tgt),60,90),note:`A frame has ${(1000/tgt).toFixed(0)} ms at ${tgt} fps`});
  if(performance.memory)rows.push({k:"App memory (browser)",v:gb(performance.memory.usedJSHeapSize),bar:100*performance.memory.usedJSHeapSize/performance.memory.jsHeapSizeLimit,c:"",note:""});
  if(!SYS.ok)rows.push({k:"Processor, memory and encoders",v:"—",bar:null,c:"",note:"Shown when the app runs with its built-in server (the installed app)."});
  return [...soundRows(),{head:"Computer"},...rows];
}
/* ---------- sound monitor: what comes in to the mixer, what the stream encoder receives and makes, and what goes to each platform ---------- */
const kb=k=>k>=1000?(k/1000).toFixed(2).replace(/0$/,"")+" Mbps":Math.round(k)+" kbps";
function soundRows(){
  const out=[{head:"Sound"}],S=X.snd?X.snd():null,sr=X.sampleRate?X.sampleRate():48000,j=SYS.ok&&SYS.j?SYS.j.snd:null;
  const ins=(S&&S.strips||[]).filter(x=>x.key!=="master");
  if(!ins.length)out.push({k:"Sound coming in",v:"none",bar:null,c:"",note:"No sound source is in the mixer yet (add a microphone or a camera with sound in Sound)."});
  for(const x of ins){const db=x.db,lv=db<=-60?0:Math.min(100,(db+60)/60*100);
    out.push({k:"In: "+x.name,v:db<=-60?"silent":Math.round(db)+" dB",bar:lv,c:db>-3?"warn":"",note:`${(sr/1000).toFixed(sr%1000?1:0)} kHz, uncompressed into the mixer (${kb(sr*2*16/1000)} as 16-bit stereo)`+(db>-3?" · very hot: turn it down a little":"")});}
  if(!j){out.push({k:"Sound to the stream",v:"not live",bar:null,c:"",note:SYS.ok?"Shown while you are live: what the encoder receives and sends to each platform.":"Shown when the app runs with its built-in server (the installed app)."});return out;}
  out.push({k:"Into the stream encoder",v:j.direct?kb(j.inKbps):"≈ 192 kbps",bar:null,c:j.direct&&j.inKbps<100&&!j.standby?"warn":"ok",
    note:j.direct?`Direct route: uncompressed ${(sr/1000).toFixed(0)} kHz stereo from the app (stays on this computer)`+(j.inKbps<100&&!j.standby?" · little or no sound is arriving":""):"Standard route: Opus inside the app's recording, made into AAC by the encoder"});
  const quiet=j.aKbps<j.setKbps*.5;
  out.push({k:"Out of the encoder",v:kb(j.aKbps),bar:Math.min(100,100*j.aKbps/Math.max(1,j.setKbps)),c:"ok",
    note:`${j.codec}, 48 kHz, ${j.ch===1?"mono":"stereo"}, set to ${j.setKbps} kbps`+(quiet?" · lower while the sound is quiet: AAC spends fewer bits on silence":"")+` · picture ${kb(j.vKbps)}`});
  if(!j.dests.length)out.push({k:"To platforms",v:"none",bar:null,c:"",note:"No destination is running."});
  for(const d of j.dests){const a=d.akbps||j.aKbps,st=d.state;
    out.push({k:"→ "+d.name,v:kb(a)+" sound",bar:null,c:st==="live"?"ok":st==="falling behind"?"warn":"",
      note:(d.akbps?`Sound made again at ${d.akbps} kbps for this platform`:"Same sound as the encoder (copied, not made again)")+(d.out?` · ${kb(d.out)} in total`:"")+` · ${st}`});}
  return out;
}
function sysUi(){
  const p=$("#sysPill"),j=SYS.j;
  const rows=sysRows(),bad=rows.filter(r=>r.c==="bad"),warn=rows.filter(r=>r.c==="warn"&&!/^In: |^Into the stream|^→ /.test(r.k||""));
  const cls=bad.length?"slow":warn.length?"busy":"";
  setTxt(p,(SYS.ok&&j&&j.cpu!=null?"CPU "+Math.round(j.cpu)+"%":"CPU --")+(ECO.on?" ·ECO":""));
  // disk: free space where recordings go, and roughly how long you can still record
  {const dp=$("#diskPill");if(dp){const d=SYS.ok&&j&&j.disk;if(!d){setTxt(dp,"DISK --");dp.className="pill syspill";dp.title="Space left where recordings are saved (shown when the app runs with its built-in server)";}
    else{const kb=(streamKbps?streamKbps():6000)+(+$("#streamAk")?.value||160),left=d.free*8/1000/kb,dc=left<1200?"slow":left<3600?"busy":"";
      setTxt(dp,"DISK "+gb(d.free));if(dp._c!==dc){dp.className="pill syspill "+dc;dp._c=dc;}
      dp.title=`${gb(d.free)} free of ${gb(d.total)} where recordings are saved (${d.path}). About ${hm(left)} of recording at the current quality.${left<1200?" Almost full: free some space or choose another folder before recording.":""}`;}}}if(p._c!==cls){p.className="pill syspill "+cls;p._c=cls;}
  p.title=(bad[0]||warn[0])?(bad[0]||warn[0]).k+": "+((bad[0]||warn[0]).note||(bad[0]||warn[0]).v)+". Click for the system monitor.":"System monitor: click for processor, memory, encoders and disk";
  // a short warning when something turns red
  const w=bad[0]?bad[0].k:"";if(w&&w!==SYS.warn&&!$("#dlgSys").open)toast("⚠ "+bad[0].k+": "+(bad[0].note||bad[0].v),5000);SYS.warn=w;
  if($("#dlgSys").open){const box=$("#sysList");box.innerHTML="";
    for(const r of rows){if(r.head){const h=document.createElement("div");h.className="sysh";h.textContent=r.head;box.appendChild(h);continue;}
      const el=document.createElement("div");el.className="sysr "+r.c;
      el.innerHTML=`<div class="k"></div><div class="v"></div><div class="b"><i></i></div><div class="n"></div>`;
      el.querySelector(".k").textContent=r.k;el.querySelector(".v").textContent=r.v;el.querySelector(".n").textContent=r.note||"";
      const bi=el.querySelector(".b i");if(r.bar==null)el.querySelector(".b").style.visibility="hidden";else bi.style.width=Math.max(0,Math.min(100,r.bar)).toFixed(1)+"%";
      box.appendChild(el);}
    setTxt($("#sysAt"),SYS.ok?"Updated "+new Date().toLocaleTimeString([], {hour12:false}):"");}
}
$("#diskPill").onclick=()=>$("#sysPill").click();
$("#ecoSel").value=ECO.mode;$("#ecoSel").onchange=e=>ecoSet(e.target.value);if(ECO.mode==="on")setTimeout(()=>{try{ecoApply(true);}catch(e){console.warn("eco",e);}},0);   /* after the whole page script has run: it uses parts defined further down */
$("#sysPill").onclick=()=>{$("#dlgSys").showModal();sysUi();sysPoll();};
$("#perfPill").style.cursor="pointer";$("#perfPill").onclick=()=>$("#sysPill").click();
return {SYS,gb,hm,sysUi};
};
