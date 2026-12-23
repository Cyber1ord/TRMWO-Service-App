/* Revival Studio: beat effects
 * Loaded before the app (see index.html). The app calls TRMWO_beat() once and hands over what this part borrows from the rest of the app.
 * Finds the beat in the sound going out (the master mix) and lets the lyrics and/or their background move with it.
 * It looks at the kick and bass (40 to 180 Hz): a sudden rise is a beat. Regular beats mean music; speech has none, so the effects rest by themselves.
 * The effects are gentle on purpose (smooth pulses, never a strobe) and are drawn into the program, stream, recording and projector alike. */
window.TRMWO_beat=function(X){
const $=X.$,store=X.store;
const DEF={on:false,bg:true,ly:true,bgFx:"glow",lyFx:"pulse",str:.38,speed:"1",onlyMusic:true,manual:false,bpm:100};
let C=Object.assign({},DEF);
try{let v=store.get("beat",null);if(typeof v==="string")v=JSON.parse(v);if(v&&typeof v==="object")C=Object.assign(C,v);}catch{}
C.on=!!C.on;   // never starts by itself on a new page load unless it was left on
const save=()=>store.set("beat",JSON.stringify(C));

/* ---------- finding the beat ---------- */
const D={an:null,fb:null,prevE:0,flux:[],last:-9,onsets:[],gate:0,music:false,musicT:-9,env:0,slow:0,beatN:0,period:.6,pulseT:-9,midAt:0,level:-90,tapT:[],nextM:0,lt:0,bpm:0};
function ensure(){
  const a=X.audio();if(!a||!a.ctx||!a.master)return false;
  if(!D.an){D.an=a.ctx.createAnalyser();D.an.fftSize=1024;D.an.smoothingTimeConstant=0;D.fb=new Float32Array(D.an.frequencyBinCount);a.master.connect(D.an);}
  return true;
}
function onset(t){
  D.last=t;D.beatN++;
  D.onsets.push(t);while(D.onsets.length&&t-D.onsets[0]>5)D.onsets.shift();
  const iv=[];for(let i=1;i<D.onsets.length;i++)iv.push(D.onsets[i]-D.onsets[i-1]);
  if(iv.length>=3){const s=[...iv].sort((a,b)=>a-b);const med=s[s.length>>1];if(med>.28&&med<1.2)D.period=med;}
  // regular beats = music
  const recent=D.onsets.filter(x=>t-x<4);
  if(recent.length>=5){const r=[];for(let i=1;i<recent.length;i++)r.push(recent[i]-recent[i-1]);const m=r.reduce((a,b)=>a+b,0)/r.length,sd=Math.sqrt(r.reduce((a,b)=>a+(b-m)*(b-m),0)/r.length);if(m>.25&&sd/m<.35)D.musicT=t;}
  const half=C.speed==="0.5";
  if(!half||D.beatN%2===0){D.pulseT=t;if(C.speed==="2")D.midAt=t+D.period/2;}
}
function tick(){
  raf=0;
  const t=performance.now()/1000,dt=Math.min(.1,Math.max(.001,t-(D.lt||t)));D.lt=t;
  if(ensure()){
    D.an.getFloatFrequencyData(D.fb);
    const bw=D.an.context.sampleRate/D.an.fftSize,lo=Math.max(1,Math.round(40/bw)),hi=Math.max(lo+1,Math.round(180/bw));
    let E=0;for(let i=lo;i<=hi;i++)E+=Math.pow(10,D.fb[i]/10);E/=(hi-lo+1);
    D.level=10*Math.log10(E+1e-12);
    const fl=Math.max(0,E-D.prevE);D.prevE=E;D.flux.push(fl);if(D.flux.length>50)D.flux.shift();
    let m=0;for(const v of D.flux)m+=v;m/=D.flux.length;let sd=0;for(const v of D.flux)sd+=(v-m)*(v-m);sd=Math.sqrt(sd/D.flux.length);
    if(C.manual){
      const per=60/Math.max(40,Math.min(220,+C.bpm||100));
      if(!D.nextM||t-D.nextM>per*4)D.nextM=t;
      while(t>=D.nextM){onset(D.nextM);D.nextM+=per;}
      D.period=per;
    }else if(D.level>-52&&fl>m+1.6*sd+1e-9&&fl>1e-7&&t-D.last>.26)onset(t);
  }
  D.music=t-D.musicT<2;
  if(D.midAt&&t>=D.midAt){D.pulseT=D.midAt;D.midAt=0;}
  const sound=D.level>-55;
  const target=!C.on?0:C.manual?(sound?1:0):C.onlyMusic?(D.music?1:0):(sound?1:0);
  D.gate+=(target-D.gate)*Math.min(1,dt*(target?8:5));if(D.gate<.003)D.gate=0;
  const e=Math.exp(-(t-D.pulseT)*6.5)*D.gate;D.env=e;D.slow=Math.max(e,D.slow-dt*1.2);
  if(dlg.open)drawLed();
  if(C.on||dlg.open)raf=next();
}
let raf=0;
const next=()=>window.TRMWO_refreshGone&&window.TRMWO_refreshGone()?setTimeout(tick,33):requestAnimationFrame(tick);   // out of sight there is hardly any screen refresh (see js/meters.js)
function run(){if(!raf)raf=next();}

/* ---------- what the drawing code uses ---------- */
const amp=()=>.3+C.str*1.4;
const live=()=>C.on&&D.gate>.02;
function phase(){return Math.max(0,Math.min(1,(performance.now()/1000-D.pulseT)/Math.max(.25,D.period)));}
function bgBegin(ctx,w,h){
  if(!live()||!C.bg)return false;
  const a=amp();
  if(C.bgFx==="zoom"){const z=1+.05*a*D.slow;ctx.save();ctx.translate(w/2,h/2);ctx.scale(z,z);ctx.translate(-w/2,-h/2);return true;}
  if(C.bgFx==="sway"){const sg=D.beatN%2?1:-1,x=w*.012*a*sg*Math.sin(Math.PI*phase());ctx.save();ctx.translate(w/2+x,h/2);ctx.scale(1.05,1.05);ctx.translate(-w/2,-h/2);return true;}
  return false;
}
function bgEnd(ctx,w,h,had){
  if(had)ctx.restore();
  if(!live()||!C.bg)return;
  const a=amp();
  if(C.bgFx==="glow"){
    ctx.save();ctx.globalCompositeOperation="lighter";
    const g=ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,Math.max(w,h)*.7);
    g.addColorStop(0,`rgba(120,160,255,${Math.min(.5,.3*a*D.env)})`);g.addColorStop(1,"rgba(120,160,255,0)");
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h);ctx.restore();
  }else if(C.bgFx==="breathe"){
    ctx.save();ctx.fillStyle=`rgba(242,176,48,${Math.min(.4,.16*a*D.slow)})`;ctx.fillRect(0,0,w,h);ctx.restore();
  }
}
function barGlow(ctx,x,y,w,h,col){   // the lower lyrics bar: its background moves too
  if(!live()||!C.bg)return;
  ctx.save();ctx.globalCompositeOperation="lighter";ctx.fillStyle=`rgba(120,160,255,${Math.min(.35,.2*amp()*(C.bgFx==="breathe"?D.slow:D.env))})`;ctx.fillRect(x,y,w,h);ctx.restore();
}
function fillText(ctx,txt,x,y){
  if(!live()||!C.ly){ctx.fillText(txt,x,y);return;}
  const e=D.env,a=amp(),k=ctx.canvas.width/1920;
  switch(C.lyFx){
    case"lift":ctx.save();ctx.translate(0,-10*a*e*k);ctx.fillText(txt,x,y);ctx.restore();break;
    case"glow":ctx.save();ctx.shadowColor="rgba(255,255,255,.9)";ctx.shadowBlur=(6+40*e)*a*k;ctx.fillText(txt,x,y);ctx.restore();break;
    case"ripple":{
      ctx.save();const al=ctx.textAlign,tw=ctx.measureText(txt).width,x0=al==="center"?x-tw/2:al==="right"?x-tw:x,ph=phase();
      ctx.textAlign="left";
      for(let i=0;i<txt.length;i++){const ch=txt[i];if(ch===" ")continue;ctx.fillText(ch,x0+ctx.measureText(txt.slice(0,i)).width,y+Math.sin(i*.6-ph*6.283)*7*a*e*k);}
      ctx.restore();break;}
    default:{const sc=1+.035*a*e;ctx.save();ctx.translate(x,y);ctx.scale(sc,sc);ctx.fillText(txt,0,0);ctx.restore();}
  }
}
const needsDraw=()=>live()&&X.lyOn();

