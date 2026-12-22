/* Revival Studio: the system monitor: processor, memory, frames, encoders, disk, graphics card
 * Loaded before the app (see index.html). The app calls TRMWO_sysmon() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_sysmon=function(X){
/* what a slow job means, in plain words: a platform's sender is held back by the internet; the encoder, the lower-quality copy and the
   recorder by the computer */
const slowWhy=l=>{l=String(l||"");
  if(/^Sender: /.test(l))return "Slower than real time: the internet can't carry "+l.slice(8)+" at this quality right now. Automatic quality lowers it by itself.";
  if(/^Lower-quality copy/.test(l))return "Slower than real time: the computer can't make this copy fast enough. Close other programs, or lower those platforms further.";
  if(/^Stream encoder/.test(l))return "Slower than real time: the computer can't encode the stream fast enough. RS sends fewer pictures a second to keep the sound clean; lower the stream quality or close other programs.";
  if(/^Recorder|^Sound backup/.test(l))return "Slower than real time: the computer or its disk can't keep up with the recording. Close other programs, or record to a faster disk.";
  return "Slower than real time: close other programs, or lower the quality.";};
const PERF=X.PERF,PF=X.PF,ECO=X.ECO;const sysmonOv={};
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
    for(const d of (X.dests?X.dests():[]))rows.push({k:"Stream: "+d.name,v:d.text+(d.kbps?" · "+Math.round(d.kbps)+" kbps":""),bar:null,c:d.light==="bad"?"bad":d.light==="weak"?"warn":"ok",note:d.note||(d.light==="good"?"Going out without trouble":"")});
    const used=1-j.mem.free/j.mem.total;rows.push({k:"Memory",v:`${gb(j.mem.total-j.mem.free)} of ${gb(j.mem.total)}`,bar:used*100,c:lvl(used*100,85,93),note:used>.93?"Almost full: close other programs.":`${gb(j.mem.free)} free`});
    if(j.gpu)rows.push({k:"Graphics card"+(j.gpu.name?" ("+j.gpu.name+")":""),v:(j.gpu.util!=null?Math.round(j.gpu.util)+"%":"")+(j.gpu.temp?` · ${j.gpu.temp} °C`:""),bar:j.gpu.util,c:lvl(Math.max(j.gpu.util||0,(j.gpu.temp||0)>=85?100:0),80,92),note:(j.gpu.temp||0)>=85?"Running hot: check the computer's fans.":""});
    for(const p of j.procs)rows.push({k:p.label,v:(p.speed!=null?p.speed.toFixed(2)+"x":"…")+(p.cpu!=null?` · CPU ${Math.round(p.cpu)}%`:""),bar:p.speed!=null?Math.min(100,p.speed*100):null,c:p.speed==null?"":p.speed<.9?"bad":p.speed<.98?"warn":"ok",note:p.speed!=null&&p.speed<.98?slowWhy(p.label):"1.00x = keeping up"});
    if(j.disk){const kb=(streamKbps?streamKbps():6000)+192,left=j.disk.free*8/1000/kb;
      rows.push({k:"Recording space",v:gb(j.disk.free)+" free",bar:100*(1-j.disk.free/j.disk.total),c:left<1200?"bad":left<3600?"warn":"ok",note:`About ${hm(left)} of recording left at the current quality`});}
  }
  {const g=gpuInfo();rows.push({k:"Graphics card drawing the app",v:g.soft?"OFF (software)":"On",bar:null,c:g.soft?"bad":"ok",note:g.soft?"Turn on graphics acceleration in Edge or Chrome settings (System), then restart the app.":g.name});}
  {const BL=window.TRMWO_BAL;if(BL){const B=BL.B,t=B.tier==="card"?"Graphics card":B.tier==="built-in"?"Built-in graphics":B.tier==="none"?"Processor only":"Graphics";
    rows.push({k:"Sharing the work",v:t+(B.lvl?" · "+(B.lvl>=2?"Eco":"Light"):""),bar:null,c:B.tier==="none"||B.lvl>=2?"warn":"ok",note:B.lvl?BL.levels[B.lvl]+(B.why?" — "+B.why:""):"Drawing on the "+(B.tier==="none"?"processor":"graphics chip")+"; side pictures at full speed"});}}
  {const G=window.TRMWO_GLE;if(G){const st=G.state(),A=st.auto,use=st.using==="webgl"?"WebGL":"Standard";let note;
    if(G.noGpu())note="No working graphics chip: Standard is always used (WebGL would be imitated in software)";
    else if(st.mode==="auto")note=A?`Measured here: Standard ${A.std} ms, WebGL ${A.gl==null?"could not start":A.gl+" ms"}; the faster one is used`:"Will measure both engines the first time a camera is on the program while you are off air";
    else if(st.mode==="on")note=st.active?"Cameras and most transitions drawn on the graphics chip in one pass":st.why||"WebGL could not start; the Standard engine is drawing";
    else note="Set to Standard";
    rows.push({k:"Picture engine",v:(st.mode==="auto"?"Automatic · ":"")+(st.mode==="auto"&&!A&&!G.noGpu()?"Standard for now":use)+(st.mode==="on"&&!st.active?" (WebGL stopped)":""),bar:null,c:st.mode==="on"&&!st.active?"warn":"ok",note});}}
  {const O=window.TRMWO_OVC;if(O){const st=O.stats(),L=sysmonOv,dd=st.draws-(L.d||0),dh=st.hits-(L.h||0);L.d=st.draws;L.h=st.hits;const pc=dd>0?Math.round(100*dh/dd):0;
    rows.push({k:"Overlays drawn once, reused",v:st.on?pc+"% of frames":"Off",bar:null,c:"",note:!st.on?"Switched off":pc?"The overlays on screen have not changed, so the finished picture is reused instead of drawing it again":"Nothing heavy and unchanged on screen right now (lower bars are simply drawn; moving overlays are drawn each frame)"});}}
  {// sound slips. 1: what is really sent to each platform. 2: the clock lock between the sound card and the stream. 3: the sound inputs' own lock, when it is switched on
    for(const d of (X.dests?X.dests():[])){const q=d.snd;if(!q)continue;const n=q.holes+q.stalls;
      rows.push({k:"Sound sent to "+d.name,v:n?`${q.holes} hole${q.holes===1?"":"s"} · ${q.stalls} hold-up${q.stalls===1?"":"s"}`:"unbroken",bar:null,c:n>=3?"bad":n?"warn":"ok",
        note:n?`Last one at ${q.last}. Since this connection started.`:"No piece of sound missing or late since this connection started. (It does not judge the sound itself: a crackle already in the mix still counts as unbroken.)"});}
    const S=X.soundSlips?X.soundSlips():null;
    if(S&&S.mix){const m=S.mix,off=Math.abs(m.ms||0)>=40,n=(m.fixes||0)+(m.covers||0),sg=v=>(v>0?"+":"")+(v||0);
      rows.push({k:"Sound slips (sound card to stream)",v:m.counts?`${n} slip${n===1?"":"s"}`:off?"correcting":"holding",bar:null,c:m.counts&&n>=3?"bad":n||off?"warn":"ok",
        note:`${off?"Correcting":"In step"}: ${sg(m.ms)} ms, ${sg(m.ppm)} ppm${m.fixes?` · ${m.fixes} jump${m.fixes>1?"s":""} put right`:""}${m.covers?` · ${m.covers} short dropout${m.covers>1?"s":""} covered`:""}${m.counts?"":" · straight from the mixer"}`});}
    if(S&&S.lockOn){const g=S.inputs.reduce((a,x)=>a+(x.under||0),0),k=S.inputs.reduce((a,x)=>a+(x.over||0),0);
      rows.push({k:"Sound slips (sound inputs)",v:S.inputs.length?`${g} gap${g===1?"":"s"} · ${k} skip${k===1?"":"s"}`:"waiting for an input",bar:null,c:!S.inputs.length?"":g+k>=3?"bad":g+k?"warn":"ok",
        note:S.inputs.map(x=>`${x.name}: ${x.ppm>=0?"+":""}${x.ppm} ppm, ${x.under} gaps, ${x.over} skips`).join(" · ")||"The count starts when a sound input starts"});}
    else if(S)rows.push({k:"Sound slips (sound inputs)",v:"not counted",bar:null,c:"",note:"The sound lock for inputs is off (Stream settings → Quality & backup)"});}
  rows.push({k:"Picture: frames per second",v:`${PERF.fps||0} of ${tgt}`,bar:100*(PERF.fps||0)/tgt,c:(PERF.fps||0)<tgt*.6?"bad":(PERF.fps||0)<tgt*.88?"warn":"ok",note:drops?`${Math.round(drops)} frames dropped in the last minute`:"No dropped frames in the last minute"});
  {const ks=Object.keys(PF.avg).sort((a,b)=>PF.avg[b]-PF.avg[a]),tot=ks.reduce((a,k)=>a+PF.avg[k],0);
   rows.push({k:"This app's own work (one core)",v:tot.toFixed(1)+"%",bar:tot,c:lvl(tot,60,90),note:ECO.on?"Eco mode is on":"Biggest first; Eco mode lowers the small ones"});
   for(const k of ks.slice(0,5))rows.push({k:"   · "+k,v:PF.avg[k].toFixed(1)+"%",bar:Math.min(100,PF.avg[k]),c:"",note:""});}
  rows.push({k:"Render time per frame",v:(PERF.avg||0).toFixed(1)+" ms",bar:100*(PERF.avg||0)/(1000/tgt),c:lvl(100*(PERF.avg||0)/(1000/tgt),60,90),note:`A frame has ${(1000/tgt).toFixed(0)} ms at ${tgt} fps`});
  if(performance.memory)rows.push({k:"App memory (browser)",v:gb(performance.memory.usedJSHeapSize),bar:100*performance.memory.usedJSHeapSize/performance.memory.jsHeapSizeLimit,c:"",note:""});
  if(!SYS.ok)rows.push({k:"Processor, memory and encoders",v:"—",bar:null,c:"",note:"Shown when the app runs with its built-in server (the installed app)."});
  return rows;
}
function sysUi(){
  const p=$("#sysPill"),j=SYS.j;
  const rows=sysRows(),bad=rows.filter(r=>r.c==="bad"),warn=rows.filter(r=>r.c==="warn");
  const cls=bad.length?"slow":warn.length?"busy":"";
  setTxt(p,(SYS.ok&&j&&j.cpu!=null?"CPU "+Math.round(j.cpu)+"%":"CPU --")+(ECO.on?" ·ECO":""));
  // disk: free space where recordings go, and roughly how long you can still record
  {const dp=$("#diskPill");if(dp){const d=SYS.ok&&j&&j.disk;if(!d){setTxt(dp,"DISK --");dp.className="pill syspill";dp.title="Space left where recordings are saved (shown when the app runs with its built-in server)";}
    else{const kb=(streamKbps?streamKbps():6000)+192,left=d.free*8/1000/kb,dc=left<1200?"slow":left<3600?"busy":"";
      setTxt(dp,"DISK "+gb(d.free));if(dp._c!==dc){dp.className="pill syspill "+dc;dp._c=dc;}
      dp.title=`${gb(d.free)} free of ${gb(d.total)} where recordings are saved (${d.path}). About ${hm(left)} of recording at the current quality.${left<1200?" Almost full: free some space or choose another folder before recording.":""}`;}}}if(p._c!==cls){p.className="pill syspill "+cls;p._c=cls;}
  p.title=(bad[0]||warn[0])?(bad[0]||warn[0]).k+": "+((bad[0]||warn[0]).note||(bad[0]||warn[0]).v)+". Click for the system monitor.":"System monitor: click for processor, memory, encoders and disk";
  // a short warning when something turns red
  const w=bad[0]?bad[0].k:"";if(w&&w!==SYS.warn&&!$("#dlgSys").open)toast("⚠ "+bad[0].k+": "+(bad[0].note||bad[0].v),5000);SYS.warn=w;
  if($("#dlgSys").open){const box=$("#sysList");box.innerHTML="";
    for(const r of rows){const el=document.createElement("div");el.className="sysr "+r.c;
      el.innerHTML=`<div class="k"></div><div class="v"></div><div class="b"><i></i></div><div class="n"></div>`;
      el.querySelector(".k").textContent=r.k;el.querySelector(".v").textContent=r.v;el.querySelector(".n").textContent=r.note||"";
      const bi=el.querySelector(".b i");if(r.bar==null)el.querySelector(".b").style.visibility="hidden";else bi.style.width=Math.max(0,Math.min(100,r.bar)).toFixed(1)+"%";
      box.appendChild(el);}
    setTxt($("#sysAt"),SYS.ok?"Updated "+new Date().toLocaleTimeString([], {hour12:false}):"");}
}
$("#diskPill").onclick=()=>$("#sysPill").click();
$("#ecoSel").value=ECO.mode;$("#ecoSel").onchange=e=>ecoSet(e.target.value);{const g=$("#gleSel"),G=window.TRMWO_GLE;if(g&&G){g.value=G.state().mode;g.onchange=e=>{G.setMode(e.target.value);X.toast(e.target.value==="on"?"Picture engine: WebGL. The program is now put together on the graphics chip. Switch back here if anything looks wrong.":"Picture engine: Standard.",5000);};}}if(ECO.mode==="on")setTimeout(()=>{try{ecoApply(true);}catch(e){console.warn("eco",e);}},0);   /* after the whole page script has run: it uses parts defined further down */
$("#sysPill").onclick=()=>{$("#dlgSys").showModal();sysUi();sysPoll();};
$("#perfPill").style.cursor="pointer";$("#perfPill").onclick=()=>$("#sysPill").click();
return {SYS,gb,hm,sysUi};
};
