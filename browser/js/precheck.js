/* Revival Studio: the pre-service check (camera, sound, helper, screens, stream key, upload, computer, disk, storage, Whisper, Bible)
 * Loaded before the app (see index.html). The app calls TRMWO_precheck() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_precheck=function(X){
const SND=X.SND,strips=X.strips;
const ensureAudio=(...a)=>X.ensureAudio(...a),$=X.$,openDrawer=(...a)=>X.openDrawer(...a),destOf=(...a)=>X.destOf(...a),fillRates=(...a)=>X.fillRates(...a),qualityUi=(...a)=>X.qualityUi(...a),applyProgramRes=(...a)=>X.applyProgramRes(...a),toast=(...a)=>X.toast(...a),streamKbps=(...a)=>X.streamKbps(...a),resHeight=(...a)=>X.resHeight(...a),helperHttp=(...a)=>X.helperHttp(...a),gb=(...a)=>X.gb(...a),hm=(...a)=>X.hm(...a),mtMB=(...a)=>X.mtMB(...a),saveBlob=(...a)=>X.saveBlob(...a),stamp=(...a)=>X.stamp(...a);
/* ---------- pre-service check ---------- */
const PRE={res:[],running:false};
async function preRun(){
  if(PRE.running)return;PRE.running=true;ensureAudio();const out=[],add=(id,name,c,msg,fix)=>out.push({id,name,c,msg,fix});
  const R="bad",Y="warn",G="ok";
  // camera
  {const cams=X.inputs().filter(i=>i.type==="camera");if(!cams.length)add("cam","Camera",Y,"No camera added yet.",["Add a camera",()=>$("#railAdd").click()]);
    else{const dead=cams.filter(c=>c.stream&&c.stream.getVideoTracks().every(t=>t.readyState!=="live"));add("cam","Camera",dead.length?R:G,dead.length?dead.map(c=>c.name).join(", ")+" lost its picture.":cams.length+" camera"+(cams.length>1?"s":"")+" working.");}}
  // sound
  {await new Promise(r=>setTimeout(r,700));const sig=SND.strips.some(s=>s.db>-70)||SND.L>-70;const hasMic=strips.size>0;
    add("snd","Sound",!hasMic?R:sig?G:Y,!hasMic?"No sound input found.":sig?"Sound is coming in.":"Sound inputs found but quiet: say something into the microphone.",["Open audio",()=>openDrawer("audio")]);
    add("loud","Loudness",SND.lufs<=-69?Y:SND.lufs>-12?R:G,SND.lufs<=-69?"Not measured yet (no sound).":SND.lufs.toFixed(1)+" LUFS (aim for -14 to -16).");}
  // helper
  const sj=await (async()=>{try{const r=await fetch((typeof X.recH()!=="undefined"&&X.recH().base||"")+"/sys?detail=0",{cache:"no-store"});return r.ok?await r.json():null;}catch{return null;}})();
  add("hlp","Helper (streaming engine)",sj?G:R,sj?"Running.":"Not answering. Streaming and recording need it. Restart the app.");
  // screens
  {const n=X.screenList().length;add("scr","Screens",n>=2?G:Y,n>=2?n+" screens found.":n===1?"Only one screen: the projector and stage timer can't be on separate screens.":"Screens not read yet.",["Open outputs",()=>openDrawer("outputs")]);}
  // stream key
  {const ds=X.DESTS().filter(([k])=>$("#d"+k+"On")?.checked).map(([k,n])=>({n,d:destOf(k,n)}));const bad=ds.filter(x=>!x.d.ok);
    add("key","Stream key",!ds.length?Y:bad.length?R:G,!ds.length?"No stream destination ticked.":bad.length?bad.map(x=>x.n).join(", ")+": address or key missing.":ds.map(x=>x.n).join(", ")+" ready.",["Stream settings",()=>$("#btnStreamSet").click()]);}
  // can this computer reach each stream address? (opens a connection only: no video is sent and the key never leaves the app)
  {const ds=X.DESTS().filter(([k])=>$("#d"+k+"On")?.checked).map(([k,n])=>({n,d:destOf(k,n)})).filter(x=>x.d.ok&&/^rtmps?:/i.test(x.d.url));
    for(const x of ds){let j=null;try{j=await (await fetch(helperHttp()+"/preflight?what=dest&url="+encodeURIComponent(x.d.url),{headers:{"x-trmwo":"preflight"},cache:"no-store"})).json();}catch{}
      const slow=j&&j.ok&&(j.tcp||0)>400;
      add("dst"+x.d.id,x.n+" reachable",!j?Y:!j.ok?R:slow?Y:G,!j?"The helper didn't answer.":!j.ok?j.error:`Reached ${j.host}${j.proto==="rtmps"?" (secure connection works)":""} in ${j.tcp} ms.${slow?" That is slow: expect delay and dropped frames.":" Only the connection was tested: the key is checked when you go live."}`,["Stream settings",()=>$("#btnStreamSet").click()]);}}
  // upload speed (every ticked destination is its own upload: two streams need twice as much)
  const nDest=Math.max(1,X.DESTS().filter(([k])=>$("#d"+k+"On")?.checked).length);
  const lower720=()=>{$("#streamRes").value="1280x720";$("#streamFps").value="30";fillRates();const o=[...$("#streamQ").options].find(x=>+x.value===4000);if(o)$("#streamQ").value="4000";else{$("#streamQ").value="custom";$("#streamKbps").value=4000;}qualityUi();try{applyProgramRes();}catch{}toast("Stream set to 720p at 4 Mbps. Check the pre-service list again.",4000);};
  {let sp=null;try{sp=await (await fetch((typeof X.recH()!=="undefined"&&X.recH().base||"")+"/upspeed",{cache:"no-store"})).json();}catch{}
    const one=((streamKbps?streamKbps():6000)+160)/1000,need=one*1.5*nDest;
    const lowFx=resHeight()>720?["Lower to 720p",lower720]:["Stream settings",()=>$("#btnStreamSet").click()];
    add("up","Upload speed",!sp||!sp.ok?Y:sp.mbps<need?R:sp.mbps<need*1.5?Y:G,!sp||!sp.ok?"Could not measure (is the internet connected?).":`${sp.mbps} Mbps up${sp.ping?" · ping "+sp.ping+" ms":""}. ${nDest>1?nDest+" streams (one upload each) need":"The stream needs"} about ${need.toFixed(1)} Mbps with a safety margin.${sp.mbps<need*1.5?" Lower the quality or send to fewer places.":""}`,sp&&sp.ok&&sp.mbps<need*1.5?lowFx:undefined);}
  // computer: who does the encoding, and is the picture too big
  {let hw="";try{hw=(await (await fetch(helperHttp()+"/health",{cache:"no-store"})).json()).hw||"";}catch{}
    const h=resHeight(),fps=+$("#streamFps").value||30,enc=$("#streamEnc").value,cap=$("#streamCap")?.checked!==false;
    const soft=enc==="software"||(enc==="auto"&&!hw);let c=G,m=`${h}p at ${fps} fps${nDest>1?" to "+nDest+" places":""}. `;
    if(h>1080&&!cap){c=R;m+="Above 1080p with the cap off: the computer will fall behind. Turn the cap on or lower the picture.";}
    else if(h>1080){c=Y;m+="Larger than 1080p; it will be lowered to 1080p when you go live.";}
    else if(soft&&(h>=1080&&nDest>=2||fps>30&&h>=1080)){c=Y;m+="The processor does all the encoding"+(hw?" (a graphics card is available: "+hw+")":"")+" and may fall behind in a long service."+(hw?" Choose Graphics card in Stream settings.":" Use 720p, or one destination.");}
    else if(enc==="hardware"&&!hw){c=Y;m+="Graphics-card encoding is chosen but none was found.";}
    else m+=soft?"Processor encoding; fine at this size.":"Encoding is light enough.";
    add("pc","Computer for streaming",c,m,c!==G?(hw&&soft?["Choose graphics card",()=>{$("#streamEnc").value="hardware";$("#streamEnc").dispatchEvent(new Event("change",{bubbles:true}));toast("Graphics-card encoding chosen.",2500);}]:resHeight()>720?["Lower to 720p",lower720]:["Stream settings",()=>$("#btnStreamSet").click()]):undefined);}
  // a short test encode with the chosen settings: does this computer keep up, and does the chosen encoder start at all?
  if(X.live&&X.live().state==="live")add("enc","Test encode",Y,"Skipped while you are live (it would take power from the stream).");
  else{let e=null;const h=resHeight(),fps=+$("#streamFps").value||30;
    try{e=await (await fetch(helperHttp()+"/preflight?what=enc&height="+h+"&fps="+fps+"&kbps="+(streamKbps?streamKbps():4000)+"&encoder="+encodeURIComponent($("#streamEnc").value)+"&engine="+encodeURIComponent($("#streamEng")?.value||""),{headers:{"x-trmwo":"preflight"},cache:"no-store"})).json();}catch{}
    const lowFx=h>720?["Lower to 720p",lower720]:["Stream settings",()=>$("#btnStreamSet").click()];
    add("enc","Test encode",!e?Y:!e.ok?R:e.speed<1.1?R:e.speed<1.6?Y:G,!e?"The helper didn't answer.":!e.ok?e.error:`${e.encoder}: 4 seconds of ${h}p at ${fps} fps took ${e.took} s (${e.speed}× live speed). ${e.speed<1.1?"Too slow: the stream would stutter and drop frames.":e.speed<1.6?"It only just keeps up: with the cameras and overlays running it may fall behind.":"Plenty of room."}`,(!e||e.ok&&e.speed>=1.6)?undefined:lowFx);}
  // disk
  {const d=sj&&sj.disk;if(!d)add("dsk","Disk space",Y,"Not known.");else{const kb=(streamKbps?streamKbps():6000)+160,left=d.free*8/1000/kb;add("dsk","Disk space",left<1800?R:left<7200?Y:G,`${gb(d.free)} free: about ${hm(left)} of recording.`);}}
  // app storage (the same numbers as the Maintenance tool)
  {let m=null;try{m=await (await fetch(helperHttp()+"/maint/scan",{cache:"no-store"})).json();}catch{}
    if(!m||m.error)add("mnt","App storage",Y,"Not known (the helper didn't answer).");
    else{const rec=(m.items||[]).filter(i=>i.def&&i.bytes>0).reduce((n,i)=>n+i.bytes,0),free=m.disk?m.disk.free:null,fx=["Open Maintenance",()=>{$("#btnMaint").click();}];
      add("mnt","App storage",free!=null&&free<5*1073741824?R:(free!=null&&free<15*1073741824)||rec>=1073741824?Y:G,
        (free!=null?mtMB(free)+" free on the app drive. ":"")+(rec>=50*1048576?mtMB(rec)+" of caches can be cleared safely.":"Nothing much to clean.")+(free!=null&&free<5*1073741824?" That is low: clear space before recording a long service.":""),fx);}}
  // whisper (the listening engine that reads the words)
  {let st=null;try{st=await (await fetch(helperHttp()+"/whisper/state",{cache:"no-store"})).json();}catch{}
    const fx=["Open Whisper settings",()=>$("#btnWh").click()];
    if(!st||st.error)add("whi","Whisper",Y,"Not known (the helper didn't answer).");
    else if(!st.available)add("whi","Whisper",Y,"The Whisper engine isn't part of this installation. Offline and online speech still work.");
    else{const have=Object.entries(st.models||{}).filter(([k,v])=>v.have).map(([k])=>k);
      if(X.WHS().err&&!st.running)add("whi","Whisper",R,"It failed last time: "+X.WHS().err,fx);
      else if(st.running)add("whi","Whisper",G,"Running with "+st.model+(st.gpuOn?" on the graphics card.":" on the processor."));
      else if(!have.length)add("whi","Whisper",Y,"No Whisper model yet. It downloads once (about 180 MB) the first time you press Start listening, or choose one now.",fx);
      else add("whi","Whisper",G,"Ready ("+have.join(", ")+"). It starts when you press Start listening.");}}
  // bible / listening engine
  {const full=X.Bible().loaded();add("bib","Bible and listening",!full?Y:G,!full?"Only sample verses: download the full Bible to detect any verse.":"Bible ready"+(X.listen().on?" and listening.":". Press Start listening when the service starts."),["Open Bible",()=>openDrawer("bible")]);}
  PRE.res=out;PRE.running=false;PRE.at=new Date();preRender();return out;
}
function preRender(){
  const L=$("#preList");L.innerHTML="";
  for(const r of PRE.res){const el=document.createElement("div");el.className="prer "+r.c;
    el.innerHTML='<i class="dot"></i><b></b><span></span>';el.querySelector("b").textContent=r.name;el.querySelector("span").textContent=r.msg;
    if(r.fix&&r.c!=="ok"){const b=document.createElement("button");b.className="btn sm";b.textContent="Fix it: "+r.fix[0];b.onclick=()=>{$("#dlgPre").close();r.fix[1]();};el.append(b);}L.append(el);}
  const bad=PRE.res.filter(r=>r.c==="bad").length,warn=PRE.res.filter(r=>r.c==="warn").length;$("#preLive").textContent=bad||warn?"Go live anyway":"Go live now";
  const h=$("#preHead");h.className="prehead "+(bad?"bad":warn?"warn":"ok");h.textContent=!PRE.res.length?"Checking…":bad?bad+" problem"+(bad>1?"s":"")+" to fix before going live":warn?"Nearly ready: "+warn+" thing"+(warn>1?"s":"")+" to look at":"All good. Ready to go live.";
  $("#preLive").className="btn "+(bad?"red":"primary");
}
function preOpen(){const d=$("#dlgPre");if(!d.open)d.showModal();$("#preHead").textContent="Checking…";$("#preHead").className="prehead";$("#preList").innerHTML="";preRun();}
$("#btnPre").onclick=preOpen;$("#preAgain").onclick=()=>{$("#preHead").textContent="Checking…";preRun();};
$("#preClose").onclick=()=>$("#dlgPre").close();
$("#preLive").onclick=()=>{$("#dlgPre").close();PRE.go=true;try{$("#btnLive").click();}finally{PRE.go=false;}};
$("#preSave").onclick=()=>{const t=["TRMWO pre-service check · "+new Date().toLocaleString(),"",...PRE.res.map(r=>(r.c==="ok"?"OK    ":r.c==="warn"?"CHECK ":"FIX   ")+r.name+": "+r.msg)].join("\n");saveBlob(new Blob([t],{type:"text/plain"}),"pre-service-check "+stamp()+".txt");};
return {PRE,preRun,preOpen};
};
