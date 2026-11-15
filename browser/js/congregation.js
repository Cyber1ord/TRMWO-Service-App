/* TRMWO Service App: the Congregation button and auto camera director
 * Loaded before the app (see index.html). The app calls TRMWO_congregation() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_congregation=function(X){
const store=X.store,tx=X.tx,audio=X.audio;
const $=X.$,now=(...a)=>X.now(...a),byId=(...a)=>X.byId(...a),toast=(...a)=>X.toast(...a),cutTo=(...a)=>X.cutTo(...a),renderInputs=(...a)=>X.renderInputs(...a),auto=(...a)=>X.auto(...a),hlAdd=(...a)=>X.hlAdd(...a),setTxt=(...a)=>X.setTxt(...a),ensureAudio=(...a)=>X.ensureAudio(...a),updateAudioRouting=(...a)=>X.updateAudioRouting(...a),finishTx=(...a)=>X.finishTx(...a);
/* ---------- v1.28 Congregation button + auto camera director ---------- */
X.CG().run=null;X.CG().base=-60;X.CG().hold=0;X.CG().cool=0;if(!X.CG().wait)X.CG().wait=15;X.CG().dbg={};
function cgSave(){store.set("cg",{cam:X.CG().cam,pastor:X.CG().pastor,secs:X.CG().secs,auto:X.CG().auto,sens:X.CG().sens,wait:X.CG().wait});}
function cgNames(){const n={};X.inputs().forEach((i,ix)=>{n[i.id]=(ix+1)+" · "+i.name;});return n;}
function cgUi(){const b=$("#cgBtn");if(!b)return;const on=!!X.CG().run;b.classList.toggle("on",on);
  const l=b.querySelector(".cgl");if(l)l.textContent=on?"Congregation "+Math.max(0,Math.ceil((X.CG().run.end-now())/1000))+"s":"Congregation";}
function cgGo(){
  const cam=byId(X.CG().cam);
  if(!cam){toast("Choose the congregation camera first (the ▾ next to the button).",3500);cgOpen(true);return false;}
  if(X.CG().run){cgBack();return true;}
  if(X.programId()===cam.id){toast("The congregation camera is already on air.",1800);return false;}
  const back=byId(X.CG().pastor)?X.CG().pastor:X.programId();
  X.CG().run={cam:cam.id,back,start:now(),end:now()+Math.max(2,X.CG().secs)*1000};
  if(tx.active)cutTo(cam.id);else{X.set_previewId(cam.id);renderInputs();auto();}
  cgUi();return true;
}
function cgBack(){const r=X.CG().run;X.CG().run=null;cgUi();if(!r)return;
  if(X.programId()!==r.cam&&!(tx.active&&tx.to===r.cam))return;       // the operator already switched: leave it
  if(!byId(r.back)||r.back===X.programId())return;
  if(tx.active)cutTo(r.back);else{X.set_previewId(r.back);renderInputs();auto();}}
setInterval(()=>{const r=X.CG().run;if(!r)return;
  if(now()-r.start>2500&&!tx.active&&X.programId()!==r.cam){X.CG().run=null;cgUi();return;}   // someone else took over: stand down
  if(now()>=r.end)cgBack();else cgUi();},250);
