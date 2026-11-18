/* Revival Studio: "Test this computer"
 * Loaded before the app (see index.html). The app calls TRMWO_bench() once.
 * About a minute, off air, that tells a church what this computer can do and sets the stream to match:
 *   1. Drawing: the program picture with four moving camera pictures, a lower third and text, at 1080p and 720p (how long one frame takes).
 *   2. Encoding (the helper): turning that picture into the stream, on the graphics card if it has an encoder, and on the processor.
 *   3. Upload speed (the helper: a small upload to Cloudflare, twice).
 *   4. Saving speed of the recordings drive (the helper writes and removes a 200 MB file).
 * Then one plain verdict: Full HD, HD, or the Low-power profile, with the bitrate the upload can carry and how many cameras to expect,
 * and a button that applies it. */
window.TRMWO_bench=function(X){
const $=X.$,toast=(...a)=>X.toast(...a),http=p=>X.helperHttp()+p;
const post=(p,b)=>fetch(http(p),{method:"POST",headers:{"content-type":"application/json","x-trmwo":"clip"},body:JSON.stringify(b||{})}).then(r=>r.json());
let dlg=null,R=null,running=false;
function gpuName(){try{const c=document.createElement("canvas"),gl=c.getContext("webgl");const e=gl&&gl.getExtension("WEBGL_debug_renderer_info");return e?String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)):"";}catch{return "";}}
/* 1. drawing: how long one program frame takes with four cameras */
async function drawTest(W,H,frames){const out=document.createElement("canvas");out.width=W;out.height=H;const g=out.getContext("2d",{willReadFrequently:false});
  const src=[0,1,2,3].map(k=>{const c=document.createElement("canvas");c.width=1920;c.height=1080;const x=c.getContext("2d");const gr=x.createLinearGradient(0,0,1920,1080);gr.addColorStop(0,`hsl(${k*80},50%,30%)`);gr.addColorStop(1,`hsl(${k*80+60},60%,60%)`);x.fillStyle=gr;x.fillRect(0,0,1920,1080);
    for(let i=0;i<400;i++){x.fillStyle=`hsla(${(i*37)%360},70%,60%,.5)`;x.fillRect(Math.random()*1920,Math.random()*1080,40,40);}return c;});
  const times=[];let t=0;
  for(let f=0;f<frames;f++){const t0=performance.now();t+=1/30;
    // the moving cameras: fresh pictures every frame, like real video
    src.forEach((c,k)=>{const x=c.getContext("2d");x.fillStyle=`hsl(${(f*7+k*90)%360},60%,50%)`;x.fillRect((f*23+k*300)%1800,(f*11+k*200)%960,120,120);});
    g.drawImage(src[0],0,0,W,H);
    g.save();g.filter="contrast(1.08) saturate(1.1)";g.drawImage(src[1],W*.62,H*.06,W*.34,H*.34);g.restore();
    g.drawImage(src[2],W*.62,H*.44,W*.34,H*.34);g.globalAlpha=.6;g.drawImage(src[3],0,0,W,H);g.globalAlpha=1;
    g.fillStyle="rgba(10,13,20,.85)";g.fillRect(W*.05,H*.78,W*.6,H*.14);g.fillStyle="#fff";g.font=`700 ${Math.round(H*.05)}px system-ui`;g.fillText("Pastor A. Raphael · Walking in Purpose "+f,W*.07,H*.87);
    g.getImageData(0,0,1,1);   // wait for the frame to really finish
    times.push(performance.now()-t0);if(f%10===9)await new Promise(r=>setTimeout(r,0));}
  times.sort((a,b)=>a-b);return {avg:+(times.reduce((a,b)=>a+b)/times.length).toFixed(1),p90:+times[Math.floor(times.length*.9)].toFixed(1)};}
/* the app's own video encoder at 4K: 90 moving 3840×2160 frames encoded as fast as it can (H.264 at 25 Mbps). 33 or more a second
   keeps up with a 30 fps stream. prefer-hardware tells whether the graphics chip can do it. */
