/* Revival Studio: recording and snapshots
 * Loaded before the app (see index.html). The app calls TRMWO_recording() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_recording=function(X){
const pgm=X.pgm,audio=X.audio;
const $=X.$,helperHttp=(...a)=>X.helperHttp(...a),toast=(...a)=>X.toast(...a),ensureAudio=(...a)=>X.ensureAudio(...a),now=(...a)=>X.now(...a),openGrade=(...a)=>X.openGrade(...a);
/* ---------- recording & snapshot ---------- */
const programStream=()=>X._pgmStream()||(X.set__pgmStream(pgm.captureStream(+$("#streamFps").value||30)));
const rec={mr:null,chunks:[],start:0,writer:null,bytes:0};
function stamp(){const d=new Date(),t=n=>String(n).padStart(2,"0");return `${d.getFullYear()}-${t(d.getMonth()+1)}-${t(d.getDate())} ${t(d.getHours())}${t(d.getMinutes())}`;}   // local time
function saveBlob(blob,name){const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},4000);}
const REC_FORMATS=[["video/mp4;codecs=avc1.640028,mp4a.40.2","MP4 · H.264 + AAC (plays everywhere)","mp4"],["video/mp4;codecs=avc1,mp4a.40.2","MP4 · H.264 + AAC","mp4"],
  ["video/webm;codecs=h264,opus","WebM · H.264 + Opus","webm"],["video/webm;codecs=vp9,opus","WebM · VP9 + Opus (smaller files)","webm"],["video/webm;codecs=vp8,opus","WebM · VP8 + Opus","webm"],["video/webm","WebM (browser's choice)","webm"]];
