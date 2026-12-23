/* Revival Studio: audio meters
 * Loaded before the app (see index.html). The app calls TRMWO_meters() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_meters=function(X){
const audio=X.audio,strips=X.strips;
const $=X.$,now=(...a)=>X.now(...a),render=(...a)=>X.render(...a),fmtTime=(...a)=>X.fmtTime(...a);
/* ---------- audio meters ---------- */
const VU={L:{lvl:-90,peak:-90,pt:0},R:{lvl:-90,peak:-90,pt:0},clip:0};
const vuBig=$("#vuBig");
const fbuf=new Float32Array(1024);
function readDb(an){an.getFloatTimeDomainData(fbuf);let pk=0,s=0;for(let i=0;i<fbuf.length;i++){const v=Math.abs(fbuf[i]);if(v>pk)pk=v;s+=v*v;}return {pk:pk>0?20*Math.log10(pk):-90,rms:s>0?20*Math.log10(Math.sqrt(s/fbuf.length)):-90};}
// "Sound" / "No sound" / "Too loud" beside every mixer strip, so it is obvious whether sound is coming in
function sigSet(o,lvl){if(!o||!o.sig||!o.sig.isConnected)return;const t=now();if(lvl>-55)o.sigT=t;
  const k=lvl>-1.5?"hot":(o.sigT&&t-o.sigT<1500)?"on":"off";
  if(o.sig._k!==k){o.sig._k=k;o.sig.className="mxsig "+k;o.sig.textContent=k==="hot"?"Too loud":k==="on"?"Sound":"No sound";}}
/* Sound check: listens to every input and the master for about 20 seconds and reports what it found:
   dropouts (short stretches of digital silence in the middle of sound), clipping, how late the screen was drawn (which starves the sound), and the audio clock. */