$("#cgBtn").onclick=cgGo;
/* react by itself (beta): the final mix is watched for applause or laughter: a sudden rise of broad, noise-like sound just after speech */
function cgTick(){
  if(!X.CG()||!X.CG().auto||!audio.ctx||X.CG().run)return;
  if(!X.CG().an){try{X.CG().an=audio.ctx.createAnalyser();X.CG().an.fftSize=2048;X.CG().an.smoothingTimeConstant=.3;audio.mOut.connect(X.CG().an);X.CG().fb=new Float32Array(X.CG().an.frequencyBinCount);}catch{return;}}
  X.CG().an.getFloatFrequencyData(X.CG().fb);const sr=audio.ctx.sampleRate,bw=sr/X.CG().an.fftSize,a=Math.max(1,Math.floor(300/bw)),z=Math.min(X.CG().fb.length-1,Math.floor(6000/bw));
  let sum=0,lsum=0,n=0;for(let i=a;i<=z;i++){const p=Math.pow(10,X.CG().fb[i]/10);sum+=p;lsum+=Math.log(p+1e-20);n++;}
  const mean=sum/n,flat=Math.exp(lsum/n)/(mean+1e-20),lvl=10*Math.log10(mean+1e-20)+10*Math.log10(n)*0;   // flat is about 1 for noise (applause), low for speech
  const sv=Math.min(4,Math.max(1,X.CG().sens|0)||2),rise=lvl-X.CG().base,thr=[10,7,5,3.5][sv-1],flatMin=[.22,.22,.18,.12][sv-1];
  const onAir=X.programId()===X.CG().cam,cooling=now()<=X.CG().cool,fire=lvl>-70&&rise>=thr&&flat>=flatMin&&!cooling&&!onAir;
  X.CG().dbg={lvl,rise,thr,flat,flatMin,hold:X.CG().hold,cool:Math.max(0,X.CG().cool-now()),onAir,fire};
  if(fire)X.CG().hold++;else{X.CG().hold=Math.max(0,X.CG().hold-1);if(rise<thr)X.CG().base+=(lvl-X.CG().base)*.01;}
  if(lvl<X.CG().base)X.CG().base+= (lvl-X.CG().base)*.05;
  if(X.CG().hold>=8){X.CG().hold=0;X.CG().cool=now()+Math.max(5,X.CG().wait||15)*1000;try{hlAdd("crowd","Applause / reaction",86);}catch{}if(cgGo())toast("Congregation: reacting to applause or laughter",2000);}
}
function cgOpen(force){let p=$("#cgPop");
  if(!p){p=document.createElement("div");p.id="cgPop";p.className="mkpop";p.hidden=true;
    p.innerHTML=`<h3>Auto camera director</h3>
    <div class="mr"><label class="lb">Congregation camera</label><select class="inp" id="cgCam"></select></div>
    <div class="mr"><label class="lb">Back to</label><select class="inp" id="cgPastor"></select></div>
    <div class="mr"><label class="lb">Shot lasts</label><input type="range" id="cgSecs" min="2" max="20" step="1"><span class="val" id="cgSecsV"></span></div>
    <div class="mr"><div class="g"><b>React by itself</b> <small>(beta, uses the pastor's microphone)</small><br><small>Cuts to the congregation after applause or laughter. It cannot hear laughter perfectly: test it before relying on it.</small></div><label class="check"><input type="checkbox" id="cgAuto"> On</label></div>
    <div class="mr"><label class="lb">Sensitivity</label><select class="inp" id="cgSens"><option value="1">Low</option><option value="2">Medium</option><option value="3">High</option><option value="4">Very high (softer applause, laughter)</option></select></div>
    <div class="mr"><label class="lb">Wait before next</label><select class="inp" id="cgWait"><option value="8">8 s</option><option value="15">15 s</option><option value="30">30 s</option><option value="60">60 s</option></select></div>
    <div class="mr"><div class="g"><b>What it hears</b><div id="cgMeter" style="height:10px;border-radius:5px;background:var(--line);position:relative;margin:6px 0 4px;overflow:hidden"><div id="cgMeterBar" style="position:absolute;left:0;top:0;bottom:0;width:0;background:var(--accent,#4da3ff)"></div><div id="cgMeterThr" style="position:absolute;top:0;bottom:0;width:2px;background:#ffb020"></div></div><small id="cgMeterTxt">Turn "React by itself" on to see it listen.</small></div><button class="btn sm" id="cgTest" type="button">Test cut</button></div>
    <div style="height:1px;background:var(--line)"></div>
    <div class="mr"><div class="g"><b>Auto-pilot loop</b><br><small>Switches through the inputs you pick, by itself</small></div><div id="cgApSlot"></div></div>
    <small>Pressing a switch yourself stops an automatic cut in progress.</small>`;
    document.body.appendChild(p);
    const slot=p.querySelector("#cgApSlot"),ap=$("#apWrap");if(ap)slot.appendChild(ap);
    p.querySelector("#cgCam").onchange=e=>{X.CG().cam=e.target.value===""?null:+e.target.value;cgSave();};
    p.querySelector("#cgPastor").onchange=e=>{X.CG().pastor=e.target.value===""?null:+e.target.value;cgSave();};
    p.querySelector("#cgSecs").oninput=e=>{X.CG().secs=+e.target.value;setTxt(p.querySelector("#cgSecsV"),X.CG().secs+" s");cgSave();};
    p.querySelector("#cgAuto").onchange=e=>{X.CG().auto=e.target.checked;X.CG().base=-60;X.CG().hold=0;if(X.CG().auto)ensureAudio();cgSave();};
    p.querySelector("#cgSens").onchange=e=>{X.CG().sens=+e.target.value;cgSave();};
    p.querySelector("#cgWait").onchange=e=>{X.CG().wait=+e.target.value;cgSave();};
    p.querySelector("#cgTest").onclick=()=>{if(X.CG().run){cgBack();return;}if(cgGo())toast("Test: cut to the congregation camera, then back after "+X.CG().secs+" s",2500);};}
  if(force===true)p.hidden=false;else p.hidden=!p.hidden;
  if(!p.hidden){const nm=cgNames(),fill=(sel,none,cur)=>{sel.innerHTML="";const o=document.createElement("option");o.value="";o.textContent=none;sel.appendChild(o);for(const i of X.inputs()){const x=document.createElement("option");x.value=i.id;x.textContent=nm[i.id];sel.appendChild(x);}sel.value=cur==null?"":String(cur);};
    fill(p.querySelector("#cgCam"),"Choose…",X.CG().cam);fill(p.querySelector("#cgPastor"),"Whatever was on air",X.CG().pastor);
    p.querySelector("#cgSecs").value=X.CG().secs;setTxt(p.querySelector("#cgSecsV"),X.CG().secs+" s");p.querySelector("#cgAuto").checked=X.CG().auto;p.querySelector("#cgSens").value=String(X.CG().sens);p.querySelector("#cgWait").value=String(X.CG().wait||15);
    const r=$("#cgMore").getBoundingClientRect();p.style.left=Math.max(8,Math.min(innerWidth-p.offsetWidth-8,r.left-40))+"px";p.style.top=Math.min(innerHeight-p.offsetHeight-8,r.bottom+6)+"px";}}