async function appEnc4k(){if(!window.VideoEncoder||!window.VideoFrame)return {ok:false,why:"this app version cannot test it"};
  const cfg={codec:"avc1.640033",width:3840,height:2160,bitrate:25e6,framerate:30,latencyMode:"realtime",avc:{format:"annexb"}};
  let hw=false;try{hw=!!(await VideoEncoder.isConfigSupported({...cfg,hardwareAcceleration:"prefer-hardware"})).supported;}catch{}
  let sup=false;try{sup=!!(await VideoEncoder.isConfigSupported(cfg)).supported;}catch{}if(!sup)return {ok:false,why:"4K H.264 is not available here",hw};
  const c=document.createElement("canvas");c.width=3840;c.height=2160;const g=c.getContext("2d");let n=0,err=null;
  const enc=new VideoEncoder({output:()=>{n++;},error:e=>{err=e;}});enc.configure({...cfg,hardwareAcceleration:hw?"prefer-hardware":"no-preference"});
  const N=90,t0=performance.now();
  for(let i=0;i<N&&!err;i++){g.fillStyle=`hsl(${i*4},45%,30%)`;g.fillRect(0,0,3840,2160);for(let k=0;k<30;k++){g.fillStyle=`hsl(${(k*31+i*9)%360},70%,55%)`;g.fillRect((k*251+i*37)%3600,(k*137+i*19)%2000,240,160);}
    const f=new VideoFrame(c,{timestamp:Math.round(i*1e6/30)});enc.encode(f,{keyFrame:i%60===0});f.close();
    while(enc.encodeQueueSize>3&&!err)await new Promise(r=>setTimeout(r,1));}
  try{await enc.flush();}catch(e){err=err||e;}const secs=(performance.now()-t0)/1000;try{enc.close();}catch{}
  if(err||!n)return {ok:false,why:String(err&&err.message||"failed"),hw};return {ok:true,fps:+(n/secs).toFixed(1),hw};}
/* 4K: yes only when every link holds: drawing, the app's encoder, the graphics encoder in the helper, and the upload */
function fourK(){if(!R.d2160){row("k4","bad","No",R.d1080&&R.d1080.avg>8?"This computer is already busy at 1080p (each frame takes "+R.d1080.avg+" ms), so 4K (four times the pixels) is out of reach. Use 1080p.":"Not tested.");return;}
  const e=R.enc||{},nv=e.hw2160,ae=R.ae4k||{},need=35;
  const parts=[["Drawing a 4K frame",R.d2160.avg<=18,R.d2160.avg+" ms (under 18 ms needed)"],
    ["The app's encoder at 4K",ae.ok&&ae.fps>=33,ae.ok?ae.fps+" frames a second on the "+(ae.hw?"graphics chip":"processor")+" (33 or more needed)":"not available: "+(ae.why||"")],
    ["The graphics encoder at 4K ("+(R.hw||"none")+")",!!(nv&&nv.ok&&nv.speed>=1.3),nv?(nv.ok?nv.speed+"× real time (1.3× or more needed)":"did not work"):R.hw?"not tested (too slow at 1080p)":"no graphics encoder"],
    ["Upload",R.upOk&&R.up>=need,R.upOk?R.up.toFixed(0)+" Mbps (about "+need+" needed for a 25 Mbps 4K stream)":"not measured"]];
  const comp=parts.slice(0,3).every(p=>p[1]),net=parts[3][1];R.k4={comp,net};
  const txt=parts.map(p=>(p[1]?"✓ ":"✗ ")+p[0]+": "+p[2]).join(" · ");
  row("k4",comp&&net?"ok":comp?"warn":"bad",comp&&net?"Yes":comp?"Computer yes":"No",
    (comp&&net?"This computer and connection can stream 4K at 30 fps to YouTube (Facebook takes 1080p at most). Set Stream → 2160p, 30 fps, about 25 Mbps, and turn off “keep the stream at 1080p”. Try an unlisted stream first. ":comp?"The computer can do 4K, but the upload is too slow for it. ":"Not on this computer: 1080p is the right choice. ")+txt);}