const SC={run:false};
function soundCheck(done){
  if(SC.run)return;const ctx=audio.ctx;if(!ctx){done&&done({err:"Sound is not started yet. Click anywhere in the app, switch a microphone on, then try again."});return;}
  SC.run=true;const dur=20000,t0=performance.now(),c0=ctx.currentTime,rows=new Map();let stalls=0,worst=0,last=t0,id=0;
  const watch=(key,name,an)=>{if(an&&!rows.has(key))rows.set(key,{name,an,pk:-90,gaps:0,clip:0,live:0,buf:new Float32Array(an.fftSize||2048)});};
  strips.forEach(st=>watch(st.key,st.name||st.key,st.an));
  if(audio.anL)watch("master","Master (what the stream gets)",audio.anL);
  const step=()=>{
    const t=performance.now(),dt=t-last;last=t;if(dt>90){stalls++;worst=Math.max(worst,dt);}
    for(const r of rows.values()){const b=r.buf;if(b.length!==(r.an.fftSize||2048))r.buf=new Float32Array(r.an.fftSize||2048);r.an.getFloatTimeDomainData(r.buf);
      let pk=0,zr=0,n=r.buf.length,seen=false,hole=false;
      for(let i=0;i<n;i++){const v=Math.abs(r.buf[i]);if(v>pk)pk=v;
        if(v===0){zr++;}else{if(v>.02){if(seen&&zr>=48)hole=true;seen=true;}zr=0;}}
      // a hole = exact digital silence with sound on both sides of it (sound, nothing, sound again)
      const db=pk>0?20*Math.log10(pk):-90;if(db>r.pk)r.pk=db;if(db>-50)r.live++;if(pk>=.99)r.clip++;
      if(hole)r.gaps++;}
    if(t-t0<dur){id=requestAnimationFrame(step);return;}
    SC.run=false;const secs=(performance.now()-t0)/1000,drift=((ctx.currentTime-c0)-secs)/secs*1e6;
    const out={secs,stalls,worst,drift,rate:ctx.sampleRate,latency:ctx.baseLatency||0,outLatency:ctx.outputLatency||0,state:ctx.state,rows:[...rows.values()].map(r=>({name:r.name,pk:r.pk,gaps:r.gaps,clip:r.clip,live:r.live}))};
    done&&done(out);};
  id=requestAnimationFrame(step);
}
function soundCheckText(o){
  if(o.err)return o.err;const L=[];
  L.push(`Checked for ${o.secs.toFixed(0)} seconds at ${o.rate} Hz.`);
  L.push(o.stalls?`The screen froze ${o.stalls} time${o.stalls>1?"s":""} (longest ${Math.round(o.worst)} ms). Freezes like this starve the sound and cause crackle: close other programs, lower the stream size, or use "Browser encodes, helper passes it on".`:"The app never froze: good.");
  L.push(Math.abs(o.drift)>200?`The audio clock runs ${Math.round(o.drift)} ppm away from the computer clock. In Windows Sound settings set every input to the same format (48000 Hz) and switch off Audio enhancements.`:"The audio clock is steady: good.");
  o.rows.forEach(r=>{const bits=[];
    if(r.live<3)bits.push("no sound heard");else{bits.push("loudest "+Math.round(r.pk)+" dB");if(r.gaps)bits.push(r.gaps+" hole"+(r.gaps>1?"s":"")+" in the sound (that input is dropping out)");if(r.clip)bits.push("too loud "+r.clip+" time"+(r.clip>1?"s":""));if(!r.gaps&&!r.clip)bits.push("clean");}
    L.push("• "+r.name+": "+bits.join(", "));});
  return L.join("\n");
}
function updateMeters(){
  const t=now();
  if(audio.anL){
    for(const [k,an] of [["L",audio.anL],["R",audio.anR]]){
      const r=readDb(an),ch=VU[k];
      ch.lvl=r.pk>ch.lvl?r.pk:Math.max(r.pk,ch.lvl-1.6);           // fast attack, smooth fall
      if(r.pk>=ch.peak||t-ch.pt>1500){ch.peak=r.pk;ch.pt=t;}
      if(r.pk>-0.5)VU.clip=t;
    }
  }
  drawTVu();
  if(!$("#drawer").hidden&&!$('[data-drawer="audio"]').hidden){
    drawVU(vuBig,true);
    const sc=db=>Math.max(0,Math.min(1,(db+60)/60)).toFixed(3);
    for(const st of strips.values()){if(!st.bar||!st.bar.isConnected)continue;const r=readDb(st.an);st.lvl=r.pk>st.lvl?r.pk:Math.max(r.pk,st.lvl-1.6);const v=sc(st.lvl);if(st.bar._v!==v){st.bar._v=v;st.bar.style.transform=`scaleX(${v})`;}sigSet(st,st.lvl);}
    if(audio.hpAn){const hb=$("#hpMeter i");if(hb){const r=readDb(audio.hpAn);X.HP().lvl=r.pk>X.HP().lvl?r.pk:Math.max(r.pk,X.HP().lvl-1.6);hb.style.transform=`scaleX(${sc(X.HP().lvl)})`;}}
    const mb=X.MIXBAR().master;if(mb&&mb.isConnected){const v=sc(Math.max(VU.L.lvl,VU.R.lvl));if(mb._v!==v){mb._v=v;mb.style.transform=`scaleX(${v})`;}sigSet(X.MIXBAR(),Math.max(VU.L.lvl,VU.R.lvl));}
  }
}
const dbx=(db,w0,w)=>w0+Math.max(0,Math.min(1,(db+60)/60))*w;
// the tall master meter beside the T-bar: left and right, green → amber → red, with a peak line,
// a dB scale down the side and the loudest level as a number at the top
const TVU_MARKS=[0,-6,-12,-18,-24,-36,-48];
function drawTVu(){
  const cv=$("#tVu");if(!cv||!cv.offsetParent)return;const dpr=devicePixelRatio||1,r=cv.getBoundingClientRect(),H=Math.max(80,Math.round(r.height*dpr)),W=Math.round(r.width*dpr)||44;
  if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
  const c=cv.getContext("2d");c.clearRect(0,0,W,H);
  const pad=2*dpr,top=15*dpr,bot=H-pad,mh=bot-top,labW=17*dpr,bw=(W-labW-pad*3)/2;
  const lv=db=>Math.max(0,Math.min(1,(db+60)/60)),yOf=db=>bot-lv(db)*mh;
  // number at the top: the louder side, held for a moment so it can be read
  const t=now(),pk=Math.max(VU.L.peak,VU.R.peak);
  if(!drawTVu.h||pk>=drawTVu.v||t-drawTVu.h>700){drawTVu.v=pk;drawTVu.h=t;}
  const v=drawTVu.v,clip=t-VU.clip<1200;
  c.fillStyle=clip?"#e5484d":"#0b0f14";c.fillRect(0,0,W,top-2*dpr);
  c.font=`700 ${10.5*dpr}px "JetBrains Mono", monospace`;c.textAlign="center";c.textBaseline="middle";
  c.fillStyle=clip?"#fff":v>-3?"#e5484d":v>-12?"#f2b134":v>-59?"#2fbf71":"#5d6878";
  c.fillText(!audio.anL?"OFF":clip?"CLIP":v>-59?(v>-0.5?"0":Math.round(v)+""):"-∞",W/2,(top-2*dpr)/2+dpr);
  const g=c.createLinearGradient(0,bot,0,top);g.addColorStop(0,"#2fbf71");g.addColorStop(lv(-18),"#2fbf71");g.addColorStop(lv(-12),"#c9c437");g.addColorStop(lv(-6),"#f2b134");g.addColorStop(lv(-3),"#f07b32");g.addColorStop(1,"#e5484d");
  [["L",0],["R",1]].forEach(([k,i])=>{const ch=VU[k],x=pad+i*(bw+pad),y=yOf(ch.lvl);
    c.fillStyle="#141a22";c.fillRect(x,top,bw,mh);c.fillStyle=g;c.fillRect(x,y,bw,bot-y);
    if(ch.peak>-59){c.fillStyle=ch.peak>-3?"#e5484d":"#fff";c.fillRect(x,yOf(ch.peak),bw,Math.max(1,dpr));}});
  // scale: tick lines across the bars and the dB numbers on the right
  const lx=pad*2+bw*2+pad;c.font=`600 ${8.5*dpr}px "JetBrains Mono", monospace`;c.textAlign="right";
  for(const d of TVU_MARKS){const y=Math.round(yOf(d));c.fillStyle="#06080b";c.fillRect(pad,y,bw*2+pad,Math.max(1,dpr*.8));
    c.fillStyle=d>=-6?"#c9a24a":"#7d8898";c.fillText(String(d),W-dpr,Math.min(bot-4*dpr,Math.max(top+4*dpr,y)));}
}
function drawVU(cv,big){
  const c=cv.getContext("2d"),W=cv.width,H=cv.height;c.clearRect(0,0,W,H);
  const lab=big?44:22,clipW=big?64:40,x0=lab,w=W-lab-clipW-(big?12:6);
  const rows=big?[[6,26],[38,26]]:[[4,17],[27,17]];
  c.font=`600 ${big?20:14}px "JetBrains Mono", monospace`;c.textBaseline="middle";
  const g=c.createLinearGradient(x0,0,x0+w,0);
  g.addColorStop(0,"#1f9d5c");g.addColorStop(dbx(-18,0,1),"#2fbf71");g.addColorStop(dbx(-12,0,1),"#c9c437");g.addColorStop(dbx(-6,0,1),"#f2b134");g.addColorStop(dbx(-3,0,1),"#f07b32");g.addColorStop(1,"#e5484d");
  [["L",rows[0]],["R",rows[1]]].forEach(([k,[y,h]])=>{
    const ch=VU[k];
    c.fillStyle="#8c96a6";c.textAlign="left";c.fillText(k,big?12:5,y+h/2+1);
    c.fillStyle="#151b23";c.fillRect(x0,y,w,h);
    const lx=dbx(ch.lvl,x0,w);c.fillStyle=g;c.fillRect(x0,y,lx-x0,h);
    // segment gaps for a classic meter look
    c.fillStyle="#06080b";for(let s=x0;s<x0+w;s+=big?8:6)c.fillRect(s,y,1,h);
    if(ch.peak>-59){const px=dbx(ch.peak,x0,w);c.fillStyle=ch.peak>-3?"#e5484d":"#e7ebf1";c.fillRect(px-1.5,y,3,h);}
  });
  if(big){c.fillStyle="#5d6878";c.font='500 15px "JetBrains Mono", monospace';c.textAlign="center";
    for(const d of [-48,-36,-24,-18,-12,-6,-3,0]){const x=dbx(d,x0,w);c.fillRect(x,67,1,6);c.fillText(String(d),x,84);}}
  const clipping=now()-VU.clip<1200;
  c.fillStyle=clipping?"#e5484d":"#1a212b";c.fillRect(W-clipW,rows[0][0],clipW-(big?6:2),rows[1][0]+rows[1][1]-rows[0][0]);
  c.fillStyle=clipping?"#fff":"#5d6878";c.textAlign="center";c.font=`700 ${big?18:12}px "Barlow Condensed", sans-serif`;
  c.fillText(audio.anL?"CLIP":"OFF",W-clipW/2-(big?3:1),(rows[0][0]+rows[1][0]+rows[1][1])/2+1);
}