$("#cgMore").onclick=()=>cgOpen();
/* the live meter in the panel: how far the sound has risen above the room level, and why it did or did not cut */
setInterval(()=>{const p=$("#cgPop");if(!p||p.hidden)return;const d=X.CG().dbg||{},bar=p.querySelector("#cgMeterBar"),thr=p.querySelector("#cgMeterThr"),tx2=p.querySelector("#cgMeterTxt");if(!bar)return;
  if(!X.CG().auto||d.thr==null){bar.style.width="0";tx2.textContent=X.CG().auto?"Listening starts when the audio is running.":'Turn "React by itself" on to see it listen.';return;}
  const max=Math.max(14,d.thr*1.6);bar.style.width=Math.max(0,Math.min(100,d.rise/max*100))+"%";thr.style.left=Math.min(98,d.thr/max*100)+"%";
  let why;if(d.onAir)why="The congregation camera is already on air.";else if(d.cool>0)why="Waiting "+Math.ceil(d.cool/1000)+" s before the next cut.";else if(d.lvl<=-70)why="Too quiet: no sound reaching the mix.";
  else if(d.rise<d.thr)why="Sound is "+Math.max(0,d.rise).toFixed(1)+" dB above the room level; needs "+d.thr+" dB.";else if(d.flat<d.flatMin)why="Loud enough but sounds like a voice, not applause (needs more crowd noise).";else why="Reaction heard: building "+d.hold+"/8";
  tx2.textContent=why;},250);
document.addEventListener("pointerdown",e=>{const p=$("#cgPop");if(p&&!p.hidden&&!e.target.closest("#cgPop,#cgMore,#cgBtn,#apPop"))p.hidden=true;});