/* ---------- the button and its window ---------- */
const btn=$("#btnBeat"),dlg=$("#dlgBeat");
function ui(){
  btn.classList.toggle("on",C.on);btn.setAttribute("aria-pressed",String(C.on));
  $("#btOn").checked=C.on;
  for(const [grp,key] of [["bgfx","bgFx"],["lyfx","lyFx"],["spd","speed"]])document.querySelectorAll(`#dlgBeat [data-g="${grp}"] button`).forEach(b=>b.setAttribute("aria-pressed",String(String(C[key])===b.dataset.k)));
  document.querySelectorAll("#dlgBeat [data-g=\"what\"] button").forEach(b=>b.setAttribute("aria-pressed",String(!!C[b.dataset.k])));
  $("#btStr").value=Math.round(C.str*100);$("#btStrTxt").textContent=C.str<.25?"Very gentle":C.str<.5?"Gentle":C.str<.75?"Medium":"Strong";
  $("#btOnly").checked=C.onlyMusic;$("#btMan").checked=C.manual;$("#btBpm").value=C.bpm;$("#btManBox").style.display=C.manual?"flex":"none";
  $("#btBgBox").style.opacity=C.bg?1:.45;$("#btLyBox").style.opacity=C.ly?1:.45;
}
const lc=$("#btLed");
function drawLed(){
  const c=lc.getContext("2d");c.clearRect(0,0,lc.width,lc.height);
  for(let i=0;i<5;i++){const lvl=Math.max(0,Math.min(1,D.env*1.25-i*.18)),h=6+lvl*20;c.fillStyle=lvl>.15?"#2fc27a":"#2a3750";c.fillRect(i*14,lc.height-h,10,h);}
  const bpm=D.gate>.3?Math.round(60/D.period):0;
  $("#btBpmTxt").textContent=!C.on?"Off":bpm?bpm+" BPM":(C.onlyMusic&&!C.manual?"Resting: no music heard":"Listening");
}
function change(){save();ui();run();}
btn.onclick=()=>{ui();dlg.showModal();run();};
dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close();});   // a click outside the window closes it
$("#btOn").onchange=e=>{C.on=e.target.checked;if(C.on){D.lt=0;}change();};
document.querySelectorAll("#dlgBeat [data-g] button").forEach(b=>b.onclick=()=>{
  const g=b.parentElement.dataset.g;
  if(g==="what")C[b.dataset.k]=!C[b.dataset.k];
  else if(g==="bgfx")C.bgFx=b.dataset.k;else if(g==="lyfx")C.lyFx=b.dataset.k;else if(g==="spd")C.speed=b.dataset.k;
  change();});
