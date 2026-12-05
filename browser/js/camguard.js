/* Revival Studio: camera guard
 * Loaded before the app (see index.html). The app calls TRMWO_camguard() once.
 * Watches the camera on the program five times a second (a tiny 32×18 copy, so it costs almost nothing). When that camera shows black,
 * colour bars, one flat colour (a capture card's "no signal" screen), has stopped (the picture no longer moves on at all) or has lost
 * its signal, for 1.2 seconds, the program cuts to the camera in preview, or if that one is not working, to another camera that is.
 * It never cuts back by itself. A pop-up says what happened. Can be switched off under Stream → Stream guard. */
window.TRMWO_camguard=function(X){
const store=X.store,toast=(...a)=>X.toast(...a);
const HOLD=1200,EVERY=200;
const cv=document.createElement("canvas");cv.width=32;cv.height=18;const g=cv.getContext("2d",{willReadFrequently:true});
const st=new Map();   // per input: {bad,since,lastT,lastMove}
let lastCut=0;
const isCam=i=>!!i&&(["camera","ndi","relay"].includes(i.type)||!!(i.stream&&i.stream.getVideoTracks&&i.stream.getVideoTracks().length))&&i.el&&i.el.tagName==="VIDEO";
/* what is wrong with this camera's picture right now ("" = nothing) */
function check(i){const v=i.el,s=st.get(i.id)||{lastT:-1,lastMove:Date.now()};st.set(i.id,s);
  // a camera the native engine has opened: the engine says whether it gives pictures; the small copy here is checked only once it has come
  if(i.engineOwned&&window.TRMWO_ENG){const e=window.TRMWO_ENG.inputStatus(i.id);if(!e)return "";if(!e.connected)return "is not giving a picture (the engine can't open it)";if(e.frozen)return "has stopped (no new pictures)";if(!e.frames||Date.now()-(i.engineSince||0)<4000)return "";}
  const tr=i.stream&&i.stream.getVideoTracks?i.stream.getVideoTracks()[0]:null;
  if(tr&&(tr.readyState==="ended"))return "lost its signal";
  if(v.readyState<2||!v.videoWidth)return "has no picture";
  const now=Date.now();
  // a stopped picture: no new frames arrive. The frame count is the honest sign (a live video's clock keeps running in current browsers even when the camera has frozen); the clock is the fallback
  let fr=-1;try{const q=v.getVideoPlaybackQuality&&v.getVideoPlaybackQuality();if(q&&typeof q.totalVideoFrames==="number")fr=q.totalVideoFrames;}catch{}
  if(fr>=0?fr!==s.lastF:v.currentTime!==s.lastT){s.lastT=v.currentTime;s.lastF=fr;s.lastMove=now;}else if(!v.paused&&now-s.lastMove>700)return "has stopped";
  let d;try{d=window.TRMWO_BAL?window.TRMWO_BAL.tiny(v,32,18):(g.drawImage(v,0,0,32,18),g.getImageData(0,0,32,18).data);}catch{return "";}   // shrunk on the graphics chip
  const N=32*18;let sum=0,sq=0,max=0,bright=0,sat=0;const L=new Float32Array(N),R=new Float32Array(N),G=new Float32Array(N),B=new Float32Array(N);
  for(let p=0,k=0;k<N;k++,p+=4){const r=d[p]/255,gg=d[p+1]/255,b=d[p+2]/255,l=.2126*r+.7152*gg+.0722*b;L[k]=l;R[k]=r;G[k]=gg;B[k]=b;sum+=l;sq+=l*l;if(l>max)max=l;if(l>.3)bright++;const mx=Math.max(r,gg,b),mn=Math.min(r,gg,b);sat+=mx?(mx-mn)/mx:0;}
  const mean=sum/N,sd=Math.sqrt(Math.max(0,sq/N-mean*mean));
  if(mean<.05&&(max<.2||bright<N*.03))return "is black";
  // colour bars: the top part is made of upright stripes (each column one colour all the way down) in strong colours that change across
  let colSd=0,steps=0,prev=null;const top=Math.round(18*.6);
  for(let x=0;x<32;x++){let m=[0,0,0],m2=0,ms=0;for(let y=0;y<top;y++){const k=y*32+x;m[0]+=R[k];m[1]+=G[k];m[2]+=B[k];ms+=L[k];m2+=L[k]*L[k];}
    m=m.map(v=>v/top);const mm=ms/top;colSd+=Math.sqrt(Math.max(0,m2/top-mm*mm));if(prev&&Math.hypot(m[0]-prev[0],m[1]-prev[1],m[2]-prev[2])>.25)steps++;prev=m;}
  colSd/=32;if(colSd<.03&&steps>=4&&sat/N>.35)return "is showing colour bars";
  // one flat colour all over (many capture cards show blue, or grey, when the camera is unplugged)
  let csd=0;{const mr=R.reduce((a,b)=>a+b)/N,mg=G.reduce((a,b)=>a+b)/N,mb=B.reduce((a,b)=>a+b)/N;for(let k=0;k<N;k++)csd+=(R[k]-mr)**2+(G[k]-mg)**2+(B[k]-mb)**2;csd=Math.sqrt(csd/N/3);}
  if(csd<.02&&sd<.02)return "shows one flat colour (no signal)";
  return "";}
let n=0;
function tick(){if(!store.get("camGuard",true))return;const ins=X.inputs(),pid=X.programId(),p=ins.find(i=>i.id===pid);
  if(++n%5===0)for(const i of ins)if(isCam(i)&&i.id!==pid)mark(i,!!check(i));   // once a second: a red edge on every camera that is not working, so it is easy to see
  if(!p||!isCam(p)||X.busy())return;
  const why=check(p),s=st.get(p.id),now=Date.now();
  if(!why){s.bad="";s.since=0;mark(p,false);return;}
  if(s.bad!==why){s.bad=why;s.since=now;}mark(p,true);
  if(now-s.since<HOLD||now-lastCut<5000)return;
  // where to go: the camera in preview if it works, otherwise any other camera that works
  const pv=ins.find(i=>i.id===X.previewId()),ok=i=>isCam(i)&&i.id!==p.id&&!check(i);
  const to=ok(pv)?pv:ins.find(ok);
  lastCut=now;
  if(to){X.cutTo(to.id);toast(`⚠ ${p.name} ${why}: cut to ${to.name}.`,8000);X.log&&X.log(`Camera guard: ${p.name} ${why} — cut to ${to.name}`);}
  else toast(`⚠ ${p.name} ${why}, and no other camera is working to cut to.`,8000);}
function mark(i,bad){const t=document.querySelector(`.tile[data-id="${i.id}"]`);if(t){t.classList.toggle("camfail",bad);t.title=bad?"This camera is not giving a usable picture (black, colour bars, no signal or stopped)":"";}}
setInterval(tick,EVERY);
return {check,isCam};
};