/* the transition column: Quick Play runs the chosen transition; ▾ (hover or click) shows the list, the pick becomes the default */
function vxUi(){const sel=$("#txType"),o=sel.selectedOptions[0];setTxt($("#vxTxName"),o?o.textContent:"Fade");setTxt($("#vxTxDur"),(+$("#txDur").value||700)+" ms");
  const L=$("#vxList");if(!L.children.length)for(const op of sel.options){const b=document.createElement("button");b.type="button";b.dataset.v=op.value;b.textContent=op.textContent;
    b.onclick=()=>{sel.value=op.value;sel.dispatchEvent(new Event("change",{bubbles:true}));vxUi();vxMenu(false);};L.appendChild(b);}
  L.querySelectorAll("button").forEach(b=>b.classList.toggle("cur",b.dataset.v===sel.value));$("#vxDurIn").value=+$("#txDur").value||700;
  $("#vxQuick").classList.toggle("run",!!tx.active);}
// The list opens ONLY when ▾ is clicked, and it opens below the Preview/Program screens (never over them), so it can't hide or interfere with the program picture.
function vxPlace(){const m=$("#vxMenu"),b=$("#vxTx").getBoundingClientRect(),pn=$("#vxTx").closest(".panel"),pb=pn?pn.getBoundingClientRect().bottom:b.bottom;
  m.style.position="fixed";m.style.top=Math.round(pb+6)+"px";m.style.left=Math.round(Math.max(8,Math.min(innerWidth-m.offsetWidth-8,b.left+b.width/2-m.offsetWidth/2)))+"px";
  const over=m.getBoundingClientRect().bottom-(innerHeight-8);if(over>0)m.style.top=Math.max(8,Math.round(pb+6-over))+"px";}
function vxMenu(on){const m=$("#vxMenu");if(m.parentElement!==document.body)document.body.appendChild(m);m.hidden=!on;$("#vxTx").classList.toggle("open",on);if(on){vxUi();vxPlace();}}
{let t=0;const ic=$("#vxTxIc"),m=$("#vxMenu"),hold=()=>clearTimeout(t),leave=()=>{clearTimeout(t);t=setTimeout(()=>vxMenu(false),1500);};
 ic.onclick=e=>{e.stopPropagation();hold();vxMenu($("#vxMenu").hidden);};
 m.addEventListener("mouseenter",hold);m.addEventListener("mouseleave",leave);
 document.addEventListener("click",e=>{if(!e.target.closest("#vxTx,#vxMenu"))vxMenu(false);});
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("#vxMenu").hidden)vxMenu(false);});
 window.addEventListener("resize",()=>{if(!$("#vxMenu").hidden)vxPlace();});}
$("#vxDurIn").addEventListener("change",e=>{const v=Math.max(100,Math.min(5000,Math.round(+e.target.value||700)));const d=$("#txDur");d.value=v;d.dispatchEvent(new Event("change",{bubbles:true}));d.dispatchEvent(new Event("input",{bubbles:true}));vxUi();});
$("#vxQuick").onclick=auto;$("#vxTxMain").onclick=auto;$("#vxAll").onclick=()=>$("#btnAllScreens").click();
$("#txType").addEventListener("change",vxUi);$("#txDur").addEventListener("change",vxUi);
setInterval(()=>{const r=!!tx.active;const q=$("#vxQuick");if(q&&q.classList.contains("run")!==r)q.classList.toggle("run",r);},150);
setTimeout(vxUi,0);
$("#tbar").addEventListener("input",e=>{
  const v=+e.target.value;
  if(!tx.active){if(X.previewId()==null||X.previewId()===X.programId()||v===0)return;Object.assign(tx,{active:true,from:X.programId(),to:X.previewId(),type:$("#txType").value,manual:true});updateAudioRouting();}
  tx.manual=true;tx.p=v/100;if(v>=100)finishTx();
});
$("#tbar").addEventListener("change",e=>{if(tx.active&&tx.manual&&+e.target.value===0){tx.active=false;updateAudioRouting();}});
return {cgGo,cgTick};
};