$("#btStr").oninput=e=>{C.str=Math.max(0,Math.min(1,+e.target.value/100));$("#btStrTxt").textContent=C.str<.25?"Very gentle":C.str<.5?"Gentle":C.str<.75?"Medium":"Strong";save();};
$("#btOnly").onchange=e=>{C.onlyMusic=e.target.checked;change();};
$("#btMan").onchange=e=>{C.manual=e.target.checked;D.nextM=0;change();};
$("#btBpm").onchange=e=>{C.bpm=Math.max(40,Math.min(220,+e.target.value||100));D.nextM=0;change();};
$("#btTap").onclick=()=>{
  const t=performance.now()/1000;if(D.tapT.length&&t-D.tapT[D.tapT.length-1]>2)D.tapT=[];
  D.tapT.push(t);if(D.tapT.length>5)D.tapT.shift();
  if(D.tapT.length>=3){const iv=[];for(let i=1;i<D.tapT.length;i++)iv.push(D.tapT[i]-D.tapT[i-1]);const m=iv.reduce((a,b)=>a+b,0)/iv.length;C.bpm=Math.max(40,Math.min(220,Math.round(60/m)));C.manual=true;D.nextM=0;change();}
};
ui();if(C.on)run();
return {bgBegin,bgEnd,barGlow,fillText,needsDraw,active:()=>live(),state:()=>({C,D})};
};
