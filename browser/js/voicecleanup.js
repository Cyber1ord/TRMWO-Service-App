/* Revival Studio: voice cleanup for the listener
 * Loaded before the app (see index.html). The app calls TRMWO_voicecleanup() once and hands over what this part borrows from the rest of the app.
 * Makes words easier to hear over music for the offline and Whisper listeners (the sound the stream and recording get is not touched).
 * A small chain of filters sits between the microphone and the listener: low rumble out, music body down, speech range up, music calmed, hiss trimmed.
 * Also has a test: play a recording of your own service through the listener three ways and see which catches the most. */
window.TRMWO_voicecleanup=function(X){
const $=X.$,toast=(...a)=>X.toast(...a),store=X.store;
const LEVELS={
  off:{hp:10,shelfF:200,shelfG:0,pkF:2200,pkG:0,pkQ:1,lp:20000,thr:0,ratio:1,knee:0,make:1,
    desc:"No cleanup: the listener hears the sound as it comes in."},
  light:{hp:90,shelfF:220,shelfG:-4,pkF:2200,pkG:3,pkQ:1,lp:7500,thr:-32,ratio:3,knee:20,make:1.3,
    desc:"Lifts speech and calms steady music. Best for most services."},
  strong:{hp:140,shelfF:260,shelfG:-9,pkF:2500,pkG:6,pkQ:1.1,lp:6500,thr:-36,ratio:6,knee:12,make:1.8,
    desc:"Calms music harder. Helps with a loud band, can clip soft words."}};
const NAMES={off:"Off",light:"Light",strong:"Strong"};
let level=LEVELS[store.get("vcLevel","light")]?store.get("vcLevel","light"):"light";
let live=null;   // the chain that is listening right now

/* ---------- the filter chain ---------- */
function build(ctx){
  const c={in:ctx.createGain(),out:ctx.createGain()};
  c.hp=ctx.createBiquadFilter();c.hp.type="highpass";c.hp.Q.value=0.7;
  c.shelf=ctx.createBiquadFilter();c.shelf.type="lowshelf";
  c.pk=ctx.createBiquadFilter();c.pk.type="peaking";
  c.lp=ctx.createBiquadFilter();c.lp.type="lowpass";c.lp.Q.value=0.7;
  c.comp=ctx.createDynamicsCompressor();c.comp.attack.value=0.01;c.comp.release.value=0.25;
  c.in.connect(c.hp);c.hp.connect(c.shelf);c.shelf.connect(c.pk);c.pk.connect(c.lp);c.lp.connect(c.comp);c.comp.connect(c.out);
  c.ctx=ctx;apply(c,level,true);live=c;return c;
}
function apply(c,lv,now){
  if(!c)return;const L=LEVELS[lv]||LEVELS.off,t=c.ctx.currentTime,k=now?0:0.05,nyq=c.ctx.sampleRate/2-200;
  const set=(p,v)=>{if(now)p.value=v;else p.setTargetAtTime(v,t,k);};
  set(c.hp.frequency,L.hp);set(c.shelf.frequency,L.shelfF);set(c.shelf.gain,L.shelfG);
  set(c.pk.frequency,L.pkF);set(c.pk.gain,L.pkG);c.pk.Q.value=L.pkQ;set(c.lp.frequency,Math.min(L.lp,nyq));
  set(c.comp.threshold,L.thr);set(c.comp.ratio,L.ratio);set(c.comp.knee,L.knee);set(c.out.gain,L.make);
}
function setLevel(lv,persist){
  if(!LEVELS[lv])return;level=lv;if(persist!==false)store.set("vcLevel",lv);apply(live,lv,false);ui();
}

/* ---------- the button and its window ---------- */
const btn=$("#btnVc"),dlg=$("#dlgVc");
function ui(){
  const lv=$("#vcLv");if(lv)lv.textContent=level==="off"?"":" · "+NAMES[level];
  document.querySelectorAll("#vcSeg button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.k===level)));
  const d=$("#vcDesc");if(d)d.textContent=LEVELS[level].desc;
}
let raf=0;
function meter(){
  const cv=$("#vcMeter");if(!cv||!dlg.open){raf=0;return;}
  const c=cv.getContext("2d"),W=cv.width,H=cv.height;c.clearRect(0,0,W,H);
  const LM=X.LM();let lvl=-90;try{if(LM&&LM.an)lvl=X.readDb(LM.an).pk;}catch{}
  const f=Math.max(0,Math.min(1,(lvl+60)/60)),seg=10,gap=3,n=Math.floor((W+gap)/(seg+gap));
  for(let i=0;i<n;i++){const on=i/n<f;c.fillStyle=on?(i/n>.85?"#e5484d":i/n>.65?"#f2b134":"#2fbf71"):"#1a212b";c.fillRect(i*(seg+gap),3,seg,H-6);}
  $("#vcMeterTxt").textContent=X.listenOn()?"":"Press Start listening to see the level";
  raf=requestAnimationFrame(meter);
}
btn.onclick=()=>{ui();$("#vcAuto").checked=$("#lAuto").checked;dlg.showModal();if(!raf)raf=requestAnimationFrame(meter);};
dlg.addEventListener("click",e=>{if(e.target===dlg&&!T.active)dlg.close();});   // a click outside the window closes it
dlg.addEventListener("close",()=>{if(T.active)return;});
document.querySelectorAll("#vcSeg button").forEach(b=>b.onclick=()=>{if(T.active)return;setLevel(b.dataset.k);});
$("#vcAuto").onchange=e=>{const a=$("#lAuto");a.checked=e.target.checked;a.dispatchEvent(new Event("change",{bubbles:true}));};
ui();

/* ---------- the test ---------- */
const T={active:false,file:null,words:0,refs:0,lyr:0,res:null};
// the app hands every finished sentence to feed() while a test runs: they are counted and nothing else happens (no verse goes on air)
function feed(text,final){
  if(!T.active)return false;
  if(final){T.words+=(String(text).match(/[\p{L}\p{N}']+/gu)||[]).length;try{T.refs+=X.refs(text);}catch{}try{T.lyr+=X.lyrics(text);}catch{}}
  return true;
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const say=(t,cls)=>{const m=$("#vcTestMsg");m.textContent=t;m.className="hint"+(cls?" "+cls:"");};
$("#vcPick").onchange=e=>{T.file=e.target.files&&e.target.files[0]||null;$("#vcFile").textContent=T.file?T.file.name:"No recording chosen";$("#vcRes").hidden=true;say(T.file?"Ready. The first minute of the recording is used.":"");};
async function run(){
  if(T.active)return;if(!T.file){say("Choose a recording first.","warn");return;}
  const ctx=X.ensureAudio();if(!ctx){say("The sound system isn't available.","warn");return;}
  const wasOn=X.listenOn(),keep=level;let LM=null;
  T.active=true;$("#vcGo").disabled=true;$("#vcRes").hidden=true;
  try{
    say("Opening the recording…");
    const buf=await ctx.decodeAudioData(await T.file.arrayBuffer());
    const secs=Math.min(60,buf.duration);
    if(!wasOn){say("Starting the listener…");await X.startListening();}
    for(let i=0;i<180&&!X.engineReady();i++)await sleep(500);
    if(!X.engineReady())throw new Error("The offline or Whisper listener isn't running. Choose “Offline” or a Whisper engine in the box next to the language, then test again.");
    LM=X.LM();if(!LM||!LM.vc||!LM.src)throw new Error("The listener isn't ready. Press Start listening and try again.");
    const res={};
    for(const [i,k] of ["off","light","strong"].entries()){
      say(`Listening to the recording with cleanup ${NAMES[k]}… (${i+1} of 3, about ${Math.round(secs)} seconds each). Please stay quiet.`);
      setLevel(k,false);T.words=T.refs=T.lyr=0;
      try{LM.src.disconnect(LM.vc.in);}catch{}
      const bs=ctx.createBufferSource();bs.buffer=buf;bs.connect(LM.vc.in);bs.start(0,0,secs);
      await sleep(secs*1000+4000);
      try{bs.stop();}catch{}try{bs.disconnect();}catch{}
      try{LM.src.connect(LM.vc.in);}catch{}
      res[k]={words:T.words,refs:T.refs,lyr:T.lyr};
    }
    T.res=res;showResults(res);
  }catch(e){say(String(e&&e.message||e),"warn");}
  finally{
    T.active=false;$("#vcGo").disabled=false;setLevel(keep,false);
    try{if(LM&&LM.src&&LM.vc)LM.src.connect(LM.vc.in);}catch{}
    if(!wasOn&&X.listenOn())X.stopListening();
  }
}
function showResults(r){
  const score=x=>x.words+6*x.refs+3*x.lyr;let best="light",bs=-1;
  for(const k of ["light","strong","off"]){const s=score(r[k]);if(s>bs){bs=s;best=k;}}   // a tie goes to the gentler choice
  const rows=[["Words understood","words"],["Verses found","refs"],["Lyric lines followed","lyr"]];
  $("#vcTbl").innerHTML="<tr><th></th>"+["off","light","strong"].map(k=>`<th>${NAMES[k]}</th>`).join("")+"</tr>"+
    rows.map(([n,f])=>{const mx=Math.max(r.off[f],r.light[f],r.strong[f]);return `<tr><td>${n}</td>`+["off","light","strong"].map(k=>`<td${r[k][f]===mx&&mx>0?' class="vcbest"':""}>${r[k][f]}</td>`).join("")+"</tr>";}).join("");
  const none=bs===0;
  $("#vcAdvice").textContent=none?"Nothing was understood in this clip, with or without cleanup. Try a clip where the words are clearer, or check that an offline or Whisper engine is selected.":`${NAMES[best]} worked best for this clip.`;
  const use=$("#vcUse");use.hidden=none;use.textContent="Use "+NAMES[best];use.onclick=()=>{setLevel(best);toast("Voice cleanup: "+NAMES[best],2500);};
  $("#vcRes").hidden=false;say("Done.");
}
$("#vcGo").onclick=run;
return {build,setLevel,feed,level:()=>level,active:()=>T.active};
};