/* the verdict */
const QP=[{q:"b2",name:"Full HD 1080p, 30 fps, 6 Mbps",h:1080,need:9},{q:"b3",name:"Full HD 1080p, 30 fps, 4.5 Mbps",h:1080,need:7},{q:"b4",name:"HD 720p, 30 fps, 4 Mbps",h:720,need:6},{q:"b5",name:"HD 720p, 30 fps, 2.5 Mbps",h:720,need:4},{q:"b6",name:"SD 480p, 30 fps, 1.5 Mbps",h:480,need:2.5}];
function verdict(r){const e=r.enc||{},hw=e.hw1080&&e.hw1080.ok?e.hw1080.speed:0,sw=e.sw1080&&e.sw1080.ok?e.sw1080.speed:0,sw7=e.sw720&&e.sw720.ok?e.sw720.speed:0;
  const can1080=(hw>=1.5||sw>=1.6)&&r.d1080.p90<=16&&r.cores>=4&&r.ramGB>=8,can720=(hw>=1.5||sw>=1.3||sw7>=1.4)&&r.d720.p90<=16;
  const maxH=can1080?1080:can720?720:0,up=r.upOk?r.up:0;
  let pick=r.upOk?(QP.find(p=>p.h<=Math.max(maxH,480)&&p.need<=up)||QP[QP.length-1]):(QP.find(p=>p.h<=Math.max(maxH,480))||QP[QP.length-1]);   // upload not measured: choose by the computer alone
  const low=!maxH;const perCam=r.d1080.avg/4,byDraw=Math.floor((maxH===1080?14:20)/Math.max(1,perCam*(maxH===1080?1:.5)));
  // cameras: the drawing alone is not the limit; every camera also has to be taken in, decoded and kept in memory
  const th=r.cores||4,gb=r.ramGB||4,byCpu=th<=4?2:th<=8?4:6,byRam=gb<=4?2:gb<=8?4:6,cams=Math.max(1,Math.min(8,byDraw,byCpu,byRam)-(hw>=1.5?0:1));
  const upLow=r.upOk&&up<QP[QP.length-1].need;
  return {maxH,pick,low,cams,upLow,hwOk:hw>=1.5,enc:hw>=1.5?"graphics card ("+r.hw+")":"processor ("+r.sw+")"};}
/* the dialog */
function css(){if(document.getElementById("benchCss"))return;const s=document.createElement("style");s.id="benchCss";s.textContent=
"#dlgBench{width:min(640px,calc(100vw - 24px));background:var(--panel);color:var(--fg);border:1px solid var(--line-2);border-radius:12px;padding:18px}#dlgBench::backdrop{background:#000a}"+
"#dlgBench h3{margin:0 0 4px}#dlgBench .bl{display:grid;grid-template-columns:22px 1fr auto;gap:8px 10px;align-items:start;margin:12px 0}#dlgBench .bl .v{font:600 13px var(--mono,monospace);text-align:right}"+
"#dlgBench .ok{color:#39d98a}#dlgBench .warn{color:var(--gold)}#dlgBench .bad{color:#ff6b6b}#dlgBench .vd{border:1px solid var(--gold);border-radius:10px;padding:12px 14px;margin:10px 0;background:#f2b13412}"+
"#dlgBench .vd b{display:block;font-size:16px;margin-bottom:4px}"+
"#dlgBench .bl.who{grid-template-columns:12px minmax(150px,1fr) minmax(0,1.4fr)}#dlgBench .bl.who .v{text-align:left;white-space:normal;font-size:12px}";document.head.appendChild(s);}
function build(){if(dlg)return;css();dlg=document.createElement("dialog");dlg.id="dlgBench";
  dlg.innerHTML=`<h3>Test this computer</h3><div class="hint">About a minute. It checks how fast this computer can draw the program, make the stream, send it and save the recording, then suggests the right setting. Do it off air, with other programs closed.</div>
  <div class="bl" id="bnList" role="status"></div><div id="bnVerdict"></div>
  <div class="line" style="justify-content:flex-end;gap:8px"><button class="btn" id="bnClose" type="button">Close</button><button class="btn" id="bnApply" type="button" hidden>Use this setting</button><button class="btn primary" id="bnGo" type="button">Start the test</button></div>`;
  document.body.appendChild(dlg);$("#bnClose").onclick=()=>dlg.close();$("#bnGo").onclick=run;}