function recFormats(){if(!window.MediaRecorder)return [];const out=[],seen=new Set();for(const f of REC_FORMATS){const fam=f[1].replace(/ \(.*$/,"");if(seen.has(fam)||!MediaRecorder.isTypeSupported(f[0]))continue;seen.add(fam);out.push(f);}return out;}
// the built-in recorder (the helper) writes any format with ffmpeg; the browser recorder is the fallback
const recH={info:null,base:""};
const recUseHelper=()=>$("#rcEng").value!=="browser"&&!!recH.info;   // "From the stream" also uses the helper
async function recInfo(){
  for(const base of ["",helperHttp()]){try{const r=await fetch(base+"/rec-info",{cache:"no-store"});if(r.ok){recH.info=await r.json();recH.base=base;return recH.info;}}catch{}}
  recH.info=null;return null;}
const fmtBytes=b=>b>=1e9?(b/1e9).toFixed(b>=1e10?0:1)+" GB":b>=1e6?Math.round(b/1e6)+" MB":Math.round((b||0)/1e3)+" KB";
const REC_NOTES={mp4:"MP4 plays everywhere and stays playable even if the computer loses power.",mkv:"MKV is the safest for long services: nothing is lost if the power fails. Plays in VLC, OBS and most editors.",ts:"TS is the broadcast format and never gets damaged by a power cut.",mov:"MOV suits Mac and Final Cut.",mxf:"MXF DNxHR is for Avid, Premiere and DaVinci. About 50 GB per hour at 1080p.",avi:"AVI is for older software.",webm:"WebM is for the web.",mp3:"Sound only: the master mix, ideal for sermon audio.",m4a:"Sound only: the master mix, ideal for sermon audio.",wav:"Sound only, uncompressed (about 0.7 GB per hour)."};
function recFill(){
  const sel=$("#rcFmt"),h=recUseHelper();
  if(h){const P=recH.info.presets,opt=x=>`<option value="${x.id}"${x.ok?"":" disabled"}>${x.label}${x.ok?"":" (not available on this computer)"}</option>`;
    sel.innerHTML=`<optgroup label="Video">${P.filter(x=>!x.audioOnly).map(opt).join("")}</optgroup><optgroup label="Sound only">${P.filter(x=>x.audioOnly).map(opt).join("")}</optgroup>`;
    const want=$("#rcHFmt").value;sel.value=P.some(x=>x.id===want&&x.ok)?want:"mkv-h264";}
  else{const fs=recFormats(),prev=sel.value;sel.innerHTML=fs.map(([t,l])=>`<option value="${t}">${l}</option>`).join("")||'<option value="">Not available in this browser</option>';if(fs.some(f=>f[0]===prev))sel.value=prev;}
  recDirUi();recHint();
}
function recHint(){
  const el=$("#rcFmtHint");if(!el)return;
  if($("#rcEng").value==="helper"&&!recH.info){el.textContent="The built-in recorder isn't reachable, so the browser recorder is used. Open the app from its icon to get every format.";return;}
  if(!recUseHelper()){el.textContent="";return;}
  const id=$("#rcFmt").value,ext=(id.split("-")[0]),pr=recH.info.presets.find(x=>x.id===id),mbps=(+$("#rcVq").value||8000)/1000;
  const perHour=pr&&pr.audioOnly?null:/prores/.test(id)?"about 80 GB":/dnxhr/.test(id)?"about 50 GB":`about ${Math.max(1,Math.round(mbps*0.45*(/hevc/.test(id)?0.6:/av1/.test(id)?0.5:1)))} GB`;
  el.textContent=(REC_NOTES[ext]||"")+(perHour?` ${perHour} per hour at this quality.`:"")+" It records as one file for as long as you need, until you press Stop."+(recH.info.free?` Free space: ${fmtBytes(recH.info.free)}.`:"");
}
$("#rcEng").addEventListener("change",()=>{if(!rec.mr)recFill();});
$("#rcFmt").addEventListener("change",()=>{if(recUseHelper()){$("#rcHFmt").value=$("#rcFmt").value;$("#rcHFmt").dispatchEvent(new Event("change"));}recHint();});
$("#rcVq").addEventListener("change",recHint);
setTimeout(()=>{recFill();recInfo().then(recFill);},0);
   // a folder the operator chose (kept between sessions)
setTimeout(()=>X.idb().get("recDir").then(h=>{if(h&&h.kind==="directory"){X.set_recDir(h);recDirUi();}}).catch(()=>{}),0);   // the store is set up further down
function recDirUi(){
  if(recUseHelper()){const d=$("#rcHDir").value.trim();$("#rcDirName").textContent=d||recH.info.defaultDir+" (default)";$("#rcDirClear").hidden=!d;return;}
  $("#rcDirName").textContent=X.recDir()?"Folder: "+X.recDir().name:"Downloads folder";$("#rcDirClear").hidden=!X.recDir();}
$("#rcDir").onclick=async()=>{
  if(recUseHelper()){const b=$("#rcDir");b.disabled=true;b.textContent="Choose in the window…";
    try{const r=await (await fetch(recH.base+"/pick-folder",{headers:{"x-trmwo":"pick"},cache:"no-store"})).json();
      if(r.folder){$("#rcHDir").value=r.folder;$("#rcHDir").dispatchEvent(new Event("change"));toast("Recordings will be saved in “"+r.folder+"”.",3000);}}
    catch{toast("Couldn't open the folder chooser. Type nothing and the default folder is used.",4000);}
    b.disabled=false;b.textContent="Choose folder…";recDirUi();return;}
  if(!window.showDirectoryPicker){toast("This browser can only save to Downloads. Use Chrome or Edge to pick a folder.",4000);return;}
  try{const h=await showDirectoryPicker({id:"trmwo-rec",mode:"readwrite",startIn:"videos"});X.set_recDir(h);await X.idb().put("recDir",h).catch(()=>{});recDirUi();toast("Recordings will be saved in “"+h.name+"”.",2500);}catch(e){if(e.name!=="AbortError")toast("Couldn't use that folder: "+e.message,4000);}};
$("#rcDirClear").onclick=async()=>{if(recUseHelper()){$("#rcHDir").value="";$("#rcHDir").dispatchEvent(new Event("change"));recDirUi();return;}X.set_recDir(null);await X.idb().put("recDir",null).catch(()=>{});recDirUi();};
$("#btnRecCfg").onclick=()=>{$("#rcSize").textContent=`${pgm.width}×${pgm.height}`;if(!rec.mr)recInfo().then(recFill);recDirUi();$("#dlgRec").showModal();};
function recFinish(btn){bakStop();rec.mr=null;rec.hws=null;btn.textContent="● Record";btn.classList.add("red");$("#recPill").classList.remove("rec");$("#recPill").textContent="REC 00:00:00";$("#recPill").hidden=true;if(rec.vs){rec.vs.getTracks().forEach(t=>t.stop());rec.vs=null;}}
$("#btnRec").onclick=async()=>{
  const btn=$("#btnRec");
  if(rec.autoT){clearInterval(rec.autoT);rec.autoT=0;btn.textContent="● Record";toast("Stopped waiting for the recorder. Press Record to start a new recording.",4000);return;}
  if(rec.mr){if(rec.hws&&rec.stopping)return;rec.stopping=true;try{rec.mr.stop();}catch{}return;}
  if(window.TRMWO_ENG&&window.TRMWO_ENG.on()){const pre=window.__recPreroll||0;window.__recPreroll=0;rec.stopping=false;if(!recH.info)await recInfo();recEngine(btn,pre);return;}   // the native engine records (one encode, shared with the stream)
  if(!window.MediaRecorder||!pgm.captureStream){toast("Recording needs Chrome or Edge.");return;}
  ensureAudio();rec.stopping=false;
  if($("#rcEng").value==="stream"){if(X.liveState()==="off"){toast("“From the stream” records only while you are live. Go live first, or choose the built-in recorder in Recording settings.",6000);return;}
    if(!recH.info)await recInfo();if(recH.info){recFromStream(btn);return;}toast("The built-in recorder isn't reachable, so the browser recorder is used.",4000);}
  if($("#rcEng").value==="helper"){if(!recH.info)await recInfo();if(recH.info){recFill();recHelper(btn);return;}toast("The built-in recorder isn't reachable, so the browser recorder is used.",4000);}
  const type=$("#rcFmt").value||(recFormats()[0]||[""])[0],fmt=REC_FORMATS.find(f=>f[0]===type),ext=fmt?fmt[2]:"webm";
  rec.vs=X.recSource().captureStream(+$("#rcFps").value||30);   // its own frame rate, separate from the stream; the clean feed (no graphics) unless you chose Program
  const tracks=[...rec.vs.getVideoTracks()];if(audio.dest)tracks.push(...audio.dest.stream.getAudioTracks());
  const name=`${($("#rcName").value||"TRMWO Service").replace(/[\\/:*?"<>|]+/g," ").trim()} ${stamp()}.${ext}`;
  // straight to the chosen folder, or kept in memory for Downloads
  rec.writer=null;rec.queue=Promise.resolve();rec.bytes=0;
  // a recording kept in memory can use gigabytes and crash the app: ask for a folder so it goes straight to disk
  if(!X.recDir()&&window.showDirectoryPicker){toast("Choose a folder for recordings: they are written straight to it, so a long recording can't fill the memory.",5000);
    try{const h=await showDirectoryPicker({id:"trmwo-rec",mode:"readwrite",startIn:"videos"});X.set_recDir(h);await X.idb().put("recDir",h).catch(()=>{});recDirUi();}catch{}}
  if(X.recDir()){try{if((await X.recDir().queryPermission({mode:"readwrite"}))!=="granted"&&(await X.recDir().requestPermission({mode:"readwrite"}))!=="granted")throw new Error("permission");
      const fh=await X.recDir().getFileHandle(name,{create:true});rec.writer=await fh.createWritable();}
    catch(e){toast("Couldn't write to “"+X.recDir().name+"”, so this recording goes to Downloads.",5000);rec.writer=null;}}
  try{rec.mr=new MediaRecorder(new MediaStream(tracks),{mimeType:type,videoBitsPerSecond:(+$("#rcVq").value||8000)*1000,audioBitsPerSecond:+$("#rcAq").value||192000});}
  catch(e){toast("Recording couldn't start: "+e.message);recFinish(btn);return;}
  rec.chunks=[];rec.start=now();
  rec.mr.ondataavailable=e=>{if(!e.data.size)return;rec.bytes+=e.data.size;if(!rec.writer&&rec.bytes>(rec.warnAt||(rec.warnAt=1.5e9))){rec.warnAt+=1e9;toast(`⚠ This recording is kept in memory (${(rec.bytes/1e9).toFixed(1)} GB). Stop it soon to save it, or choose a recordings folder, so the app doesn't run out of memory.`,9000);}if(rec.writer){const w=rec.writer,d=e.data;rec.queue=rec.queue.then(()=>w.write(d)).catch(err=>{console.warn(err);});}else rec.chunks.push(e.data);};
  rec.mr.onstop=async()=>{
    const w=rec.writer;
    if(w){await rec.queue;try{await w.close();toast(`Recording saved in “${X.recDir().name}” as ${name}.`,6000);}catch(e){toast("The recording file couldn't be finished: "+e.message,6000);}}
    else{saveBlob(new Blob(rec.chunks,{type:type||"video/webm"}),name);toast(`Recording saved to Downloads as ${name}.`,5000);}
    rec.chunks=[];recFinish(btn);
  };
  rec.mr.start(1000);btn.textContent="■ Stop";btn.classList.remove("red");$("#recPill").classList.add("rec");$("#recPill").hidden=false;
  toast(`Recording the program${rec.writer?" to “"+X.recDir().name+"”":""}.`,2500);
};
// one file from Record to Stop, written by the helper
/* ---------- lossless sound backup (FLAC, saved next to the recording by the built-in recorder) ---------- */
const BAK_CODE=`class B extends AudioWorkletProcessor{constructor(){super();this.n=4096;this.k=0;this.b=new Float32Array(this.n*2);}
process(i){const x=i[0]||[],a=x[0],c=x[1]||a,L=128;for(let j=0;j<L;j++){this.b[(this.k+j)*2]=a?a[j]:0;this.b[(this.k+j)*2+1]=c?c[j]:0;}this.k+=L;
if(this.k>=this.n){const o=this.b;this.b=new Float32Array(this.n*2);this.k=0;this.port.postMessage(o.buffer,[o.buffer]);}return true;}}registerProcessor("trmwo-bak",B);`;
const BAK={ws:null,node:null,mute:null,ready:null};
async function bakStart(folder,name){
  const ctx=audio.ctx;if(!ctx||!audio.mOut||!$("#rcBak")||!$("#rcBak").checked)return;
  let ws;try{ws=new WebSocket(X.relayAddr()());}catch{return;}ws.binaryType="arraybuffer";BAK.ws=ws;
  ws.onopen=()=>ws.send(JSON.stringify({type:"bak-start",folder,name,rate:ctx.sampleRate}));
  ws.onmessage=async e=>{let m;try{m=JSON.parse(e.data);}catch{return;}
    if(m.type==="bak-ready"){
      try{if(BAK.ready!==ctx){const url=URL.createObjectURL(new Blob([BAK_CODE],{type:"text/javascript"}));try{await ctx.audioWorklet.addModule(url);BAK.ready=ctx;}finally{URL.revokeObjectURL(url);}}
        const node=new AudioWorkletNode(ctx,"trmwo-bak",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[1]});
        const mute=ctx.createGain();mute.gain.value=0;
        node.port.onmessage=ev=>{if(BAK.ws===ws&&ws.readyState===1&&ws.bufferedAmount<64e6)ws.send(ev.data);};
        audio.mOut.connect(node);node.connect(mute);mute.connect(ctx.destination);BAK.node=node;BAK.mute=mute;
        toast("Lossless sound backup is recording: "+m.path.split(/[\\/]/).pop(),4000);
      }catch(err){toast("The lossless sound backup couldn't start: "+err.message,6000);bakStop();}}
    else if(m.type==="bak-error"){toast("Lossless sound backup: "+m.message,7000);bakStop(true);}
    else if(m.type==="bak-ended"){try{ws.onclose=null;ws.close();}catch{}if(BAK.ws===ws)BAK.ws=null;
      toast(m.ok?"Lossless sound saved: "+m.path:"The lossless sound backup ended with a problem. What was saved is at "+m.path,m.ok?7000:9000);}};
  ws.onclose=()=>{if(BAK.ws===ws){bakDetach();BAK.ws=null;}};
}
function bakDetach(){const n=BAK.node,m=BAK.mute;BAK.node=BAK.mute=null;try{if(n){n.port.onmessage=null;audio.mOut.disconnect(n);n.disconnect();}if(m)m.disconnect();}catch{}}
function bakStop(now_){bakDetach();const ws=BAK.ws;if(!ws)return;if(now_||ws.readyState!==1){BAK.ws=null;try{ws.close();}catch{}return;}try{ws.send(JSON.stringify({type:"bak-stop"}));}catch{}setTimeout(()=>{if(BAK.ws===ws){BAK.ws=null;try{ws.close();}catch{}}},30000);}
/* The recorder went away in the middle of a recording (it restarted, or the connection dropped): keep trying for ten minutes and
   carry on in a new file by itself, so the rest of the service is not lost while nobody is looking at this screen. */
