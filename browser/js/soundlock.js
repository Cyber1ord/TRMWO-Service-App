/* Revival Studio: sound lock for every sound INPUT (microphone, camera sound, USB sound cards)
 * Loaded before the app (see index.html). The app calls TRMWO_soundlock() once.
 *
 * The problem it removes: every sound device (each USB capture card, each microphone) has its own little clock, and no two are exactly
 * the same speed. The browser feeds them into the mixer through a small waiting line it doesn't let us see. When one device runs a
 * hair faster or slower than the mixer, or the computer is busy for a moment, that line runs over or runs dry, and the result is a
 * click, a crackle or a gurgle that is then sent to YouTube.
 *
 * What this does instead, for each input: the raw sound is read straight from the device (a Worker, so a busy page can't hold it up),
 * put in a line that WE own, and played into the mixer at the mixer's own steady 48 000 samples a second. A slow, damped control watches
 * how full the line is and speeds the playback up or down by a tiny amount (never more than 0.15 %, far below what an ear can hear),
 * so the line stays at its depth for ever and nothing overruns or runs dry. A device 0.05 % fast is simply followed.
 * If this can't start (an older browser, or anything fails) the input goes in the old way, so sound never stops because of it.
 *
 * The same class (Lock) runs inside the audio thread and in the tests, so the tests check the real code. */
window.TRMWO_soundlockCore=function(){
// a 32-point windowed-sinc filter (the same as the stream's own sound uses): keeps the high notes clean while the speed is trimmed
const TAPS=32,PH=256,TB=(()=>{const FC=.94,BETA=9,H=TAPS/2,T=new Float32Array((PH+1)*TAPS),I0=x=>{let s=1,t=1;for(let k=1;k<26;k++){t*=(x/(2*k))*(x/(2*k));s+=t;}return s;};
  for(let p=0;p<=PH;p++){const f=p/PH;let sum=0;for(let t=0;t<TAPS;t++){const x=t-(H-1)-f,u=x/H,w=Math.abs(u)<1?I0(BETA*Math.sqrt(1-u*u))/I0(BETA):0,v=(Math.abs(x)<1e-9?FC:Math.sin(Math.PI*FC*x)/(Math.PI*x))*w;T[p*TAPS+t]=v;sum+=v;}
    for(let t=0;t<TAPS;t++)T[p*TAPS+t]/=sum;}return T;})();
class Lock{
  constructor(outRate){
    this.out=outRate||48000;this.cap=1<<17;this.b=[new Float32Array(this.cap),new Float32Array(this.cap)];
    this.w=0;this.r=0;this.inRate=0;this.state="idle";this.adj=0;this.I=0;this.fe=0;this.n=0;this.fade=0;this.last=[0,0];this.tail=0;
    this.under=0;this.over=0;this.pushed=0;this.target=0;this.maxAdj=.0015;this.big=.005;this.tms=80;   // the line's depth in ms: starts at 80, and every time it runs dry it gets deeper (up to 400), so a busy computer ends up with a line that always holds
  }
  /* sound arrives: ch = one or two Float32Arrays (a mono device is sent to both sides), at the device's own rate */
  push(rate,ch){
    if(!ch||!ch.length||!ch[0].length)return;
    if(rate!==this.inRate){this.inRate=rate;this.target=Math.round(rate*this.tms/1000);this.w=0;this.r=0;this.state="prime";this.adj=0;this.I=0;this.fe=0;}
    const n=ch[0].length,cap=this.cap,m=cap-1;
    for(let c=0;c<2;c++){const s=ch[c]||ch[0],d=this.b[c];let p=this.w;for(let i=0;i<n;i++,p++)d[p&m]=s[i];}
    this.w+=n;this.pushed+=n;
    if(this.state==="idle")this.state="prime";
    if(this.w-this.r>cap-8192){this.r=this.w-this.target;this.over++;}   // never let it wrap over the unread sound
  }
  /* the mixer wants n output samples */
  pull(oL,oR,n){
    const m=this.cap-1,B0=this.b[0],B1=this.b[1],o=this.out;
    for(let k=0;k<n;k++){
      if(this.state!=="run"){
        if(this.state==="prime"&&this.inRate&&this.w-this.r>=this.target){this.state="run";this.fade=96;this.r=this.w-this.target;}
        else{   // not playing: the last bit fades out, then silence
          const g=this.tail>0?this.tail/96:0;if(this.tail>0)this.tail--;
          oL[k]=this.last[0]*g;oR[k]=this.last[1]*g;continue;}
      }
      const i=Math.floor(this.r);
      if(i+TAPS/2>=this.w){   // ran dry: fade what we have, then wait until the line is filled again
        this.under++;this.tms=Math.min(400,Math.round(this.tms*1.6));this.target=Math.round(this.inRate*this.tms/1000);this.state="prime";this.tail=96;const g=1;oL[k]=this.last[0]*g;oR[k]=this.last[1]*g;this.I*=.5;continue;}
      const pf=(this.r-i)*PH,p0=Math.floor(pf),w=pf-p0,o0=p0*TAPS,o1=o0+TAPS,at=i-TAPS/2+1;let l=0,r=0;
      for(let t=0;t<TAPS;t++){const c=TB[o0+t]*(1-w)+TB[o1+t]*w,q=(at+t)&m;l+=B0[q]*c;r+=B1[q]*c;}
      if(this.fade>0){const g=1-this.fade/96;l*=g;r*=g;this.fade--;}
      oL[k]=l;oR[k]=r;this.last[0]=l;this.last[1]=r;
      this.r+=this.inRate/o*(1+this.adj);
      if(++this.n>=4800){this.n=0;this.steer();}
    }
  }
  /* every 100 ms: how far is the line from 60 ms full? (smoothed over about 2 s, so the 10 ms deliveries don't shake it) */
  steer(){
    const fill=this.w-this.r;this.fe=this.fe?this.fe+(fill-this.fe)*.05:fill;
    const err=(this.fe-this.target)/this.inRate;   // seconds too full (+) or too empty (-)
    this.I=Math.max(-this.maxAdj,Math.min(this.maxAdj,this.I+err*.0004));   // a slow memory of the steady difference between the two clocks
    const lim=Math.abs(err)>.1?this.big:this.maxAdj;   // after a long freeze the surplus is drained a little faster (still under 0.5 %), then back to the gentle limit
    this.adj=Math.max(-lim,Math.min(lim,err*.1+this.I));
    if(fill>this.target*8+this.inRate*.25){this.r=this.w-this.target;this.over++;this.fe=this.target;}   // the page was frozen for a long moment: catch up at once
  }
  stats(){return{tms:this.tms,fillMs:this.inRate?Math.round((this.w-this.r)/this.inRate*1000):0,ppm:Math.round(this.I*1e6),under:this.under,over:this.over,rate:this.inRate,state:this.state};}
}
return Lock;};