/* Who draws the picture? While the screen refresh comes regularly, the drawing goes in step with it (smoothest, least work). When the refresh stops
   or slows down, a timer in the background draws instead, so the stream, the recording and the output windows keep their full rate.
   The refresh itself is watched, not only document.hidden: the installed app is told never to slow down, so its window calls itself visible even
   when it is minimised, and Windows then gives it about one refresh a second.
   A busy computer with the window in front also gets its refreshes late, and must not be given more to draw then. So the timer waits until a refresh has
   stayed away for longer than that (0.8 s; a window out of sight gets one a second). The desktop program says when its window is minimised or hidden
   (electron/main.js calls TRMWO_unseen): then there is nothing to wait for. */
let rfLate=800;                             // ms without a refresh before the timer steps in
window.TRMWO_unseen=on=>{rfLate=on?120:800;};
const RF={id:0,ts:0,at:performance.now(),ok:true};   // the refresh: its booking, its last time stamp, when it came, and whether it comes regularly
const drawDue=t=>t-X.lastFrameAt()>=1000/X.targetFps()-4;
function drawNow(t){X.set_lastFrameAt(t);try{render();}catch(e){try{console.error("render",e);}catch{}}}
function bookRefresh(){cancelAnimationFrame(RF.id);RF.id=requestAnimationFrame(rafTick);}   // only ever one booking, however often the window is hidden and shown
function rafTick(ts){
  if(document.hidden)return;
  bookRefresh();   // booked first: whatever happens while drawing, the next frame still comes
  if(ts!==RF.ts){const n=performance.now();RF.ok=n-RF.at<rfLate;RF.at=n;RF.ts=ts;}   // two close together before the timer hands back
  if(drawDue(ts))drawNow(ts);
}
window.TRMWO_refreshGone=()=>document.hidden||!RF.ok||performance.now()-RF.at>=rfLate;   // for other moving parts of the program (js/beat.js)
function standIn(sent){   // the timer calls this at the chosen pictures a second
  const n=performance.now();
  if(!window.TRMWO_refreshGone())return;               // the screen refresh is doing it
  if(sent&&Date.now()-sent>1000/X.targetFps())return;   // this call waited behind a busy moment, and a newer one is already waiting behind it
  if(n-X.lastFrameAt()>=600/X.targetFps())drawNow(n);   // the calls already come at the right pace: only a burst after a busy moment is thinned out
}
try{X.set_ticker(new Worker(URL.createObjectURL(new Blob(["let id=setInterval(()=>postMessage(Date.now()),1000/30),pid=0;onmessage=e=>{if(e.data&&e.data.ping){clearInterval(pid);const u=e.data.ping;const f=()=>fetch(u,{cache:'no-store'}).catch(()=>{});f();pid=setInterval(f,5000);return;}clearInterval(id);id=setInterval(()=>postMessage(Date.now()),1000/e.data);};"],{type:"text/javascript"}))));
  X.ticker().onmessage=e=>standIn(e.data);}
catch{X.set_fallbackTick(setInterval(()=>standIn(),1000/30));}
document.addEventListener("visibilitychange",()=>{if(!document.hidden)bookRefresh();});
bookRefresh();
function setFrameRate(fps){X.set_targetFps(fps);if(X.ticker())X.ticker().postMessage(fps);else{clearInterval(X.fallbackTick());X.set_fallbackTick(setInterval(()=>standIn(),1000/fps));}}
setInterval(()=>{{const on=!!X.rec().mr,bd=document.body;if(bd.classList.contains("is-rec")!==on){bd.classList.toggle("is-rec",on);$("#btnRec").classList.toggle("recing",on);}}{const ck=$("#clock"),tx=new Date().toLocaleTimeString([], {hour12:false});if(ck.textContent!==tx)ck.textContent=tx;}if(X.rec().mr)$("#recPill").textContent="REC "+fmtTime((now()-X.rec().start)/1000)+(X.rec().bytes>1e6?" · "+(X.rec().bytes>1e9?(X.rec().bytes/1e9).toFixed(2)+" GB":Math.round(X.rec().bytes/1e6)+" MB"):"");},250);
return {VU,readDb,updateMeters,setFrameRate,soundCheck,soundCheckText};
};