function recAutoResume(btn){
  clearInterval(rec.autoT);let n=0;btn.textContent="● Record (resuming…)";
  rec.autoT=setInterval(async()=>{
    if(rec.mr||rec.hws){clearInterval(rec.autoT);rec.autoT=0;return;}            // someone pressed Record already
    if(++n>200){clearInterval(rec.autoT);rec.autoT=0;btn.textContent="● Record";toast("The built-in recorder did not come back, so the recording was not continued. Press Record to start again.",12000);return;}
    recH.info=null;if(!(await recInfo()))return;
    if(rec.mr||rec.hws||!rec.autoT)return;
    clearInterval(rec.autoT);rec.autoT=0;rec.stopping=false;toast("The recorder is back: recording continues in a new file.",6000);recHelper(btn);
  },3000);
}
/* recording from the stream: the helper saves the stream's own picture and sound as they go out, so the computer encodes the video only once */
function recFromStream(btn){
  const name=`${($("#rcName").value||"TRMWO Service").replace(/[\\/:*?"<>|]+/g," ").trim()} ${stamp()}`;
  let ws;try{ws=new WebSocket(X.relayAddr()());}catch{toast("Couldn't reach the built-in recorder.");return;}
  rec.hws=ws;rec.bytes=0;rec.hpath="";rec.hbytes=0;btn.textContent="Starting…";
  const fail=msg=>{toast(msg,7000);try{ws.close();}catch{}recFinish(btn);};
  const t=setTimeout(()=>{if(!rec.mr)fail("The built-in recorder didn't answer.");},8000);
  const preset=(recH.info.presets.find(x=>x.ok&&!x.audioOnly)||{}).id||"";
  ws.onopen=()=>ws.send(JSON.stringify({type:"rec-start",fromStream:true,preset,folder:$("#rcHDir").value.trim(),name}));
  ws.onmessage=e=>{let m;try{m=JSON.parse(e.data);}catch{return;}
    if(m.type==="rec-ready"){clearTimeout(t);rec.hpath=m.path;bakStart($("#rcHDir").value.trim(),m.path.split(/[\\/]/).pop().replace(/\.[^.]+$/,""));
      rec.mr={state:"recording",fromStream:true,stop(){if(this.state==="inactive")return;this.state="inactive";rec.stopping=true;bakStop();btn.textContent="Saving…";try{ws.send(JSON.stringify({type:"rec-stop"}));}catch{}
        setTimeout(()=>{if(rec.hws===ws){try{ws.close();}catch{}recFinish(btn);}},30000);}};
      rec.start=now();btn.textContent="■ Stop";btn.classList.remove("red");$("#recPill").classList.add("rec");$("#recPill").hidden=false;
      toast(`Recording from the stream to ${m.path}`,4000);}
    else if(m.type==="rec-stats"){rec.hbytes=m.bytes;$("#recPill").title=`Recording from the stream · ${fmtBytes(m.bytes)} so far · ${rec.hpath}`;}
    else if(m.type==="rec-note"){toast(m.message,8000);}
    else if(m.type==="rec-error"||m.type==="error"){clearTimeout(t);fail("Recording couldn't start: "+m.message);}
    else if(m.type==="rec-ended"){const p=m.path||rec.hpath;try{ws.onclose=null;ws.close();}catch{}const ran=now()-rec.start;
      if(m.ok)toast(`Recording saved: ${p}${rec.hbytes?" ("+fmtBytes(rec.hbytes)+")":""}`,8000);else toast("The recording stopped with a problem: "+(m.message||""),8000);
      if(m.ok)try{dispatchEvent(new CustomEvent("trmwo:rec-ended",{detail:{path:p,dur:ran/1000}}));}catch{}
      bakStop();recFinish(btn);}};
  ws.onclose=()=>{clearTimeout(t);if(rec.hws===ws&&rec.mr){toast("The connection to the recorder closed. The file so far is saved at "+rec.hpath,7000);recFinish(btn);}};
}
/* recording through the native engine: the engine records the program it makes; pre = seconds before the click (Mark) */
function recEngine(btn,pre){
  const name=`${($("#rcName").value||"TRMWO Service").replace(/[\\/:*?"<>|]+/g," ").trim()} ${stamp()}`;
  let ws;try{ws=new WebSocket(X.relayAddr()());}catch{toast("Couldn't reach the built-in recorder.");return;}
  rec.hws=ws;rec.bytes=0;rec.hpath="";rec.hbytes=0;btn.textContent="Starting…";
  const fail=msg=>{toast(msg,7000);try{ws.close();}catch{}recFinish(btn);};
  const t=setTimeout(()=>{if(!rec.mr)fail("The recorder didn't answer.");},10000);
  const f=$("#rcFmt").value,preset=/^(mp4|mkv|ts|mov|mxf|avi)-/.test(f)?f:"mkv-h264";
  const same=$("#rcSame").value!=="own";   // "same as the stream" (the default): one encode, the stream's quality; otherwise the quality set above
  ws.onopen=()=>ws.send(JSON.stringify({type:"rec-start",preset,folder:$("#rcHDir").value.trim(),name,fromStream:same,preroll:pre,videoKbps:+$("#rcVq").value||12000,audioBps:+$("#rcAq").value||192000}));
  ws.onmessage=e=>{let m;try{m=JSON.parse(e.data);}catch{return;}
    if(m.type==="rec-ready"){clearTimeout(t);rec.hpath=m.path;
      rec.mr={state:"recording",fromStream:true,stop(){if(this.state==="inactive")return;this.state="inactive";rec.stopping=true;btn.textContent="Saving…";try{ws.send(JSON.stringify({type:"rec-stop"}));}catch{}
        setTimeout(()=>{if(rec.hws===ws){try{ws.close();}catch{}recFinish(btn);}},30000);}};
      rec.start=now()-(m.preroll||0)*1000;btn.textContent="■ Stop";btn.classList.remove("red");$("#recPill").classList.add("rec");$("#recPill").hidden=false;
      try{window.TRMWO_onRecStart&&window.TRMWO_onRecStart(m);}catch{}
      toast(m.preroll?`Recording to ${m.path}, starting ${m.preroll} s before the click`:`Recording to ${m.path}`,4000);
      if(m.asked&&!m.preroll)toast("Mark couldn't include the seconds before the click"+(m.prerollWhy?": "+m.prerollWhy:"")+". The recording starts now.",9000,"warn");
      if(m.formatChanged)toast("Mark needs H.264. This recording is MKV H.264, not "+String(m.formatChanged.from).split("-")[1].toUpperCase()+".",9000,"warn");
      const nt=$("#rcSameNote");if(nt&&m.kbps)nt.textContent=`The last recording used the stream's quality: ${(m.kbps/1000).toFixed(1)} Mbps video, ${m.akbps} kbps sound.`+($("#rcSame").value==="own"&&m.asked&&m.preroll?" Mark used the stream's quality so the seconds before the click could be kept.":"");}
    else if(m.type==="rec-stats"){rec.hbytes=m.bytes;$("#recPill").title=`Recording (native engine) · ${fmtBytes(m.bytes)} so far · ${rec.hpath}`;}
    else if(m.type==="rec-error"||m.type==="error"){clearTimeout(t);fail("Recording couldn't start: "+m.message);}
    else if(m.type==="rec-ended"){const p=m.path||rec.hpath;try{ws.onclose=null;ws.close();}catch{}const ran=now()-rec.start;
      if(m.ok)toast(`Recording saved: ${p}${rec.hbytes?" ("+fmtBytes(rec.hbytes)+")":""}`,8000);else toast("The recording stopped with a problem: "+(m.message||""),8000);
      if(m.ok)try{dispatchEvent(new CustomEvent("trmwo:rec-ended",{detail:{path:p,dur:ran/1000}}));}catch{}
      recFinish(btn);}};
  ws.onclose=()=>{clearTimeout(t);if(rec.hws===ws&&rec.mr){toast("The connection to the recorder closed. The engine keeps the file; it is at "+rec.hpath,7000);recFinish(btn);}};
}
function recHelper(btn){
  const id=$("#rcFmt").value,pr=recH.info.presets.find(x=>x.id===id);
  if(!pr||!pr.ok){toast("That format isn't available on this computer. Pick another in Recording settings.");return;}
  const audioOnly=pr.audioOnly,h264In=!audioOnly&&/h264/.test(id);
  let type="";
  if(audioOnly)type=["audio/webm;codecs=opus","audio/webm","audio/mp4"].find(t=>MediaRecorder.isTypeSupported(t))||"";
  else type=(h264In?["video/webm;codecs=h264,opus","video/webm;codecs=vp8,opus"]:["video/webm;codecs=h264,opus","video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus"]).concat(["video/webm","video/mp4"]).find(t=>MediaRecorder.isTypeSupported(t))||"";
  const pass=h264In&&/webm;codecs=h264/.test(type);
  const vq=(+$("#rcVq").value||8000),vbps=pass?vq*1000:Math.min(80e6,Math.max(12e6,vq*1500));   // re-encoded formats get a clean, high-quality picture to work from
  if(!audioOnly){rec.vs=X.recSource().captureStream(+$("#rcFps").value||30);}
  const tracks=[...(rec.vs?rec.vs.getVideoTracks():[])];if(audio.dest)tracks.push(...audio.dest.stream.getAudioTracks());
  if(audioOnly&&!tracks.length){toast("There's no sound to record yet.");return;}
  const name=`${($("#rcName").value||"TRMWO Service").replace(/[\\/:*?"<>|]+/g," ").trim()} ${stamp()}`;
  let ws;try{ws=new WebSocket(X.relayAddr()());}catch{toast("Couldn't reach the built-in recorder.");return;}
  rec.hws=ws;rec.bytes=0;rec.hpath="";rec.hbytes=0;btn.textContent="Starting…";
  const fail=msg=>{toast(msg,7000);try{rec.mr&&rec.mr.state!=="inactive"&&rec.mr.stop();}catch{}try{ws.close();}catch{}recFinish(btn);};
  const t=setTimeout(()=>{if(!rec.mr)fail("The built-in recorder didn't answer. Try again, or switch Recorder to Browser in Recording settings.");},8000);
  ws.onopen=()=>ws.send(JSON.stringify({type:"rec-start",encoder:$("#rcEnc").value,preset:id,folder:$("#rcHDir").value.trim(),name,inputH264:pass,videoKbps:vq,audioBps:+$("#rcAq").value||192000,fps:+$("#rcFps").value||30,height:pgm.height}));
  ws.onmessage=e=>{let m;try{m=JSON.parse(e.data);}catch{return;}
    if(m.type==="rec-ready"){clearTimeout(t);rec.hpath=m.path;bakStart($("#rcHDir").value.trim(),m.path.split(/[\\/]/).pop().replace(/\.[^.]+$/,""));
      let mr;try{mr=new MediaRecorder(new MediaStream(tracks),{mimeType:type,...(audioOnly?{}:{videoBitsPerSecond:vbps,videoKeyFrameIntervalDuration:2000}),audioBitsPerSecond:audioOnly?256000:Math.max(192000,+$("#rcAq").value||192000)});}
      catch(err){try{ws.send(JSON.stringify({type:"rec-stop"}));}catch{}fail("Recording couldn't start: "+err.message);return;}
      mr.ondataavailable=ev=>{if(ev.data.size&&ws.readyState===1){ws.send(ev.data);rec.bytes+=ev.data.size;}};
      mr.onstop=()=>{rec.stopping=true;bakStop();btn.textContent="Saving…";setTimeout(()=>{try{ws.send(JSON.stringify({type:"rec-stop"}));}catch{}},700);
        setTimeout(()=>{if(rec.hws===ws){toast("The recording is taking long to finish. It's saved at "+rec.hpath,7000);try{ws.close();}catch{}recFinish(btn);}},30000);};
      mr.start(1000);rec.mr=mr;rec.start=now();btn.textContent="■ Stop";btn.classList.remove("red");$("#recPill").classList.add("rec");$("#recPill").hidden=false;
      toast(`Recording to ${m.path}`,4000);}
    else if(m.type==="rec-stats"){rec.hbytes=m.bytes;$("#recPill").title=`Recording ${fmtBytes(m.bytes)} so far · ${rec.hpath}`;}
    else if(m.type==="rec-error"){clearTimeout(t);fail("Recording couldn't start: "+m.message);}
    else if(m.type==="error"){clearTimeout(t);fail(m.message);}
    else if(m.type==="rec-ended"){const p=m.path||rec.hpath;try{ws.onclose=null;ws.close();}catch{}
      const byItself=!!rec.mr&&!rec.stopping,ran=now()-rec.start;   // it ended although nobody pressed Stop (the recorder was closed or restarted)
      if(m.ok)toast(`Recording saved: ${p}${rec.hbytes?" ("+fmtBytes(rec.hbytes)+")":""}`,8000);
      if(m.ok&&!byItself)try{dispatchEvent(new CustomEvent("trmwo:rec-ended",{detail:{path:p,dur:ran/1000}}));}catch{}   // the sermon pack offers itselfelse toast("The recording ended with a problem"+(m.message?": "+m.message:"")+". What was recorded is in "+p,9000);
      try{if(rec.mr&&rec.mr.state!=="inactive"){rec.mr.onstop=null;rec.mr.stop();}}catch{}
      recFinish(btn);
      if(byItself&&ran>10000&&(rec.autoN=(rec.autoN||0)+1)<=5)recAutoResume(btn);}
  };
  ws.onclose=()=>{clearTimeout(t);if(rec.hws!==ws)return;
    const lost=!!(rec.mr&&!rec.stopping);
    if(lost)toast("The connection to the built-in recorder was lost. The file so far is saved at "+rec.hpath+". Recording will continue in a new file as soon as the recorder is back.",10000);
    try{if(rec.mr&&rec.mr.state!=="inactive"){rec.mr.onstop=null;rec.mr.stop();}}catch{}recFinish(btn);
    if(lost)recAutoResume(btn);};
}
$("#ccGrade").onclick=()=>{if(X.ccInp()){$("#dlgCamCfg").close();openGrade(X.ccInp());}};
$("#btnSnap").onclick=()=>pgm.toBlob(b=>b&&saveBlob(b,`program-${stamp()}.png`));
return {rec,stamp,saveBlob,recH,fmtBytes};
};
