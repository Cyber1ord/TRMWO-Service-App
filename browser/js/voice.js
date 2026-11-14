/* TRMWO Service App: voice commands.
 * Say "Control, ..." (or "Command, ...") at the start of a sentence and the app acts: switch to camera 2, now ministering, topic, ticker,
 * show the offering frame, mute, go live ... Risky ones (go live, stop the stream, stop recording) ask first: say "yes" or press Yes.
 * It only reacts when the command word is the FIRST word of what was heard, and only to commands it knows, so ordinary speaking is left alone.
 * Loaded before the app. The app calls TRMWO_voice() once and hands over what it borrows (X). */
window.TRMWO_voice=function(X){
const $=X.$,toast=(...a)=>X.toast(...a);
const NUM={one:1,won:1,two:2,to:2,too:2,three:3,tree:3,four:4,for:4,fore:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
const num=w=>/^\d+$/.test(w)?+w:NUM[w]||0;
const clean=t=>String(t||"").toLowerCase().replace(/[.,!?;:"“”()]/g," ").replace(/\s+/g," ").trim();
const WORD="(?:control|controller|command|commands|comand)";
let pend=null,lastKey="",lastAt=0,bar=null;
const on=()=>{const c=$("#vcOn");return !c||c.checked;};
function cams(){return X.inputs().filter(i=>i.type==="camera"||i.type==="video"&&/camera/i.test(i.name||""));}
function camN(n){
  const all=X.inputs(),pick=re=>all.find(i=>re.test((i.name||"").trim()));
  return pick(new RegExp("^camera\\s*0*"+n+"$","i"))||pick(new RegExp("^camera\\s*0*"+n+"\\b","i"))||cams()[n-1]||pick(new RegExp("\\bcamera\\s*0*"+n+"\\b","i"))||null;
}
function frameBy(re){const f=X.inputs().filter(i=>i.type==="frame");return (re&&f.find(i=>re.test(i.name||"")))||f[0]||null;}
function click(sel){const b=$(sel);if(b&&!b.disabled)b.click();return !!b;}
function say(msg){toast("🎙 "+msg,2600);}
function ask(label,fn){
  pend={label,fn,t:Date.now()};
  if(!bar){bar=document.createElement("div");bar.id="vcBar";bar.style.cssText="position:fixed;left:50%;bottom:70px;transform:translateX(-50%);z-index:9999;background:#1a2230;border:2px solid #f2b134;border-radius:10px;padding:10px 14px;display:flex;gap:10px;align-items:center;color:#fff;font:600 14px system-ui;box-shadow:0 6px 30px #000a";
    bar.innerHTML='<span id="vcQ"></span><button class="btn primary sm" id="vcYes" type="button">Yes</button><button class="btn sm" id="vcNo" type="button">No</button>';document.body.appendChild(bar);
    bar.querySelector("#vcYes").onclick=()=>confirm(true);bar.querySelector("#vcNo").onclick=()=>confirm(false);}
  bar.querySelector("#vcQ").textContent="🎙 "+label+"? Say “yes” or “no”.";bar.hidden=false;clearTimeout(ask.t);ask.t=setTimeout(()=>confirm(false,true),10000);
}
function confirm(yes,quiet){
  const p=pend;pend=null;clearTimeout(ask.t);if(bar)bar.hidden=true;if(!p)return;
  if(yes){try{p.fn();}catch{}}else if(!quiet)say("Cancelled.");
}
/* what each phrase does; first match wins */
function run(t){
  let m;
  if((m=t.match(/\b(?:switch|cut|go|take|change|show|put)(?: over)?(?: up)?(?: to)?(?: the)? camera (\w+)/))||(m=t.match(/^camera (\w+)(?: please)?$/))){
    const n=num(m[1]),c=n&&camN(n);if(!c){say(n?"I can't find camera "+n+".":"Which camera?");return true;}X.cutTo(c.id);say("Switched to "+c.name+".");return true;}
  if((m=t.match(/\bpreview (?:of )?camera (\w+)/))){const n=num(m[1]),c=n&&camN(n);if(!c){say("I can't find that camera.");return true;}X.setPreview(c.id);say(c.name+" in preview.");return true;}
  if(/\b(back to (?:the )?(?:camera|program|main|normal)|remove (?:the )?(?:camera )?frame|frame off|hide (?:the )?(?:offering|frame|announcements?))\b/.test(t)){const id=X.lastLive();if(id!=null){X.cutTo(id);say("Back to the camera.");}else say("Nothing to go back to.");return true;}
  if(/\bannounce?ments?\b|\bnotices?\b/.test(t)&&!/\bticker\b/.test(t)){const f=frameBy(/announ|notice/i);if(!f){say("No announcement frame yet. Add one from Add input.");return true;}X.cutTo(f.id);say("Announcements on screen.");return true;}
  if(/\boffering\b|\boffertory\b|\btithes?\b|\bgiving\b|\bcamera frame\b/.test(t)){const f=frameBy(/offer|giv|tithe/i);if(!f){say("No camera frame yet. Add one from Add input.");return true;}X.cutTo(f.id);say("Showing "+f.name+".");return true;}
  if(/\bnow ministering\b|\bministering\b|\bminister\b|\bspeaker name\b/.test(t)){click("#btnLT");say("Now ministering.");return true;}
  if(/\btopic\b/.test(t)){click("#btnTP");say("Topic.");return true;}
  if(/\bticker\b/.test(t)){click("#btnTK");say("Ticker.");return true;}
  if(/\blyrics?\b/.test(t)){click("#btnLY");say("Lyrics.");return true;}
  if(/\bclock\b/.test(t)){click("#btnClk");say("Clock.");return true;}
  if(/\bpoints?\b/.test(t)){click("#btnPT");say("Points.");return true;}
  if(/\b(clear|hide) (?:everything|all|the screen)\b|\bclear screen\b/.test(t)){click("#btnClear");say("Cleared.");return true;}
  if(/\bunmute\b/.test(t)){const b=$(".muteall");if(b&&b.getAttribute("aria-pressed")==="true"){b.click();say("Sound on.");}else say("Sound is already on.");return true;}
  if(/\bmute\b/.test(t)){const b=$(".muteall");if(b&&b.getAttribute("aria-pressed")!=="true"){b.click();say("Muted.");}else say("Already muted.");return true;}
  if(/\b(go live|start (?:the )?stream(?:ing)?|begin (?:the )?stream(?:ing)?)\b/.test(t)){{const b=$("#btnLive");if(b&&/end all/i.test(b.textContent)){say("Already live.");return true;}ask("Go live",()=>{click("#btnLive");say("Going live.");});}return true;}
  if(/\b(stop|end) (?:the )?(?:stream(?:ing)?|live)\b|\bend all\b/.test(t)){{const b=$("#btnLive");if(!b||!/end all/i.test(b.textContent)){say("The stream is not running.");return true;}ask("Stop the stream",()=>{click("#btnLive");say("Stopping the stream.");});}return true;}
  if(/\bstart (?:the )?record(?:ing)?\b|^record$/.test(t)){const b=$("#btnRec");if(b&&!/stop/i.test(b.textContent)){b.click();say("Recording.");}else say("Already recording.");return true;}
  if(/\bstop (?:the )?record(?:ing)?\b/.test(t)){ask("Stop recording",()=>{click("#btnRec");say("Recording stopped.");});return true;}
  if(/\bnext (?:verse|slide|line)\b/.test(t)){click("#btnNext");say("Next.");return true;}
  if(/\b(?:previous|last|back) (?:verse|slide|line)\b/.test(t)){click("#btnPrev");say("Previous.");return true;}
  return false;
}
/* returns true when the sentence was a command (so the app does not also treat it as a verse or a song) */
function handle(text,final){
  if(!on()||!final)return false;
  const t=clean(text);if(!t)return false;
  if(pend){
    if(/^(?:(?:control|command) )?(?:yes|yeah|yep|confirm|confirmed|do it|go ahead|ok|okay)\b/.test(t)){confirm(true);return true;}
    if(/^(?:(?:control|command) )?(?:no|nope|cancel|never mind|stop that|don t)\b/.test(t)){confirm(false);return true;}
  }
  const m=t.match(new RegExp("^(?:(?:ok|okay|hey|hi) )?"+WORD+"\\b\\s*(.*)$"));if(!m)return false;
  const rest=m[1].trim();if(!rest)return false;
  const key=rest,n=Date.now();if(key===lastKey&&n-lastAt<4000)return true;
  let ok=false;try{ok=run(rest);}catch{}
  if(ok){lastKey=key;lastAt=n;}return ok;
}
try{const c=$("#vcOn");if(c){c.checked=X.store.get("vcOn",true);c.onchange=e=>X.store.set("vcOn",e.target.checked);}}catch{}
return {handle,run,clean};
};
