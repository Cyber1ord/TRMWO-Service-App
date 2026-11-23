/* Revival Studio: Autopilot (Watch mode)
 * Loaded before the app (see index.html). The app calls TRMWO_autopilot() once and hands over what this part borrows from the rest of the app (X).
 * Autopilot will one day run the service by itself. This first step only WATCHES: it listens to the sound going out, works out what is
 * happening (singing, someone speaking, quiet), and writes down what it WOULD do (start listening, show the lyrics, switch camera, start or
 * stop recording, mark a moment). It never changes anything. The operator marks each line right or wrong, and when the operator does the
 * same thing within 20 seconds it counts as right by itself. The score says when Autopilot is ready to be trusted with more.
 *
 * Telling singing from speech with one stereo feed: speech stops and starts (many short quiet gaps between words); singing holds its sound.
 * So the share of quiet moments in the last 4 seconds is the main sign; a steady beat in the bass is a second sign of music. Cheap: one
 * analyser read every 50 ms.
 * Who is speaking: people taught under "People" are recognised by voice (voices.js) and by face (faces.js), and their role says what Autopilot
 * would do. Two switches let it act by itself: Now ministering by voice/face, and switching cameras (with a hold and a pause after a manual cut). */
window.TRMWO_autopilot=function(X){
const $=X.$,store=X.store,toast=(...a)=>X.toast(...a);
const C=Object.assign({mode:"off",camSing:"",camTalk:"",nmReady:true,nmShow:false,camAuto:false},store.get("ap",{}));
const save=()=>store.set("ap",{mode:C.mode,camSing:C.camSing,camTalk:C.camTalk,nmReady:C.nmReady,nmShow:C.nmShow,camAuto:C.camAuto});
const STATS=Object.assign({},store.get("apStats",{}));   // kind -> {right, wrong, missed}
const saveStats=()=>store.set("apStats",STATS);
const KINDS={voice:"Know who is speaking",nm:"Now ministering",slides:"Announcements / prayer",listen:"Start listening",lyrics:"Show lyrics",cam:"Switch camera",recStart:"Start recording",recStop:"Stop recording",mark:"Mark a moment",verse:"Show a verse"};
const on=()=>C.mode!=="off"&&(!window.TRMWO_FT||window.TRMWO_FT.on("autopilot"));
const V=window.TRMWO_voices({store});
/* faces: one camera every 1.5 s (the program camera every other time), only while Autopilot is on and someone has a face print */
const FC=window.TRMWO_faces?window.TRMWO_faces({}):null;
const SEENF={};   // camera id -> {at, list:[{pid, size}]}
let fBusy=false,fIdx=0;
let noScan=false;   // tests put faces in by hand
async function faceScan(){
  if(noScan||!on()||!FC||fBusy||(window.TRMWO_FT&&!window.TRMWO_FT.on("autopilot")))return;
  const people=V.list().filter(p=>p.face);if(!people.length)return;
  const cams=X.inputs().filter(i=>i.el&&i.el.tagName==="VIDEO"&&i.el.readyState>=2&&i.el.videoWidth);if(!cams.length)return;
  const pg=cams.find(c=>String(c.id)===String(X.programId())),pick=fIdx++%2===0&&pg?pg:cams[fIdx%cams.length];
  fBusy=true;const t0=performance.now();
  try{const fs=await FC.faces(pick.el),list=[];for(const f of fs.slice(0,6)){const m=FC.match(f.d,people);if(m)list.push({pid:m.p.id,size:f.w*f.h,dist:m.dist,d:f.d});}SEENF[pick.id]={at:Date.now(),list};}
  catch(e){}finally{fBusy=false;fCost=performance.now()-t0;}
}
/* the next look: every 1.5 s, but never more than a fifth of the computer's time (a slow computer without a graphics card looks less
   often), and not at all while the stream is short of power */
let fCost=0;
(function loop(){setTimeout(async()=>{try{if(!(X.busy&&X.busy()))await faceScan();}catch{}loop();},Math.max(1500,fCost*4));})();
const faceOn=(pid,ms=6000)=>{let best=null,bs=0;for(const [cid,r] of Object.entries(SEENF)){if(Date.now()-r.at>ms)continue;for(const x of r.list)if(x.pid===pid&&x.size>bs){bs=x.size;best=cid;}}return best;};
const faceOnProgram=()=>{const r=SEENF[String(X.programId())];if(!r||Date.now()-r.at>4500||!r.list.length)return null;return r.list.slice().sort((a,b)=>b.size-a.size)[0].pid;};
const ROLES={pastor:"Pastor / minister",worship:"Worship leader",mc:"MC / announcer",prayer:"Prayer leader",other:"Other"};

/* ---------- hearing: singing, speaking or quiet ---------- */
const H={an:null,td:null,fb:null,rms:[],onsets:[],prevE:0,flux:[],last:-9,secs:[],state:"quiet",since:performance.now()/1000,conf:0,level:-90,lastSec:0};
function ensure(){
  const a=X.audio();if(!a||!a.ctx||!a.master)return false;
  if(!H.an){H.an=a.ctx.createAnalyser();H.an.fftSize=1024;H.an.smoothingTimeConstant=0;H.td=new Float32Array(1024);H.fb=new Float32Array(512);a.master.connect(H.an);}
  return true;
}
function frame(){
  if(!on()||!ensure())return;
  const t=performance.now()/1000;
  H.an.getFloatTimeDomainData(H.td);let s=0;for(let i=0;i<H.td.length;i++)s+=H.td[i]*H.td[i];
  const rms=Math.sqrt(s/H.td.length);H.rms.push(rms);if(H.rms.length>80)H.rms.shift();   // 4 s
  // a beat in the bass (40-180 Hz): sudden rises at a steady pace mean music
  H.an.getFloatFrequencyData(H.fb);const bw=H.an.context.sampleRate/H.an.fftSize,lo=Math.max(1,Math.round(40/bw)),hi=Math.max(lo+1,Math.round(180/bw));
  let E=0;for(let i=lo;i<=hi;i++)E+=Math.pow(10,H.fb[i]/10);E/=(hi-lo+1);
  const fl=Math.max(0,E-H.prevE);H.prevE=E;H.flux.push(fl);if(H.flux.length>40)H.flux.shift();
  let m=0;for(const v of H.flux)m+=v;m/=H.flux.length;let sd=0;for(const v of H.flux)sd+=(v-m)*(v-m);sd=Math.sqrt(sd/H.flux.length);
  if(10*Math.log10(E+1e-12)>-55&&fl>m+1.6*sd+1e-9&&fl>1e-7&&t-H.last>.26){H.last=t;H.onsets.push(t);}
  while(H.onsets.length&&t-H.onsets[0]>4)H.onsets.shift();
  const sr=H.an.context.sampleRate;V.feed(H.td,sr);V.recFeed(H.td,sr);
  if(t-H.lastSec>=1){H.lastSec=t;second(t);}
}
function judge(){
  const r=H.rms;if(r.length<40)return{c:"quiet",ler:0,beat:false,db:-90};
  const mean=r.reduce((a,b)=>a+b,0)/r.length,db=20*Math.log10(mean+1e-9);
  if(db<-48)return{c:"quiet",ler:1,beat:false,db};
  const ler=r.filter(x=>x<mean*.5).length/r.length;   // share of quiet moments: speech has many, singing few
  let beat=false;const o=H.onsets;if(o.length>=5){const iv=[];for(let i=1;i<o.length;i++)iv.push(o[i]-o[i-1]);const mm=iv.reduce((a,b)=>a+b,0)/iv.length,ss=Math.sqrt(iv.reduce((a,b)=>a+(b-mm)*(b-mm),0)/iv.length);beat=mm>.25&&ss/mm<.35;}
  const c=ler>=.26&&!beat?"talk":ler<=.16||beat&&ler<.3?"sing":"unsure";
  return{c,ler,beat,db};
}
const NEED={sing:10,talk:12,quiet:20};   // seconds of the same sound before the state changes
function second(t){
  const j=judge();H.level=j.db;H.last1=j;H.secs.push(j.c);if(H.secs.length>30)H.secs.shift();
  const look=H.secs.slice(-12),n={sing:0,talk:0,quiet:0,unsure:0};for(const c of look)n[c]++;
  let best=H.state,bn=0;for(const k of ["sing","talk","quiet"])if(n[k]>bn){bn=n[k];best=k;}
  H.conf=look.length?bn/look.length:0;
  const run=(()=>{let k=0;for(let i=H.secs.length-1;i>=0&&H.secs[i]===best;i--)k++;return k;})();
  if(best!==H.state&&(run>=NEED[best]||bn>=NEED[best]&&H.conf>=.75)){const was=H.state;H.state=best;H.since=t;changed(was,best);}
  askTidy();speaker(j);if(PEND&&asking()){const p=PEND;PEND=null;act(p.v,p.how);}follow();rules(t);ui(true);
}
/* the person speaking moved (or another camera shows them bigger): go to the camera that shows their face, if the program doesn't */
function follow(){
  if(H.state!=="talk"||!SPK.cur||SPK.cur==="unknown")return;const p=V.list().find(v=>v.id===SPK.cur);if(!p||!p.face)return;
  const pg=String(X.programId()),onPg=SEENF[pg]&&Date.now()-SEENF[pg].at<4500&&SEENF[pg].list.some(x=>x.pid===p.id);if(onPg)return;
  const fc=faceOn(p.id,4500);if(fc&&fc!==pg&&camName(fc))camGo(fc,p.name+"'s face is on this camera");
}
/* who is speaking: the same voice for 2 checks in a row before it counts; an unknown voice for 3 */
const SPK={cur:null,cand:null,n:0,w:null,how:""};
function speaker(j){
  if(!(H.state==="talk"||j.c==="talk")){SPK.cand=null;SPK.n=0;SPK.w=null;return;}
  // the voice first; with no known voice, the face on the program camera while someone speaks (e.g. walking up before the voice is clear)
  const w=V.who();SPK.w=w;let id=null,p=null,how="voice";
  if(w&&w.v){id=w.v.id;p=w.v;}
  else{const fp=faceOnProgram();if(fp){p=V.list().find(x=>x.id===fp)||null;id=p?fp:null;how="face";}if(!id&&w)id="unknown";}
  if(!id||NOT[id]>Date.now())return;
  if(SPK.cand===id)SPK.n++;else{SPK.cand=id;SPK.n=1;}
  if(SPK.cur!==id&&SPK.n>=(p?(how==="face"?3:2):3)){SPK.cur=id;SPK.how=how;if(p)spoke(p,how);}
}
/* the minister for a voice: the one picked for it under Voices, or the one whose name matches */
function ministerFor(v){const L=X.ministers?X.ministers():[];if(v.nm){const m=L.find(x=>x.id===v.nm);if(m)return m;}
  const n=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim(),vn=n(v.name);return L.find(x=>n(x.name)===vn)||L.find(x=>vn&&n(x.name).includes(vn))||L.find(x=>vn&&vn.includes(n(x.name))&&n(x.name).length>3)||null;}
let nmLast="",selfNm=0;   // selfNm: when Autopilot itself showed a name (not counted as the operator's doing)
function spoke(v,how){
  const who=v.name,fcam=faceOn(v.id);
  const why=how==="face"?"face on the program camera while someone speaks":"voice recognised"+(fcam?", face seen too":"");
  // Ask first: the first time a person is recognised, the operator is asked if it is really them; once confirmed, the next check asks
  // about putting them on program (Now ministering, their camera)
  if(asking()&&!CONF[v.id]){ask("who","Is this "+who+"?",why,"Yes, it's "+who,"No",()=>{CONF[v.id]=Date.now();learn(v,how);PEND={v,how};},
    ()=>{if(SPK.cur===v.id)SPK.cur=null;SPK.cand=null;SPK.n=0;NOT[v.id]=Date.now()+60000;});return;}
  act(v,how,why);
}
function act(v,how,why0){
  const ft=id=>!window.TRMWO_FT||window.TRMWO_FT.on(id),who=v.name,fcam=faceOn(v.id);
  const why=why0||(how==="face"?"face on the program camera while someone speaks":"voice recognised"+(fcam?", face seen too":""));
  would("voice",who+" is speaking",why+" ("+(ROLES[v.role]||"")+")");
  // Now ministering: these two switches act even in Watch mode (the operator turned them on); in Ask first it asks
  const m=(C.nmReady||C.nmShow||asking())&&ministerFor(v);
  if(m&&m.id!==nmLast&&asking()){const by=how==="face"?who+"'s face":who+"'s voice";
    ask("nm","Show “Now ministering: "+m.name+"” on program?",by,"Show","Not now",()=>{nmLast=m.id;selfNm=Date.now();if(X.nmShowFor(m.id,10000)){const l=would("nmdo","Showed “Now ministering: "+m.name+"” for 10 s","you said yes");if(l)grade(l,"done");}},()=>{nmLast=m.id;});}
  else if(m&&m.id!==nmLast){nmLast=m.id;
    selfNm=Date.now();
    const by=how==="face"?who+"'s face":who+"'s voice";
    if(C.nmShow&&X.nmShowFor(m.id,10000)){const l=would("nmdo","Showed “Now ministering: "+m.name+"” for 10 s",by);if(l)grade(l,"done");}
    else if(C.nmReady&&X.nmReady(m.id)){const l=would("nmdo","Got “"+m.name+"” ready in Now ministering",by+" — press L to show");if(l)grade(l,"done");}}
  // their camera: the one showing their face now (largest), else the camera picked for them
  const cam=fcam&&camName(fcam)?fcam:v.cam;
  if(cam&&camName(cam))camGo(cam,fcam?who+"'s face is on this camera":who+"'s camera");
  if(v.role==="pastor"){if(!X.nmOn()&&!((C.nmShow||asking())&&m))would("nm","Show “Now ministering: "+who+"”",who+" started speaking",()=>X.nmOn());
    if(ft("listen")&&!X.listening())would("listen","Start listening (to show the verses)",who+" is preaching",()=>X.listening());}
  if(v.role==="worship"&&ft("lyrics")&&!X.lyricsOn()){const nx=X.nextSong();would("lyrics",nx?"Show the lyrics of “"+nx+"”":"Show the lyrics",who+" (worship leader) is speaking",()=>X.lyricsOn());}
  if(v.role==="mc")would("slides","Show the announcements",who+" (MC) is speaking");
  if(v.role==="prayer")would("slides","Show a prayer slide or a wide shot",who+" (prayer leader) is speaking");
}
/* ---------- Ask first (test phase): nothing reaches the program until the operator says yes ---------- */
const ASK=[],CONF={},NOT={};let askSeq=0,PEND=null;   // CONF: people confirmed this session; NOT: "No" — not asked again for 60 s
const asking=()=>C.mode==="ask"&&on();
function ask(kind,text,why,yesL,noL,yes,no,stale){
  const i=ASK.findIndex(a=>a.kind===kind);if(i>=0){if(ASK[i].text===text)return;ASK.splice(i,1);}   // one question of each kind: a newer one replaces it
  const KW={who:"voice",nm:"nm",cam:"cam"},l=would(KW[kind]||kind,text.replace(/\?$/,""),why+" — asking you");
  ASK.push({id:++askSeq,kind,text,why,yesL,noL,yes,no,stale,t:Date.now(),l});X.log&&X.log("Autopilot asks: "+text);askUi();
}
function answer(id,yes){
  const i=ASK.findIndex(a=>a.id===id);if(i<0)return;const a=ASK.splice(i,1)[0];
  if(a.l)grade(a.l,yes?"right":"wrong");try{(yes?a.yes:a.no)&&(yes?a.yes:a.no)();}catch(e){console.warn(e);}
  X.log&&X.log("Autopilot: you said "+(yes?"yes":"no")+" to “"+a.text+"”");askUi();ui();
}
function askTidy(){const t=Date.now(),n=ASK.length;for(let i=ASK.length-1;i>=0;i--){const a=ASK[i];if(t-a.t>25000||!asking()||a.stale&&a.stale()){ASK.splice(i,1);if(a.kind==="who"){SPK.cur=null;SPK.cand=null;SPK.n=0;}}}if(ASK.length!==n)askUi();}
/* a confirmed face: the look the camera just had is added to their print, so it knows them better next time */
function learn(v,how){
  if(!v.face)return;const r=SEENF[String(X.programId())],e=r&&r.list.find(x=>x.pid===v.id&&x.d);if(!e)return;
  V.setFace(v.id,Object.assign({},v.face,{all:(v.face.all||[]).concat([e.d.map(x=>+x.toFixed(4))]).slice(-16)}));
}
const askBox=document.createElement("div");askBox.id="apAsk";askBox.setAttribute("role","alertdialog");askBox.setAttribute("aria-label","Autopilot asks");askBox.hidden=true;document.body.appendChild(askBox);
function askUi(){
  askBox.hidden=!ASK.length;askBox.innerHTML="";
  for(const a of ASK.slice(-3)){const d=document.createElement("div");d.className="apq";d.dataset.kind=a.kind;
    d.innerHTML=`<div><b></b><span class="aptag"></span></div><div class="apb"><button type="button" class="btn sm primary"></button><button type="button" class="btn sm"></button></div>`;
    d.querySelector("b").textContent=a.text;d.querySelector(".aptag").textContent=a.why;
    const [y,n]=d.querySelectorAll("button");y.textContent=a.yesL;n.textContent=a.noL;y.onclick=()=>answer(a.id,true);n.onclick=()=>answer(a.id,false);askBox.appendChild(d);}
}
const NAME={sing:"Singing",talk:"Someone speaking",quiet:"Quiet",unsure:"Not sure"};

/* ---------- what it would do ---------- */
const LOG=[];let seq=0;
function would(kind,what,why,expect){
  const t=Date.now();
  // the same suggestion again within a minute is left out
  if(LOG.some(l=>l.kind===kind&&l.what===what&&t-l.t<60000))return;
  const l={id:++seq,kind,what,why,t,res:"",expect};LOG.unshift(l);if(LOG.length>200)LOG.pop();
  X.log&&X.log("Autopilot would: "+what+" ("+why+")");
  ui();return l;
}
function grade(l,res,auto){
  if(!l||l.res)return;l.res=res;if(res==="done"){ui();return;}const s=STATS[l.kind]||(STATS[l.kind]={right:0,wrong:0,missed:0});
  if(res==="right")s.right++;else if(res==="wrong")s.wrong++;saveStats();ui();
}
const camName=id=>{const i=X.inputs().find(x=>String(x.id)===String(id));return i?i.name:"";};
let lastCamSug=0;
function changed(was,now){
  const lyOn=X.lyricsOn(),ft=id=>!window.TRMWO_FT||window.TRMWO_FT.on(id);
  if(now==="sing"){
    would("mark","Mark: a song started","singing for 10 s");
    if(ft("lyrics")&&!lyOn){const nx=X.nextSong();would("lyrics",nx?"Show the lyrics of “"+nx+"”":"Show the lyrics (no set list: pick the song)","singing for 10 s",()=>X.lyricsOn());}
  }
  if(now==="talk"){
    if(was==="sing")would("mark","Mark: talking started after the song","speaking for 12 s");
    if(ft("listen")&&!X.listening())would("listen","Start listening (to show the verses)","someone has been speaking for 12 s",()=>X.listening());
  }
  camFor(now,true);
}
function camFor(state,force){
  const want=state==="sing"?C.camSing:state==="talk"?C.camTalk:"";if(!want)return;
  const t=Date.now();if(!force&&t-lastCamSug<8000)return;
  if(camName(want))camGo(want,(state==="sing"?"singing":"someone speaking")+" — your camera for this");
}
/* a camera change: done by itself when "Switch cameras by itself" is on (each shot held at least 6 s, and a pause of 30 s after the
   operator cuts by hand), otherwise only written down */
let selfCut=0,selfCutTo="",lastCut=0,camPause=0;
function camGo(id,why){
  if(String(X.programId())===String(id))return;lastCamSug=Date.now();const t=Date.now();
  try{watchOperator();}catch{}   // a cut by hand in the last second is seen first, so Autopilot never undoes it
  if(asking()&&X.cutTo&&t>=camPause){ask("cam","Switch to "+camName(id)+"?",why,"Switch","Skip",()=>{const n=Date.now();selfCut=n;selfCutTo=String(id);lastCut=n;try{X.cutTo(+id||id);}catch{}},()=>{camPause=Date.now()+30000;},()=>String(X.programId())===String(id));return;}
  if(C.camAuto&&on()&&t-lastCut>=6000&&t>=camPause&&X.cutTo){selfCut=t;selfCutTo=String(id);lastCut=t;try{X.cutTo(+id||id);}catch{}const l=would("camdo","Switched to "+camName(id),why);if(l)grade(l,"done");return;}
  would("cam","Switch to "+camName(id),why+(C.camAuto&&t<camPause?" (paused: you cut by hand)":""),()=>String(X.programId())===String(id));
}
const R={soundFor:0,quietFor:0};
function rules(t){
  const q=H.state==="quiet";R.soundFor=q?0:R.soundFor+1;R.quietFor=q?R.quietFor+1:0;
  if(!X.recording()&&R.soundFor===60)would("recStart","Start recording","service sound for 1 minute and nothing is recording",()=>X.recording());
  if(X.recording()&&R.quietFor===300)would("recStop","Stop recording","quiet for 5 minutes",()=>!X.recording());
}
/* the verses found while listening: Autopilot would show the clear ones */
let lastDet="";
function verses(){
  const d=X.lastDetected();if(!d)return;const k=d.label+"|"+d.time;if(k===lastDet)return;const first=!lastDet;lastDet=k;if(first)return;
  const sure=(d.score==null||d.score>=.8);
  would("verse",(sure?"Show ":"Ask about ")+d.label,sure?"heard clearly while listening":"heard, but not sure",()=>X.verseShown(d.label));
}
/* the operator's own actions: the same thing within 20 s counts as right; a change Autopilot didn't see coming is noted as missed */
const SEEN={prog:null,rec:null,ly:null,ls:null,nm:null};
function watchOperator(){
  const now={prog:String(X.programId()),rec:X.recording(),ly:X.lyricsOn(),ls:X.listening(),nm:X.nmOn()},t=Date.now();
  if(SEEN.prog!==null)for(const k of Object.keys(now))if(now[k]!==SEEN[k]){
    const kind=k==="prog"?"cam":k==="rec"?(now.rec?"recStart":"recStop"):k==="ly"?(now.ly?"lyrics":null):k==="nm"?(now.nm?"nm":null):(now.ls?"listen":null);
    if(k==="prog"){lastCut=t;if(t-selfCut<3000&&now.prog===selfCutTo)continue;camPause=t+30000;}   // the operator cut by hand: automatic cuts wait 30 s
    if(!kind||(k==="nm"&&t-selfNm<15000))continue;
    const l=LOG.find(x=>x.kind===kind&&!x.res&&t-x.t<20000&&(!x.expect||x.expect()));
    if(l){l.agreed=true;grade(l,"right",true);}
    else if(kind!=="cam"||C.camSing||C.camTalk){const s=STATS[kind]||(STATS[kind]={right:0,wrong:0,missed:0});s.missed++;saveStats();
      const m={id:++seq,kind,what:"You: "+(kind==="cam"?"switched to "+camName(now.prog):KINDS[kind].toLowerCase()),why:"Autopilot didn't suggest this",t,res:"missed"};LOG.unshift(m);ui();}
  }
  Object.assign(SEEN,now);
}
setInterval(frame,50);
setInterval(()=>{if(on()){verses();watchOperator();}},1000);

/* ---------- the window ---------- */
const dlg=document.createElement("dialog");dlg.id="dlgAp";dlg.style.width="min(680px,calc(100vw - 32px))";
dlg.innerHTML=`<div class="ph">Autopilot <span class="spacer"></span><button class="btn sm" type="button" id="apClose">Done</button></div>
<div class="pb">
 <div class="hint">Autopilot will run the service by itself. For now it <b>watches</b>: it hears what is happening and writes down what it would do, without changing anything. Mark each line right or wrong; when you do the same thing yourself within 20 seconds it counts as right by itself.</div>
 <div class="line" style="margin-top:10px;gap:10px;flex-wrap:wrap">
  <label class="field" style="flex:1;min-width:170px"><span>Mode</span><select class="inp" id="apMode"><option value="off">Off</option><option value="watch">Watch only</option><option value="ask">Ask first (test): asks you before anything goes on program</option><option value="auto" disabled>Full auto (later)</option></select></label>
  <label class="field" style="flex:1;min-width:170px"><span>Camera while singing</span><select class="inp" id="apCamSing"></select></label>
  <label class="field" style="flex:1;min-width:170px"><span>Camera while someone speaks</span><select class="inp" id="apCamTalk"></select></label>
 </div>
 <div class="apnow" id="apNow"></div>
 <div class="apnm"><b>Acting by itself</b> <span class="aptag">(these act even in Watch mode; in Ask first it asks you instead)</span>
  <label class="check"><input type="checkbox" id="apNmReady"> Now ministering: get the right minister ready when their voice or face is recognised (you press L to show)</label>
  <label class="check"><input type="checkbox" id="apNmShow"> …and show it on screen for 10 s each time a different minister starts</label>
  <label class="check"><input type="checkbox" id="apCamAuto"> Switch cameras by itself: the camera showing the speaker's face, the singing camera during songs (each shot held at least 6 s; pauses 30 s after you cut by hand)</label></div>
 <details class="apvox" id="apVox"><summary>People: voices and faces <span class="aptag" id="apVoxN"></span></summary>
  <div class="hint" style="margin:6px 0">Teach each person once: their voice (about 30 seconds of talking, live or from a recording) and/or their face (10 seconds on a camera, or a few photos). RS keeps small prints (not the recordings or pictures) on this computer only. Teach only people who agree. Works best with clear speech and a face turned to the camera in good light.</div>
  <div id="apVoxList" class="apvlist"></div>
  <div class="line" style="gap:8px;flex-wrap:wrap;margin-top:6px">
   <input class="inp" id="apVName" placeholder="Name (e.g. Pastor Ade)" maxlength="40" style="flex:1;min-width:150px">
   <select class="inp" id="apVRole"></select><select class="inp" id="apVCam"></select>
  </div>
  <div class="line" style="gap:8px;margin-top:6px"><button class="btn sm primary" type="button" id="apVRec">Voice: record 30 s now</button><button class="btn sm" type="button" id="apVFile">Voice from a recording…</button><button class="btn sm" type="button" id="apVFace" title="Add the person now and teach their face (with its button in their row)">Add (face only)</button><input type="file" id="apVFileIn" accept="audio/*,video/*" hidden><span class="aptag" id="apVMsg"></span></div>
 </details>
 <div class="sub" style="margin-top:10px">How often Autopilot was right</div><div id="apScore" class="apscore"></div>
 <div class="line" style="justify-content:space-between;margin-top:10px"><span class="sub" style="margin:0">What it would have done</span><span><button class="btn sm" type="button" id="apSave">Save the list</button> <button class="btn sm" type="button" id="apClear">Clear</button></span></div>
 <div id="apLog" class="aplog"></div>
</div>`;
document.body.appendChild(dlg);
const st=document.createElement("style");st.textContent=`.apnow{display:flex;gap:12px;align-items:center;margin-top:10px;padding:10px 12px;border:1px solid var(--line-2);border-radius:9px;background:var(--panel-2)}
.apnow b{font-size:15px}.apnow .apbar{flex:1;height:6px;border-radius:3px;background:var(--line-2);overflow:hidden}.apnow .apbar i{display:block;height:100%;background:var(--gold)}
.apscore{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.apscore span{border:1px solid var(--line-2);border-radius:999px;padding:3px 10px;font-size:12.5px}
.aplog{display:flex;flex-direction:column;gap:4px;margin-top:6px;max-height:300px;overflow:auto}
.aprow{display:grid;grid-template-columns:52px 1fr auto;gap:8px;align-items:center;padding:6px 8px;border:1px solid var(--line-2);border-radius:8px;font-size:13px}
.aprow .apt{color:var(--muted);font-variant-numeric:tabular-nums}.aprow small{color:var(--muted);display:block}.aprow.right{border-color:#2fbf7166}.aprow.wrong{border-color:#ff5a4f66}.aprow.missed{opacity:.75;border-style:dashed}
.aprow .apb{display:flex;gap:4px}.aprow .apb button{padding:3px 8px}.aptag{font-size:12px;color:var(--muted)}
.apnm{margin-top:10px;border:1px solid var(--line-2);border-radius:9px;padding:8px 11px;display:flex;flex-direction:column;gap:4px}
.apvox{margin-top:10px;border:1px solid var(--line-2);border-radius:9px;padding:8px 11px}.apvox>summary{cursor:pointer;font-weight:600}
.apvlist{display:flex;flex-direction:column;gap:4px}.apface{grid-column:1/-1;display:flex;gap:6px;align-items:center;flex-wrap:wrap}.apface select{max-width:230px}.apvrow{display:grid;grid-template-columns:1fr auto auto auto;gap:8px;align-items:center;padding:5px 8px;border:1px solid var(--line-2);border-radius:8px;font-size:13px}
#apPill{position:fixed;left:86px;bottom:10px;z-index:40;border:1px solid var(--line-2);border-radius:8px;padding:4px 9px;font:600 11.5px Inter,system-ui;color:var(--muted);background:var(--panel,#151a22);box-shadow:0 2px 10px #0006;cursor:pointer;white-space:nowrap}#apPill b{color:var(--gold)}
#apAsk{position:fixed;left:86px;bottom:44px;z-index:41;display:flex;flex-direction:column;gap:6px;max-width:min(420px,calc(100vw - 100px))}#apAsk[hidden]{display:none}
.apq{display:flex;flex-direction:column;gap:6px;padding:9px 11px;border:1px solid color-mix(in srgb,var(--gold) 65%,var(--line-2));border-radius:10px;background:var(--panel,#151a22);box-shadow:0 4px 18px #0008;font:13px Inter,system-ui}.apq b{display:block;font-weight:600}.apq .apb{display:flex;gap:6px}`;
document.head.appendChild(st);
const pill=document.createElement("button");pill.type="button";pill.id="apPill";pill.title="Autopilot is watching (changes nothing). Click to see what it would do.";pill.hidden=true;pill.onclick=()=>open();
document.body.appendChild(pill);   // a small badge of its own at the bottom (the top bar is left alone: adding to it pushes its buttons into More)
const tm=t=>new Date(t).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});
function camOptions(sel,val){sel.innerHTML='<option value="">(no suggestion)</option>'+X.inputs().map((i,ix)=>`<option value="${i.id}">${ix+1} · ${String(i.name).replace(/[<&]/g,"")}</option>`).join("");sel.value=val&&X.inputs().some(i=>String(i.id)===String(val))?val:"";}
function score(){
  let r=0,w=0,m=0;const parts=[];
  for(const k of Object.keys(KINDS)){const s=STATS[k];if(!s)continue;r+=s.right;w+=s.wrong;m+=s.missed;const n=s.right+s.wrong+s.missed;if(n)parts.push(`<span>${KINDS[k]}: ${Math.round(100*s.right/n)}% <small class="aptag">(${s.right}/${n})</small></span>`);}
  const n=r+w+m,pct=n?Math.round(100*r/n):0;
  return {html:(n?`<span><b>All: ${pct}% right</b> <small class="aptag">${r} right · ${w} wrong · ${m} missed</small></span>`:`<span class="aptag">No results yet. Turn on Watch for a service.</span>`)+parts.join("")+(n>=40&&pct>=90?`<span style="border-color:#2fbf71;color:#7ef0ad">Ready for Ask mode</span>`:""),pct,n};
}
let uiT=0;
function ui(light){
  const s=H.state,j=H.last1||{};
  pill.hidden=!on();pill.innerHTML=`Autopilot${C.mode==="ask"?" (asks)":""} · <b>${NAME[s]}</b>`;
  if(!dlg.open)return;
  const rs=V.recState(),sp=SPK.cur&&SPK.cur!=="unknown"?V.list().find(v=>v.id===SPK.cur):null;
  if(rs){$("#apVMsg").textContent="Listening to the voice… "+Math.ceil(rs.left)+" s left ("+Math.round(rs.n/20)+" s of speech)";}
  const fp=faceOnProgram(),fpn=fp?(V.list().find(v=>v.id===fp)||{}).name:"";
  $("#apNow").innerHTML=on()?`<span>Hearing</span><b>${NAME[s]}${s==="talk"&&sp?": "+sp.name.replace(/[<&]/g,""):s==="talk"&&SPK.cur==="unknown"?": unknown voice":""}</b><span class="apbar"><i style="width:${Math.round(H.conf*100)}%"></i></span><span class="aptag">${Math.round(H.conf*100)}% sure · level ${Math.max(-90,Math.round(H.level))} dB${j.c?" · now: "+NAME[j.c]:""}${fpn?" · on program: "+String(fpn).replace(/[<&]/g,""):""}${C.camAuto&&Date.now()<camPause?" · camera switching paused (you cut)":""}</span>`:`<span class="aptag">Autopilot is off.</span>`;
  if(light&&Date.now()-uiT<900)return;uiT=Date.now();
  $("#apScore").innerHTML=score().html;
  const L=$("#apLog");
  L.innerHTML=LOG.length?"":`<div class="aptag">Nothing yet. With Watch on, each thing Autopilot would do shows here.</div>`;
  for(const l of LOG.slice(0,80)){const r=document.createElement("div");r.className="aprow "+(l.res||"");
    r.innerHTML=`<span class="apt">${tm(l.t)}</span><span><span class="apw"></span><small class="apy"></small></span><span class="apb"></span>`;
    r.querySelector(".apw").textContent=l.what;r.querySelector(".apy").textContent=l.why+(l.agreed?" · you did the same":"");
    const b=r.querySelector(".apb");
    if(!l.res){for(const [lab,res] of [["Right","right"],["Wrong","wrong"]]){const x=document.createElement("button");x.type="button";x.className="btn sm";x.textContent=lab;x.onclick=()=>grade(l,res);b.appendChild(x);}}
    else b.innerHTML=`<span class="aptag">${l.res==="right"?"✓ right":l.res==="wrong"?"✗ wrong":l.res==="done"?"✓ done":"missed"}</span>`;
    L.appendChild(r);}
}
function voxUi(){
  const L=$("#apVoxList"),vs=V.list();$("#apVoxN").textContent=vs.length?"("+vs.length+")":"(none yet)";L.innerHTML="";
  for(const v of vs){const r=document.createElement("div");r.className="apvrow";r.innerHTML=`<span><b></b> <span class="aptag"></span></span><select class="inp apvnm" title="The minister in the Now ministering list for this voice"></select><select class="inp apvcam"></select><button class="btn sm" type="button">Remove</button>`;
    const ns=r.querySelector(".apvnm"),ML=X.ministers?X.ministers():[],auto=ministerFor({...v,nm:""});ns.innerHTML=`<option value="">${auto?"Minister: "+auto.name.replace(/[<&]/g,"")+" (by name)":"(no minister in the list)"}</option>`+ML.map(m=>`<option value="${m.id}"></option>`).join("");
    ML.forEach((m,i)=>{ns.options[i+1].textContent="Minister: "+m.name;});ns.value=v.nm&&ML.some(m=>m.id===v.nm)?v.nm:"";ns.onchange=()=>V.setNm(v.id,ns.value);
    r.querySelector("b").textContent=v.name;r.querySelector(".aptag").textContent=ROLES[v.role]||"";const cs=r.querySelector(".apvcam");camOptions(cs,v.cam);cs.options[0].textContent="(no camera)";cs.onchange=()=>V.setCam(v.id,cs.value);
    const rm=r.querySelector("button");rm.textContent="Forget";rm.onclick=()=>{if(confirm("Forget "+v.name+" (voice and face)?")){V.remove(v.id);voxUi();}};
    r.querySelector(".aptag").textContent=(ROLES[v.role]||"")+" · voice "+(v.model?"✓":"—")+" · face "+(v.face?"✓":"—");
    // the face: from a camera (10 s) or photos
    const fr=document.createElement("div");fr.className="apface";fr.innerHTML=`<span class="aptag">Face:</span><select class="inp apfcam"></select><button class="btn sm" type="button" data-f="look">Look 10 s</button><button class="btn sm" type="button" data-f="photos">Photos…</button><input type="file" accept="image/*" multiple hidden><span class="aptag apfmsg"></span>`;
    const fcs=fr.querySelector(".apfcam");camOptions(fcs,v.cam);fcs.options[0].textContent="(pick the camera showing them)";
    const fmsg=fr.querySelector(".apfmsg"),fin=fr.querySelector("input");
    const keep=async fn=>{if(!FC){fmsg.textContent="The face tool isn't available.";return;}try{fmsg.textContent="Loading the face tool…";await FC.load();const pr=await fn();V.setFace(v.id,pr);fmsg.textContent="Learned the face of "+v.name+" ("+pr.n+" looks).";setTimeout(voxUi,1500);}catch(e){fmsg.textContent=e.message||"That didn't work.";}};
    fr.querySelector('[data-f="look"]').onclick=()=>{const inp=X.inputs().find(i=>String(i.id)===fcs.value);if(!inp||!inp.el||inp.el.tagName!=="VIDEO"){fmsg.textContent="Pick the camera that shows them (a live camera).";return;}
      keep(()=>FC.fromSource(inp.el,10,(n,left)=>{fmsg.textContent="Looking… "+Math.ceil(left)+" s left, "+n+" clear looks. Ask them to face the camera.";}));};
    fr.querySelector('[data-f="photos"]').onclick=()=>fin.click();fin.onchange=()=>{const fs=[...fin.files];fin.value="";if(fs.length)keep(()=>FC.fromPhotos(fs));};
    r.appendChild(fr);L.appendChild(r);}
  const rl=$("#apVRole");if(!rl.options.length)rl.innerHTML=Object.entries(ROLES).map(([k,n])=>`<option value="${k}">${n}</option>`).join("");
  camOptions($("#apVCam"),$("#apVCam").value);$("#apVCam").options[0].textContent="(camera for this person)";
}
function teachFrom(F){
  const name=$("#apVName").value.trim();
  try{const v=V.teach(name,$("#apVRole").value,$("#apVCam").value,F);$("#apVMsg").textContent="Learned the voice of "+v.name+" ("+Math.round(v.n/20)+" s of speech).";$("#apVName").value="";voxUi();}
  catch(e){$("#apVMsg").textContent=e.message;}
}
$("#apVFace").onclick=()=>{try{const v=V.addPerson($("#apVName").value,$("#apVRole").value,$("#apVCam").value);$("#apVMsg").textContent="Added "+v.name+": now teach the face with the buttons in their row.";$("#apVName").value="";voxUi();}catch(e){$("#apVMsg").textContent=e.message;}};
$("#apVRec").onclick=()=>{
  if(!$("#apVName").value.trim()){$("#apVMsg").textContent="Type the person's name first.";return;}
  if(!ensure()){$("#apVMsg").textContent="No sound yet: pick the microphone or mixer under Sound first.";return;}
  V.recStart(30);$("#apVMsg").textContent="Listening to the voice… ask them to talk normally for 30 seconds.";
  const t=setInterval(()=>{const r=V.recState();if(!r||r.left<=0){clearInterval(t);teachFrom(V.recTake());}},500);
};
$("#apVFile").onclick=()=>{if(!$("#apVName").value.trim()){$("#apVMsg").textContent="Type the person's name first.";return;}$("#apVFileIn").click();};
$("#apVFileIn").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;$("#apVMsg").textContent="Reading the recording…";
  try{const a=X.audio(),sr=a&&a.ctx?a.ctx.sampleRate:48000;teachFrom(await V.fileFeatures(f,sr));}catch(err){$("#apVMsg").textContent="That recording couldn't be read.";}};