const ROWS=[["draw","🖼","Drawing the program (4 cameras + lower third)"],["eng","🎛","Picture engine: Standard or WebGL"],["enc","⚙️","Making the stream (encoding)"],["up","📶","Upload speed"],["disk","💾","Saving speed (recordings drive)"],["k4","🎞","4K (2160p) stream, YouTube only"],["sys","🖥","Processor, memory, graphics"]];
function row(k,cls,val,note){const L=$("#bnList");let r=L.querySelector(`[data-k="${k}"]`);
  if(!r){const def=ROWS.find(x=>x[0]===k);const a=document.createElement("span"),b=document.createElement("span"),c=document.createElement("span");a.textContent=def[1];b.innerHTML=`<div>${def[2]}</div><div class="hint n" style="margin:0"></div>`;c.className="v";for(const e of [a,b,c])e.dataset.k=k;L.append(a,b,c);r=c;}
  const v=L.querySelectorAll(`[data-k="${k}"]`);v[2].className="v "+(cls||"");v[2].textContent=val;v[1].querySelector(".n").textContent=note||"";}
function listInit(){$("#bnList").innerHTML="";for(const [k] of ROWS)row(k,"","waiting","");$("#bnVerdict").innerHTML="";$("#bnApply").hidden=true;}
async function run(){if(running)return;if(X.busy()){toast("End the stream and recording first: the test needs the whole computer.",5000);return;}
  running=true;$("#bnGo").disabled=true;listInit();R={gpu:gpuName()};try{window.TRMWO_BAL&&window.TRMWO_BAL.hold(true);}catch{}
  try{
    row("draw","warn","testing…");await new Promise(r=>setTimeout(r,50));
    R.d1080=await drawTest(1920,1080,90);R.d720=await drawTest(1280,720,90);
    row("draw",R.d1080.p90<=12?"ok":R.d1080.p90<=20?"warn":"bad",`${R.d1080.avg} ms`,`One 1080p frame takes ${R.d1080.avg} ms on average (${R.d720.avg} ms at 720p). A smooth 30 fps needs well under 33 ms for everything, so under about 12 ms here is comfortable.`);
    // the two picture engines, timed on what is on the program now (a camera on the program gives the truest answer)
    {row("eng","warn","testing…");await new Promise(r=>setTimeout(r,30));let ec=null;try{ec=X.engineCompare?await X.engineCompare():null;}catch(e){ec={err:String(e&&e.message||e)};}R.eng=ec;
      if(!ec||ec.err)row("eng","warn","not tested",ec&&ec.err||"");
      else if(ec.noGpu)row("eng","ok","Standard","This computer has no working graphics chip for WebGL, so the Standard engine is the right one (WebGL would be imitated in software, many times slower).");
      else{const gl=ec.gl,sd=ec.std,win=gl<sd*.85?"gl":sd<gl*.85?"std":"same";
        row("eng",win==="gl"?"ok":"ok",win==="gl"?"WebGL":"Standard",`Standard ${sd.toFixed(1)} ms · WebGL ${isFinite(gl)?gl.toFixed(1)+" ms":"could not start"} per program picture${ec.what?" ("+ec.what+")":""}. `+(win==="gl"?"WebGL is faster here: it is suggested below.":win==="std"?"The Standard engine is faster here: keep it.":"About the same: keep Standard unless WebGL feels smoother."));
        R.engPick=win==="gl"?"on":"off";
        const G=window.TRMWO_GLE;if(G&&G.state().mode==="auto"){G.learn(sd,gl,"test");R.engPick=null;row("eng","ok",win==="gl"?"WebGL":"Standard",`Standard ${sd.toFixed(1)} ms · WebGL ${isFinite(gl)?gl.toFixed(1)+" ms":"could not start"} per program picture${ec.what?" ("+ec.what+")":""}. The picture engine is on Automatic, so it now uses ${G.state().auto&&G.state().auto.pick==="on"?"WebGL":"Standard"} on this computer.`);}}}
    // 4K: only when 1080p is easy for this computer (otherwise 4K is clearly out of reach and the test would only take time)
    if(R.d1080.avg<=8){row("k4","warn","testing…");await new Promise(r=>setTimeout(r,30));R.d2160=await drawTest(3840,2160,45);try{R.ae4k=await appEnc4k();}catch(e){R.ae4k={ok:false,why:String(e&&e.message||e)};}}
    let st;try{st=await post("/bench-start",{folder:X.recFolder()});}catch{st={error:"The encoder, upload and saving tests need the app's helper (the installed app)."};}
    if(st.error){for(const k of ["enc","up","disk","k4"])row(k,"warn","not tested",st.error);}
    else{row("enc","warn","testing…");
      for(let i=0;i<180;i++){await new Promise(r=>setTimeout(r,1000));let j;try{j=(await (await fetch(http("/bench-state"),{cache:"no-store"})).json()).job;}catch{continue;}
        if(!j)continue;if(j.step==="upload")row("up","warn","testing…");if(j.step==="disk")row("disk","warn","testing…");
        if(j.state!=="working"){Object.assign(R,j.res||{});break;}}
      const e=R.enc||{},hw=e.hw1080,sw=e.sw1080,sw7=e.sw720;
      const best=hw&&hw.ok?hw:sw;const sp=best&&best.ok?best.speed:0;
      row("enc",sp>=1.5?"ok":sp>=1.1?"warn":"bad",sp?sp.toFixed(1)+"× real time":"failed",
        (hw?`Graphics card encoder (${R.hw}): ${hw.ok?hw.speed+"× real time at 1080p":"did not work"}. `:"No graphics-card encoder found. ")+`Processor encoder (${R.sw}): ${sw&&sw.ok?sw.speed+"× at 1080p":"failed at 1080p"}${sw7?", "+(sw7.ok?sw7.speed+"× at 720p":"failed at 720p"):""}. 1.5× or more leaves room for everything else.`);
      row("up",R.up>=10?"ok":R.up>=5?"warn":"bad",R.upOk?R.up.toFixed(1)+" Mbps":"failed",R.upOk?(R.upPartial?"The upload was slow and the test stopped early; this is the speed it reached. ":"Measured by uploading to Cloudflare's speed test. ")+"For a steady stream use about two-thirds of this.":"Could not reach the internet test.");
      fourK();
      const d=R.disk||{};row("disk",d.ok?(d.mbs>=60?"ok":d.mbs>=20?"warn":"bad"):"bad",d.ok?d.mbs+" MB/s":"failed",d.ok?"A Full HD recording needs about 2 MB/s; well above that leaves room for the recording and the lossless sound file together.":"Could not write to the recordings folder: "+(d.err||""));}
    R.cores=R.cores||navigator.hardwareConcurrency||0;R.ramGB=R.ramGB||(navigator.deviceMemory||0);
    row("sys",R.cores>=6&&R.ramGB>=16?"ok":R.cores>=4&&R.ramGB>=8?"warn":"bad",`${R.cores} threads · ${R.ramGB} GB`,(R.cpu?R.cpu+" · ":"")+(R.gpu?R.gpu.replace(/^ANGLE \(|\)$/g,""):""));
    if(R.enc){const v=verdict(R);R.v=v;
      $("#bnVerdict").innerHTML=`<div class="vd"><b></b><div class="t"></div></div>`;const vb=$("#bnVerdict .vd b"),vt=$("#bnVerdict .vd .t");
      if(v.low){vb.textContent="Use the Low-power profile";vt.textContent=`This computer is too slow for a smooth 720p stream with several cameras. The Low-power profile (720p, 30 fps, lightest encoder, Eco mode) gives it the best chance. Expect 1–2 cameras. A graphics card with an encoder (NVIDIA GTX 1650 or newer) would make the biggest difference.`;}
      else if(v.upLow){vb.textContent="Your internet upload is too slow to stream right now";vt.textContent=`The upload measured ${R.up.toFixed(1)} Mbps. Even the lightest setting (${v.pick.name}) needs about ${v.pick.need} Mbps. Check with another speed test (fast.com or speedtest.net); if it really is this slow, use another connection (a different network or mobile data) before going live. The computer itself can make a ${v.maxH||480}p stream on the ${v.enc} with about ${v.cams} camera${v.cams>1?"s":""}.`;}
      else{vb.textContent="Suggested: "+v.pick.name;vt.textContent=`This computer can make a ${v.maxH}p stream on the ${v.enc}${v.pick.h<v.maxH&&R.upOk?", but the upload speed ("+R.up.toFixed(1)+" Mbps) is the limit, so a lighter setting is chosen":""}${R.upOk?"":" The upload speed could not be measured, so check that your internet can carry about "+v.pick.need+" Mbps."}. Expect about ${v.cams} camera${v.cams>1?"s":""} to run smoothly.${!v.hwOk?" A graphics card with an encoder would free the processor for more cameras and listening.":""}`;}
      $("#bnApply").hidden=false;$("#bnApply").onclick=()=>{if(X.busy()){toast("End the stream and recording first.",4000);return;}if(v.low)X.lowPower();else X.qpApply(v.pick.q);if(R.useStreamRec)X.recFromStream();if(R.engPick&&window.TRMWO_GLE){window.TRMWO_GLE.setMode(R.engPick);const gs=document.getElementById("gleSel");if(gs)gs.value=R.engPick;}toast("Stream setting changed to: "+(v.low?"Low-power profile":v.pick.name)+(R.useStreamRec?". Recording set to “From the stream” (one encode instead of two).":""),7000);dlg.close();};}
    try{window.TRMWO_BAL&&window.TRMWO_BAL.hold(false);}catch{}   // the test's own load is over: the balancer's level from before the test is what the table shows
    // who does what on this computer
    let be;try{be=await X.browserEnc();}catch{}
    const sw=/swiftshader|basic render|llvmpipe|software/i.test(R.gpu||""),gname=(R.gpu||"").replace(/^ANGLE \(|\)$/g,"").replace(/,? ?(Direct3D|D3D)\d+.*$/i,"").slice(0,60);
    const who=window.TRMWO_BAL?window.TRMWO_BAL.report({enc:{browser:(R.ae4k&&R.ae4k.hw)?true:be,hw:R.hw,sw:R.sw}}):[["Drawing the program",sw?"processor (the graphics driver is not used)":"graphics: "+gname,sw?"bad":"ok"],
      ["The app's video encoder",be===true?"graphics chip":be===false?"processor":"unknown",be===false?"warn":be?"ok":""],
      ["The helper's encoder (when it has to re-encode)",R.hw?"graphics chip ("+R.hw.replace("h264_","").toUpperCase()+")":"processor ("+(R.sw||"x264")+")",R.hw?"ok":"warn"],
      ["Recording",be===false&&!R.hw?"best “From the stream” (one encode instead of two)":"its own encode (or “From the stream” to save the computer)",""],
      ["Listening","processor (one core)",""],["Face finding","graphics when available",""]];
    const wd=document.createElement("div");wd.innerHTML='<b class="sub">Who does what on this computer</b>';const tb=document.createElement("div");tb.className="bl who";tb.style.marginTop="4px";
    for(const [a,b,c] of who){const x=document.createElement("span"),y=document.createElement("span"),z=document.createElement("span");x.textContent="•";y.textContent=a;z.className="v "+c;z.textContent=b;tb.append(x,y,z);}
    wd.appendChild(tb);$("#bnVerdict").appendChild(wd);
    if(sw)$("#bnVerdict").insertAdjacentHTML("beforeend",'<div class="hint warn">The graphics driver is not being used, so all drawing falls on the processor. Updating the graphics driver (Intel, AMD or NVIDIA website, or Windows Update) usually fixes this and makes the biggest difference on a light PC.</div>');
    R.useStreamRec=(R.v&&R.v.low)||be===false;
    X.store.set("benchLast",{at:Date.now(),R});
  }finally{try{window.TRMWO_BAL&&window.TRMWO_BAL.hold(false);}catch{}running=false;$("#bnGo").disabled=false;$("#bnGo").textContent="Test again";}}
function open(){build();if(!running){const L=X.store.get("benchLast",null);listInit();if(L&&L.R){$("#bnVerdict").innerHTML=`<div class="hint">Last tested ${new Date(L.at).toLocaleString()}.${L.R.v?" Suggested then: "+(L.R.v.low?"Low-power profile":L.R.v.pick.name)+".":""}</div>`;}}dlg.showModal();}
return {open,run,drawTest,verdict};
};
