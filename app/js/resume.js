/* Revival Studio: crash-safe session
 * Loaded before the app (see index.html). The app calls TRMWO_resume() once and hands over what this part borrows from the rest of the app.
 * While a service runs, a small note of where it stands is kept (the song and its line, the verse on screen, which overlays are on,
 * whether it was live or recording). If the app or the computer stops unexpectedly, the next start offers "Resume the service?" and
 * puts those back in one click. The verse queue, set list, timer and every setting already keep themselves, so they are simply there.
 * The question itself is asked by js/recovery.js, which also brings back the inputs, the program and (if ticked) the recording.
 * The stream is never restarted without the operator: if the helper kept it running, the app reconnects to it as before;
 * otherwise Go live is highlighted for the operator to press. */
window.TRMWO_resume=function(X){
const $=X.$,store=X.store,toast=(...a)=>X.toast(...a);
const KEY="sess",OPEN="sessOpen",BEAT="sessBeat";
const prev=store.get(KEY,null),prevOpen=!!store.get(OPEN,false),prevBeat=+store.get(BEAT,0)||0;
let saving=false,last="";
const NAMES={ly:"Lyrics",lt:"Now ministering",tk:"Ticker",tp:"Topic",pt:"Points",tm:"Timer"};
function snap(){
  const LY=X.LY(),S=X.S(),OV=X.OV(),L=X.live();
  return {song:LY.song?{id:LY.song.id,title:LY.song.title||"",idx:LY.idx,n:LY.slides.length}:null,
    verse:S.live?{bi:S.live.bi,c:S.live.c,vs:S.live.vs,ve:S.live.ve,slide:S.slide,label:X.label(S.live)}:null,
    ov:{ly:!!OV.ly.on,lt:!!OV.lt.on,tk:!!OV.tk.on,tp:!!OV.tp.on,pt:!!OV.pt.on,tm:!!OV.tm.on,ptIdx:OV.pt.idx||0,nm:X.nmIndex()},
    dz:X.designs().filter(d=>d.on).map(d=>({id:d.id,name:d.name})),
    live:L.state==="live"||L.state==="connecting",rec:!!X.rec().mr};
}
const onAir=o=>Object.keys(NAMES).filter(k=>o.ov&&o.ov[k]).map(k=>NAMES[k]).concat((o.dz||[]).map(d=>d.name));
const active=o=>!!o&&(!!o.verse||!!o.live||!!o.rec||onAir(o).length>0);
function tick(){if(!saving)return;try{const o=snap(),j=JSON.stringify(o);if(j!==last){last=j;o.at=Date.now();store.set(KEY,o);}}catch{}}
function begin(){if(saving)return;saving=true;store.set(OPEN,true);tick();setInterval(tick,2000);setInterval(()=>{if(saving)store.set(BEAT,Date.now());},10000);store.set(BEAT,Date.now());}
window.addEventListener("pagehide",()=>{if(saving){tick();store.set(OPEN,false);store.set(BEAT,Date.now());}});

/* put the service back */
function resume(o){
  const OV=X.OV(),n=X.now(),on=k=>{OV[k].on=true;OV[k].t=n;};
  try{if(o.song&&X.songs().some(s=>s.id===o.song.id)){if(!X.LY().song||X.LY().song.id!==o.song.id)X.loadSong(o.song.id,{quiet:true});
    X.gotoLyric(Math.max(0,Math.min(o.song.idx||0,X.LY().slides.length-1)));if(o.ov.ly){on("ly");X.LY().changed=n;}}}catch{}
  try{if(o.ov.lt&&o.ov.nm>=0&&!OV.lt.on)X.nmShow(o.ov.nm);}catch{}
  for(const k of ["tk","tp","pt","tm"])if(o.ov[k])on(k);
  if(o.ov.pt){OV.pt.idx=o.ov.ptIdx||0;OV.pt.changed=n;}
  for(const d of o.dz||[])try{X.designShow(d.id);}catch{}
  try{X.ovButtons();}catch{}
  if(o.verse){let tries=0;const go=()=>{let ok=false;try{ok=X.showRef({bi:o.verse.bi,c:o.verse.c,vs:o.verse.vs,ve:o.verse.ve},{silent:true,direct:true})!==false&&!!X.S().live;}catch{}
    if(ok){const S=X.S();if(o.verse.slide>0&&S.slides.length>o.verse.slide){S.slide=o.verse.slide;S.changedAt=X.now();}}
    else if(++tries<20)setTimeout(go,700);};go();}   // the Bible may still be loading right after the app starts
  if(o.live)setTimeout(()=>{if(X.live().state==="off"){const b=$("#btnLive");if(b){b.classList.add("resumego");setTimeout(()=>b.classList.remove("resumego"),60000);b.addEventListener("click",()=>b.classList.remove("resumego"),{once:true});}
    toast("Service resumed. The stream is not running: press Go live to send it again.",9000);}},3500);
  toast("Service resumed: the song, verse and overlays are back.",5000);
}
/* what the "Resume the service?" question (js/recovery.js) lists and restores from here; null when there is nothing worth putting back */
function info(){
  const at=Math.max((prev&&prev.at)||0,prevBeat);if(!prevOpen||!prev||!at||Date.now()-at>12*36e5)return null;
  const o=prev,lines=[];
  if(o.song)lines.push("Song: "+(o.song.title||"the loaded song")+(o.song.n?", slide "+(o.song.idx+1)+" of "+o.song.n:""));
  if(o.verse)lines.push("Verse on screen: "+(o.verse.label||"the last verse"));
  const a=onAir(o);if(a.length)lines.push("On air: "+a.join(", "));
  if(!active(o)&&!(o.song&&o.song.idx>0))return null;
  return {at,rec:!!o.rec,live:!!o.live,lines};
}
if(!document.getElementById("resumeCss")){const st=document.createElement("style");st.id="resumeCss";st.textContent="#btnLive.resumego{animation:resumego 1.2s ease-in-out infinite}@keyframes resumego{50%{box-shadow:0 0 0 6px #f2b13455}}";document.head.appendChild(st);}
return {begin,resume:()=>{if(prev)resume(prev);},info,snap,active,prev:()=>prev};
};