$("#apNmReady").onchange=e=>{C.nmReady=e.target.checked;save();};
$("#apCamAuto").onchange=e=>{C.camAuto=e.target.checked;save();if(C.camAuto&&(!C.camSing||!C.camTalk))toast("Also pick a camera for singing and one for when someone speaks (top of this window).",5000);};
$("#apNmShow").onchange=e=>{C.nmShow=e.target.checked;if(C.nmShow&&!C.nmReady){C.nmReady=true;$("#apNmReady").checked=true;}save();};
function open(){$("#apCamAuto").checked=!!C.camAuto;$("#apNmReady").checked=!!C.nmReady;$("#apNmShow").checked=!!C.nmShow;voxUi();camOptions($("#apCamSing"),C.camSing);camOptions($("#apCamTalk"),C.camTalk);$("#apMode").value=C.mode;if(!dlg.open)dlg.showModal();ui();}
$("#apClose").onclick=()=>dlg.close();
$("#apMode").onchange=e=>{C.mode=["watch","ask"].includes(e.target.value)?e.target.value:"off";ASK.length=0;PEND=null;askUi();save();H.secs=[];H.state="quiet";H.since=performance.now()/1000;
  toast(C.mode==="watch"?"Autopilot is watching. It changes nothing; it writes down what it would do.":C.mode==="ask"?"Autopilot asks first: when it knows who is speaking it asks you; say yes and the next check asks to put them on program.":"Autopilot is off.",4500);ui();};
