/* Revival Studio: the listening level meter
 * Loaded before the app (see index.html). The app calls TRMWO_listenmeter() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_listenmeter=function(X){
const audio=X.audio,listen=X.listen,OFF=X.OFF;
const $=X.$,ensureAudio=(...a)=>X.ensureAudio(...a),now=(...a)=>X.now(...a),listMics=(...a)=>X.listMics(...a),toast=(...a)=>X.toast(...a),readDb=(...a)=>X.readDb(...a),lAuto=(...a)=>X.lAuto(...a);
/* ---------- listening level meter ---------- */
const LM={stream:null,an:null,lvl:-90,sound:false,speech:false,words:0,err:"",state:""};
function listenDeviceId(){const v=$("#lMic").value;return v==="prog"?(audio.micDev||""):v==="default"?"":v;}
async function startListenMeter(){
  LM.err="";LM.label="";
  try{
    const ctx=ensureAudio();if(!ctx)throw new Error("audio");if(ctx.state==="suspended")ctx.resume();
    // speech recognisers work best with the browser's noise and echo clean-up switched on (unlike the program mic)
    const id=listenDeviceId(),base={echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1};
    // the same microphone as the program: share it (a copy of its sound). Safari, and some sound cards on Windows,
    // let only one part of an app open a microphone; opening it twice silences one of them.
    const progTrack=audio.micStream&&audio.micStream.getAudioTracks()[0];
    const share=progTrack&&progTrack.readyState==="live"&&($("#lMic").value==="prog"||id===audio.micDev);
    let s;if(share)s=new MediaStream([progTrack.clone()]);
    else try{s=await navigator.mediaDevices.getUserMedia({audio:id?{...base,deviceId:{exact:id}}:base});}
    catch(e){if(!id||e.name==="NotAllowedError")throw e;s=await navigator.mediaDevices.getUserMedia({audio:base});}
    if(!listen.on){s.getTracks().forEach(t=>t.stop());return;}
    LM.stream=s;LM.label=s.getAudioTracks()[0]?.label||"";
    {const tr=s.getAudioTracks()[0];if(tr)tr.onended=()=>{if(LM.stream===s&&listen.on&&X.micLost)X.micLost();};}   // unplugged: the app waits for it and listens again by itself
    $("#lMeter").title="Listening to: "+(LM.label||"the default microphone");
    // listening chain (never mixed into the stream): mic → automatic level → meter, offline engine, online engine
    const src=ctx.createMediaStreamSource(s);LM.src=src;LM.boost=ctx.createGain();LM.boost.gain.value=LM.gainNow||1;
    LM.an=ctx.createAnalyser();LM.an.fftSize=1024;
    // voice cleanup (filters) sits between the microphone and everything that listens
    if(X.vcBuild){LM.vc=X.vcBuild(ctx);src.connect(LM.vc.in);LM.vc.out.connect(LM.boost);}else src.connect(LM.boost);
    LM.boost.connect(LM.an);
    try{LM.dst=ctx.createMediaStreamDestination();LM.boost.connect(LM.dst);LM.track=LM.dst.stream.getAudioTracks()[0];}catch{LM.dst=null;LM.track=null;}
    LM.loud=0;LM.quiet=now();
    if(!X.audioDevs().some(d=>d.label))listMics();
  }catch(e){LM.err="Level unavailable";if(e&&e.name==="NotAllowedError")toast("The microphone is blocked for this app. Allow it from the icon in the address bar (or Windows Settings → Privacy → Microphone), then press Start listening again.",7000);}
}
function stopListenMeter(){try{if(LM.vc){LM.vc.in.disconnect();LM.vc.out.disconnect();}}catch{}LM.vc=null;try{LM.src&&LM.src.disconnect();LM.boost&&LM.boost.disconnect();}catch{}LM.src=LM.boost=LM.dst=LM.track=null;LM.stream&&LM.stream.getTracks().forEach(t=>t.stop());LM.stream=null;LM.an=null;LM.lvl=-90;LM.sound=LM.speech=false;}
const lcv=$("#lCanvas");
function drawListenMeter(){
  const c=lcv.getContext("2d"),W=lcv.width,H=lcv.height;c.clearRect(0,0,W,H);
  if(LM.an){const r=readDb(LM.an);LM.lvl=r.pk>LM.lvl?r.pk:Math.max(r.pk,LM.lvl-1.8);
    // automatic level: lifts a quiet or distant microphone (up to 8×) and pulls back a loud one, so speech reaches the recognisers clearly
    if(LM.boost&&lAuto()){const g=LM.boost.gain.value;let n=g;
      if(r.pk>-3)n=g*0.8;else if(r.pk>-8)n=g*0.97;else if(r.pk>-50&&r.pk<-20)n=g*1.03;
      n=Math.max(0.5,Math.min(8,n));if(Math.abs(n-g)>0.001){LM.boost.gain.setTargetAtTime(n,LM.boost.context.currentTime,.05);LM.gainNow=n;}}
    else if(LM.boost&&LM.boost.gain.value!==1){LM.boost.gain.value=1;LM.gainNow=1;}
  }else LM.lvl=-90;
  const f=Math.max(0,Math.min(1,(LM.lvl+60)/60)),seg=12,gap=3,n=Math.floor((W+gap)/(seg+gap));
  for(let i=0;i<n;i++){const x=i*(seg+gap),on=i/n<f;
    c.fillStyle=on?(i/n>.85?"#e5484d":i/n>.65?"#f2b134":"#2fbf71"):"#1a212b";c.fillRect(x,6,seg,H-12);}
  let st,cls;
  if(!listen.on){st="Not listening";cls="";}
  else if(now()-LM.words<2500){st="Hearing words";cls="words";}
  else if(LM.err){st=LM.speech?"Hearing speech":"Listening";cls=LM.speech?"words":"";}
  else if(LM.lvl>-48){st=LM.speech?"Hearing speech":"Hearing sound";cls=LM.speech?"words":"sound";}
  else{st="No sound";cls="quiet";}
  if(st!==LM.state){LM.state=st;$("#lState").textContent=st;$("#lMeter").className="lmeter "+cls;}
  /* the wave on the Stop listening button (when Advanced is off): its height follows the microphone and its colour says what is heard,
   * the same as the Advanced meter: green = words, gold = sound but no words yet, grey = no sound, red = the microphone cannot be used.
   * Written only when it changes. */
  {const q=!listen.on?0:LM.err?3:Math.round(f*6),wc=!listen.on?"":LM.err&&!LM.stream?"err":cls==="words"?"words":cls==="sound"?"sound":cls==="quiet"?"quiet":"sound",k=q+":"+wc;
    if(k!==LM.wv){LM.wv=k;const w=document.querySelector("#btnListen .lwave");
      if(w){w.style.setProperty("--lv",(.28+.72*q/6).toFixed(2));w.dataset.st=wc;}else LM.wv="";const b=$("#btnListen");if(b)b.title=listen.on?st+" · press to stop listening":"";}}
  if(listen.on&&!LM.err){const t=now();
    if(LM.lvl>-48)LM.loud=LM.loud||t;
    if(st==="No sound"&&t-listen.t0>9000&&!(listen.hinted&1)){listen.hinted|=1;
      toast(`The listening mic (${LM.label||"default microphone"}) hears nothing. Choose the right mic in the box next to the language, or check that it is switched on and not muted.`,8000);}
    if(LM.loud&&t-LM.loud>20000&&t-LM.words>20000&&!(listen.hinted&2)){listen.hinted|=2;
      toast(OFF.rec?"Sound is coming in but the offline engine understands no words. Speak closer to the mic or turn the mic level up in the Audio mixer. With internet, the Automatic speech engine uses the more accurate online engine.":"Sound is coming in but no words are understood. Check the internet connection and the language. If you chose a mic other than the computer default, update Chrome or Edge, or set that mic as the default in Windows sound settings.",9000);}
  }
}
return {LM,startListenMeter,stopListenMeter,drawListenMeter};
};
