/* TRMWO Service App: sound overlays
 * Loaded before the app (see index.html). The app calls TRMWO_sounds() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_sounds=function(X){
const store=X.store,idb=X.idb,audio=X.audio,strips=X.strips;
const ensureAudio=(...a)=>X.ensureAudio(...a),mkStrip=(...a)=>X.mkStrip(...a),openDrawer=(...a)=>X.openDrawer(...a),toast=(...a)=>X.toast(...a),$=X.$,renderMixerSoon=(...a)=>X.renderMixerSoon(...a),setTxt=(...a)=>X.setTxt(...a);
/* ---------- sound overlays: up to 4 sounds played into the program ---------- */
const SND_N=4;
const sndDefault=()=>({name:"",has:false,file:"",loop:true,link:-1,fade:1.5});

if(!Array.isArray(X.snd()))X.set_snd([]);
if(X.snd().length<SND_N)X.set_snd([...X.snd(),...Array.from({length:SND_N-X.snd().length},sndDefault)]);   // keeps the sounds already set up, adds the new slot
if(X.snd().length>SND_N)X.set_snd(X.snd().slice(0,SND_N));
X.set_snd(X.snd().map(g=>({...sndDefault(),...g})));
const sndRt=Array.from({length:SND_N},()=>({el:null,url:"",strip:null,src:null,on:false,stopT:0}));
const sndSave=()=>store.set("snd",X.snd());
const sndName=i=>X.snd()[i].name||"Sound "+(i+1);
const mmss=t=>{t=Math.max(0,Math.floor(t||0));return Math.floor(t/60)+":"+String(t%60).padStart(2,"0");};
function sndLoad(i){
  const g=X.snd()[i],rt=sndRt[i];
  if(!g.has){renderSnd();return;}
  idb.get("snd:"+i).then(b=>{
    if(!(b instanceof Blob)){g.has=false;sndSave();renderSnd();return;}
    if(rt.url)URL.revokeObjectURL(rt.url);rt.url=URL.createObjectURL(b);
    if(!rt.el){rt.el=new Audio();rt.el.preload="auto";
      rt.el.addEventListener("ended",()=>{rt.on=false;renderSnd();});
      rt.el.addEventListener("loadedmetadata",renderSnd);}
    rt.el.loop=g.loop;rt.el.src=rt.url;
    if(ensureAudio()&&!rt.src){rt.strip=mkStrip("snd:"+i,sndName(i),{kind:"snd"});rt.src=audio.ctx.createMediaElementSource(rt.el);rt.src.connect(rt.strip.in);rt.strip.in.gain.value=0;}
    renderSnd();
  }).catch(()=>{g.has=false;renderSnd();});
}
function sndPlay(i,on){
  const g=X.snd()[i],rt=sndRt[i];
  if(!g.has||!rt.el||!rt.strip){if(on){openDrawer("audio");sndFocus(i);}return;}
  const ctx=audio.ctx;if(ctx.state==="suspended")ctx.resume();
  const gi=rt.strip.in.gain,t=ctx.currentTime,f=Math.max(.05,+g.fade||0);
  clearTimeout(rt.stopT);const cur=gi.value;gi.cancelScheduledValues(t);gi.setValueAtTime(cur,t);
  if(on){
    if(rt.el.paused){rt.el.currentTime=0;gi.setValueAtTime(0,t);}
    gi.linearRampToValueAtTime(1,t+f);rt.el.loop=g.loop;
    rt.el.play().catch(()=>toast("This sound file can't be played. Try an MP3 or WAV file.",4000));rt.on=true;
  }else{
    gi.linearRampToValueAtTime(0,t+f);rt.on=false;rt.stopT=setTimeout(()=>{if(!rt.on)rt.el.pause();},f*1000+80);
  }
  renderSnd();
}
const sndToggle=i=>sndPlay(i,!sndRt[i].on);
function sndStopAll(){let any=false;sndRt.forEach((r,i)=>{if(r.on){sndPlay(i,false);any=true;}});return any;}
function sndFocus(i){setTimeout(()=>{const el=$(`.sslot[data-i="${i}"]`);if(el){el.scrollIntoView({block:"center"});el.classList.remove("flash");void el.offsetWidth;el.classList.add("flash");}},80);}
function renderSnd(){
  const box=$("#sndChips");box.innerHTML="";
  X.snd().forEach((g,i)=>{
    const rt=sndRt[i],ready=g.has&&rt.el,b=document.createElement("button");b.type="button";
    b.className="schip"+(ready?"":" empty")+(rt.on?" onair":"");b.dataset.i=i;b.setAttribute("aria-pressed",String(rt.on));
    if(ready){b.innerHTML='<span class="si"></span><span class="sn"></span><span class="st"></span><span class="sp"></span>';
      b.querySelector(".si").textContent=rt.on?"■":"▶";b.querySelector(".sn").textContent=sndName(i);
      b.title=`${sndName(i)}: ${rt.on?"playing, click to fade out":"click to play"}${g.link>=0?` (plays with graphic ${g.link+1})`:""}`;}
    else{b.textContent="+ 🎵";b.title=`Sound ${i+1} is empty: click to add a sound file`;}
    b.onclick=()=>ready?sndToggle(i):(openDrawer("audio"),sndFocus(i));box.appendChild(b);
  });
  sndProgress();
  if(!$("#drawer").hidden&&X.drawerKey()==="audio"){renderSndDrawer();renderMixerSoon();}
}
function sndProgress(){
  X.snd().forEach((g,i)=>{const rt=sndRt[i];if(!rt.el)return;const b=$(`.schip[data-i="${i}"]`);if(!b)return;
    const d=rt.el.duration,c=rt.el.currentTime;const st=b.querySelector(".st"),sp=b.querySelector(".sp");if(!st)return;
    setTxt(st,isFinite(d)?(rt.on||c>0&&!rt.el.paused?"-"+mmss(d-c):mmss(d)):"");
    if(sp)sp.style.width=(isFinite(d)&&d>0&&!rt.el.paused?c/d*100:0)+"%";});
}
setInterval(()=>{if(sndRt.some(r=>r.on||(r.el&&!r.el.paused)))sndProgress();},500);
let sndPick=-1;
function renderSndDrawer(){
  const box=$("#sndSlots");if(!box)return;const fid=document.activeElement?.id;box.innerHTML="";
  X.snd().forEach((g,i)=>{
    const rt=sndRt[i],ready=g.has&&rt.el;
    const el=document.createElement("div");el.className="sslot"+(rt.on?" onair":"");el.dataset.i=i;
    el.innerHTML=`<div class="line"><input class="inp" id="s${i}name" style="flex:1;min-width:120px" placeholder="Sound ${i+1} name, e.g. Offering music" aria-label="Sound ${i+1} name">
        <button class="btn sm" data-a="pick">${ready?"Change file":"Choose sound file"}</button>${ready?'<button class="btn sm" data-a="rm">Remove</button>':""}</div>
      ${ready?`<div class="line"><span class="sfn"></span><button class="btn sm ${rt.on?"red":"primary"}" data-a="play">${rt.on?"■ Stop":"▶ Play"}</button></div>`:""}
      <div class="line">
        <label class="check"><input type="checkbox" id="s${i}loop"> Repeat</label>
        <label class="field"><span>Fade in / out</span><select class="inp" id="s${i}fade"><option value="0">None</option><option value="0.5">0.5 s</option><option value="1.5">1.5 s</option><option value="3">3 s</option><option value="5">5 s</option></select></label>
        <label class="field"><span>Play with graphic</span><select class="inp" id="s${i}link"><option value="-1">No, on its own</option>${X.gfx().map((x,k)=>`<option value="${k}">${k+1}. ${(x.name||(x.has?"Graphic "+(k+1):"(empty)")).replace(/[<&]/g,"")}</option>`).join("")}</select></label>
      </div>`;
    const nm=el.querySelector(`#s${i}name`);nm.value=g.name;nm.oninput=()=>{g.name=nm.value;sndSave();const st=strips.get("snd:"+i);if(st){st.name=sndName(i);}};nm.onchange=()=>{renderSnd();};
    if(ready){const f=el.querySelector(".sfn");f.textContent=(g.file||"")+(isFinite(rt.el.duration)?" · "+mmss(rt.el.duration):"");el.querySelector('[data-a="play"]').onclick=()=>sndToggle(i);
      el.querySelector('[data-a="rm"]').onclick=()=>{sndPlay(i,false);if(rt.el){rt.el.pause();rt.el.removeAttribute("src");rt.el.load();}if(rt.url)URL.revokeObjectURL(rt.url);rt.url="";
        X.snd()[i]={...sndDefault()};sndSave();idb.put("snd:"+i,"").catch(()=>{});renderSnd();renderSndDrawer();};}
    const lp=el.querySelector(`#s${i}loop`);lp.checked=g.loop;lp.onchange=()=>{g.loop=lp.checked;if(rt.el)rt.el.loop=g.loop;sndSave();};
    const fd=el.querySelector(`#s${i}fade`);fd.value=String(g.fade);if(fd.value!==String(g.fade))fd.value="1.5";fd.onchange=()=>{g.fade=+fd.value;sndSave();};
    const lk=el.querySelector(`#s${i}link`);lk.value=String(g.link);lk.onchange=()=>{g.link=+lk.value;sndSave();renderSnd();};
    el.querySelector('[data-a="pick"]').onclick=()=>{sndPick=i;$("#sndFile").click();};
    box.appendChild(el);
  });
  if(fid){const f=document.getElementById(fid);f&&f.focus();}
}
$("#sndFile").onchange=async e=>{
  const f=e.target.files[0];e.target.value="";if(!f||sndPick<0)return;const i=sndPick;
  if(f.size>80e6){toast("That file is over 80 MB. Use a shorter or compressed (MP3) version.",5000);return;}
  try{sndPlay(i,false);await idb.put("snd:"+i,f);const g=X.snd()[i];g.has=true;g.file=f.name;if(!g.name)g.name=f.name.replace(/\.[^.]+$/,"").slice(0,30);
    sndSave();sndLoad(i);toast(`Sound ${i+1} is ready. Click it in the Sounds row on the On air card to play it.`,3200);}
  catch(err){toast("Couldn't keep that sound file: "+err.message,5000);}
};
$("#sndSetupBtn").onclick=()=>{openDrawer("audio");setTimeout(()=>$("#sndSetup").scrollIntoView({block:"start"}),60);};
X.snd().forEach((_,i)=>sndLoad(i));renderSnd();
return {sndRt,mmss,sndPlay,sndToggle,sndStopAll,renderSndDrawer};
};