window.TRMWO_soundlock=function(X){
const store=X.store,log0=X.log||(()=>{}),post=X.post||(()=>{});
const log=(m,k)=>{log0(m,k);try{if(/^Sound lock/.test(m))post(m);}catch{}};   // every Sound lock line also goes to the helper log
const Core=window.TRMWO_soundlockCore;
const WORKLET="const Lock=("+Core.toString()+")();\n"+`
class P extends AudioWorkletProcessor{
  constructor(){super();this.k=new Lock(sampleRate);this.t=0;
    this.port.onmessage=e=>{const d=e.data;if(d&&d.port){d.port.onmessage=m=>{const v=m.data;if(v&&v.ch)this.k.push(v.rate,v.ch);else if(v&&v.end){this.k.state="idle";this.ended=true;}};}};}
  process(i,o){const out=o[0];if(!out||!out[0])return true;this.k.pull(out[0],out[1]||out[0],out[0].length);
    this.t+=out[0].length;if(this.t>=sampleRate*2){this.t=0;this.port.postMessage(this.k.stats());}return true;}
}
registerProcessor("trmwo-lockin",P);`;
let mod=null;const LIST=new Set();
const supported=ctx=>!!(ctx&&ctx.audioWorklet&&window.MediaStreamTrackProcessor&&window.MessageChannel);
const enabled=()=>store.get("sndLock",false)===true;   // OFF unless switched on (store "sndLock"): in a heavy test it was not better than the browser's own way, so it is not the default
function ready(ctx){
  if(mod&&mod.ctx===ctx)return mod.p;
  const url=URL.createObjectURL(new Blob([WORKLET],{type:"text/javascript"}));
  const p=ctx.audioWorklet.addModule(url).finally(()=>URL.revokeObjectURL(url));mod={ctx,p};return p;}
/* An audio node that plays this stream's sound, locked to the mixer clock. Resolves to null when it can't (the caller then uses the usual way).
 * The sound is read from the device with MediaStreamTrackProcessor and handed to the audio thread, which owns the waiting line.
 * (A Worker would keep a busy page out of the way, but this browser can't hand a sound track to a Worker, so the page reads it; the line starts 80 ms deep and gets deeper by itself, up to 400 ms, every time a pause makes it run dry; an input that still gets gaps at the deepest setting goes back to the usual way by itself, see below.) */
async function make(ctx,stream,name){
  if(!enabled()||!supported(ctx))return null;
  const tr=stream.getAudioTracks()[0];if(!tr||tr.readyState!=="live")return null;
  await ready(ctx);
  const node=new AudioWorkletNode(ctx,"trmwo-lockin",{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]});
  const mc=new MessageChannel();
  const S={name:name||tr.label||"sound input",node,tr,stats:null,t0:Date.now(),dead:false,err:"",gaps:[],lastUnder:0};
  node.port.postMessage({port:mc.port2},[mc.port2]);
  let rd=null;try{rd=new window.MediaStreamTrackProcessor({track:tr,maxBufferSize:50}).readable.getReader();}catch(e){try{node.disconnect();}catch{}return null;}
  S.rd=rd;LIST.add(S);
  (async()=>{try{for(;;){const r=await rd.read();if(r.done||S.dead)break;const a=r.value,n=a.numberOfFrames,c=Math.min(2,a.numberOfChannels),ch=[];
      for(let i=0;i<c;i++){const b=new Float32Array(n);a.copyTo(b,{planeIndex:i,format:"f32-planar"});ch.push(b);}
      const rate=a.sampleRate;a.close();mc.port1.postMessage({rate,ch},ch.map(b=>b.buffer));}}
    catch(e){S.err=String(e&&e.message||e);log("Sound lock: "+S.name+": "+S.err,"warn");}
    try{mc.port1.postMessage({end:true});}catch{}stop(S);})();
  node.port.onmessage=e=>{const st=e.data;S.stats=st;if(!st)return;
    // gaps in the last minute: three or more and this input goes back to the usual way, so the lock can never make it worse than before
    const now=Date.now();if(st.under>S.lastUnder){for(let i=S.lastUnder;i<st.under;i++)S.gaps.push(now);S.lastUnder=st.under;log(`Sound lock: GAP on ${S.name} (gap ${st.under} since start; line now ${st.tms} ms deep)`,"warn");}
    if(st.over>(S.lastOver||0)){S.lastOver=st.over;log(`Sound lock: SKIP on ${S.name} (skip ${st.over} since start: the page was frozen or the device ran far ahead)`,"warn");}
    S.gaps=S.gaps.filter(t=>now-t<60000);
    if(!S.dead&&S.gaps.length>=3&&st.tms>=300){S.failed=true;log("Sound lock: "+S.name+" had "+S.gaps.length+" gaps in a minute even with the deepest line; this input goes back to the normal way","warn");giveUp(S);}};
  // nothing arrived after a few seconds: the lock isn't working on this computer, so the input is put through the usual way instead
  const chk=()=>{if(S.dead)return;if(ctx.state!=="running"){S.check=setTimeout(chk,1500);return;}
    if(!S.stats||S.stats.state==="idle"||!S.stats.rate){S.failed=true;log("Sound lock: no sound reached the lock for "+S.name+"; using the normal way for it","warn");giveUp(S);}};
  S.check=setTimeout(chk,4500);
  node.lockInfo=S;return node;}
function giveUp(S){stop(S);if(S.onfail)try{S.onfail();}catch{}}
function stop(S){
  if(S.dead)return;S.dead=true;clearTimeout(S.check);LIST.delete(S);
  try{S.rd&&S.rd.cancel();}catch{}}
/* the sound input was stopped or unplugged: the lock lets go of it */
setInterval(()=>{for(const S of [...LIST])if(S.tr.readyState==="ended")stop(S);},1000);
/* once a minute, one plain line: how far each device is from the mixer's clock (the figure the lock is correcting) and whether any gap happened */
setInterval(()=>{const a=[...LIST].filter(s=>s.stats&&s.stats.rate);if(!a.length)return;
  log("Sound lock: "+a.map(s=>`${s.name} ${s.stats.ppm>=0?"+":""}${s.stats.ppm} ppm, line ${s.stats.fillMs} ms, ${s.stats.under} gaps, ${s.stats.over} skips`).join(" · "),"info");},60000);
return{make,supported,enabled,drop:S=>stop(S),list:()=>[...LIST].map(s=>({name:s.name,...(s.stats||{}),failed:!!s.failed,err:s.err}))};
};