$("#apCamSing").onchange=e=>{C.camSing=e.target.value;save();};
$("#apCamTalk").onchange=e=>{C.camTalk=e.target.value;save();};
$("#apClear").onclick=()=>{if(!confirm("Clear the list and the score?"))return;LOG.length=0;for(const k of Object.keys(STATS))delete STATS[k];saveStats();ui();};
$("#apSave").onclick=()=>{
  const sc=score(),lines=["Revival Studio Autopilot (Watch mode) — "+new Date().toLocaleString(),"Score: "+sc.pct+"% right of "+sc.n,""].concat(LOG.slice().reverse().map(l=>`${tm(l.t)}  ${l.what}  — ${l.why}${l.agreed?" (you did the same)":""}  [${l.res||"not marked"}]`));
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([lines.join("\n")],{type:"text/plain"}));a.download="autopilot-"+new Date().toISOString().slice(0,10)+".txt";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
};
ui();
return {open,voices:V,state:()=>({mode:C.mode,camPaused:Math.max(0,camPause-Date.now()),hearing:H.state,conf:H.conf,last:H.last1||null,speaker:SPK.cur&&SPK.cur!=="unknown"?(V.list().find(v=>v.id===SPK.cur)||{}).name:SPK.cur,margin:SPK.w&&SPK.w.margin}),log:()=>LOG.map(l=>({kind:l.kind,what:l.what,res:l.res,agreed:!!l.agreed})),stats:()=>JSON.parse(JSON.stringify(STATS)),
  setCamAuto:on=>{C.camAuto=!!on;save();},_seeFace:(cid,pid,size)=>{noScan=true;SEENF[String(cid)]={at:Date.now(),list:pid?[{pid,size:size||.05,dist:.3}]:[]};},faces:FC,seenFaces:()=>JSON.parse(JSON.stringify(SEENF)),
  setNm:(ready,show)=>{C.nmReady=!!ready;C.nmShow=!!show;save();},
  asks:()=>ASK.map(a=>({id:a.id,kind:a.kind,text:a.text,why:a.why})),answer,confirmed:()=>Object.keys(CONF),setMode:m=>{$("#apMode").value=m;$("#apMode").dispatchEvent(new Event("change"));},setCams:(s,t)=>{C.camSing=s;C.camTalk=t;save();},_judge:judge};
};
