/* TRMWO Service App: sermon highlights: moments to clip, and clips cut in the background
 * Loaded before the app (see index.html). The app calls TRMWO_highlights() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_highlights=function(X){
const store=X.store,rec=X.rec,TR=X.TR,ECO=X.ECO;
const now=(...a)=>X.now(...a),$=X.$,helperHttp=(...a)=>X.helperHttp(...a),toast=(...a)=>X.toast(...a),hms=(...a)=>X.hms(...a),setTxt=(...a)=>X.setTxt(...a),$$=(...a)=>X.$$(...a),smRing=(...a)=>X.smRing(...a),smWhy=(...a)=>X.smWhy(...a);
/* ---------- v1.29 sermon highlights: moments to clip, and clips cut in the background at low priority ---------- */
const HL={moments:store.get("hlMoments",[]),jobs:[],seq:0,src:store.get("hlSrc",""),last:{}};
const hlT=()=>rec.mr&&rec.start?Math.max(0,(now()-rec.start)/1000):null;   // seconds into the recording being written
const hlSave=()=>{try{store.set("hlMoments",HL.moments.slice(-80));store.set("hlSrc",HL.src||"");}catch{}};
function hlAdd(kind,text,score,extra){
  const t=hlT();if(t==null)return null;
  if(kind!=="mark"&&HL.last[kind]&&t-HL.last[kind]<(kind==="crowd"?20:kind==="key"?25:8))return null;HL.last[kind]=t;
  const m={id:++HL.seq+"-"+Date.now(),kind,t,text:String(text||"").slice(0,160),score:Math.round(score||60),sel:kind!=="mark",src:rec.hpath||"",...(extra||{})};
  HL.moments.push(m);if(HL.moments.length>80)HL.moments.shift();hlSave();if($("#dlgHl").open)hlUi();return m;
}
const HL_CUES=/\b(the bible says|it is written|god is|jesus is|i declare|i decree|remember|listen|never|always|every|nobody|you are|you can|we are|faith|grace|hallelujah|amen|break|healing|miracle|breakthrough|forgive|love|power|victory)\b/gi;
function hlKey(text){
  const w=String(text||"").trim().split(/\s+/);if(w.length<7||w.length>26)return;
  const cues=(String(text).match(HL_CUES)||[]).length;if(cues<2&&!(cues&&w.length<=16))return;
  const score=Math.min(97,52+cues*9+(w.length>=9&&w.length<=20?10:0));if(score<66)return;
  hlAdd("key","“"+String(text).trim()+"”",score);
}
function hlMomentWin(m,dur){const st=m.kind==="mark"||m.kind==="now"?m.t-dur:Math.max(0,m.t-dur*.55);return Math.max(0,st);}
function hlCaps(a,b){const L=(TR.lines||[]).filter(l=>l.k==="speech"&&l.r!=null),out=[];
  for(let i=0;i<L.length;i++){const s=L[i].r,e=Math.min(L[i+1]?L[i+1].r:s+5,s+7);if(e<a-1||s>b+1)continue;out.push({s:Math.max(0,s-.3),e:e,t:L[i].x});}return out;}
const hlHelper=()=>helperHttp();
async function hlPost(path,body){const r=await fetch(hlHelper()+path,{method:"POST",headers:{"content-type":"application/json","x-trmwo":"clip"},body:JSON.stringify(body||{})});return r.json();}
async function hlCutOne(m,dur){
  const src=m.src||rec.hpath||HL.src;if(!src){toast("Videos are made from a recording made with the built-in recorder. Start it in Recording settings → Recorder.",5000);return false;}
  if(m.s!=null&&m.e!=null){dur=Math.max(5,Math.round(m.e-m.s));}
  const start=m.s!=null?m.s:hlMomentWin(m,dur),verse=m.kind==="verse"&&$("#hlRef").value==="1";
  const nm=(m.kind==="verse"?m.text:m.kind==="key"?m.text.replace(/[“”"]/g,"").split(/\s+/).slice(0,5).join(" "):m.kind==="crowd"?"Reaction":m.kind==="now"?"Viral":"Moment")+" "+hms(m.t).replace(/:/g,"-");
  try{const j=await hlPost("/clip",{src,start,dur,name:nm,vertical:$("#hlShape").value==="v",captions:$("#hlCap").value==="1",title:$("#hlTitle").value.trim(),ref:verse?m.text:"",enc:$("#clEnc").value,caps:hlCaps(start,start+dur)});
    if(j.error){toast(j.error,6000);return false;}return true;}
  catch{toast("The video maker needs the app's helper (desktop app or the helper running).",5000);return false;}
}
async function hlNow(){
  const t=hlT();if(t==null){toast("Start recording first (built-in recorder), then press Virality to capture the last moment.",4500);return;}
  const dur=+$("#hlDur").value||45,m={id:"now-"+Date.now(),kind:"now",t,text:"Captured moment",score:0,src:rec.hpath||""};
  if(await hlCutOne(m,dur)){toast("Queued: it is made in the background at low priority.",3500);hlPoll(true);}
}
$("#hlBtn").onclick=hlNow;$("#hlMore").onclick=()=>{$("#dlgHl").showModal();hlUi();hlPoll(true);};
$("#hlNow").onclick=hlNow;
HL.ms=null;
function hlMarkUi(){const b=$("#hlMark");if(!b)return;if(HL.ms!=null&&hlT()==null)HL.ms=null;b.textContent=HL.ms==null?"+ Mark":"■ End mark ("+hms(HL.ms)+")";b.classList.toggle("red",HL.ms!=null);}
$("#hlMark").onclick=()=>{const t=hlT();if(t==null){toast("Start recording first.",3000);return;}
  if(HL.ms==null){HL.ms=Math.max(0,t-(+$("#hlBack").value||0));toast("Mark started "+(+$("#hlBack").value||0)+" s back. Press again where it should end.",3500);}
  else{const s0=HL.ms,e0=t;HL.ms=null;if(e0-s0<5){toast("Too short. A mark must be at least 5 seconds.",3000);}else{hlAdd("mark","Marked "+hms(s0)+" to "+hms(e0),70,{s:s0,e:e0,sel:true});toast("Moment saved ("+Math.round(e0-s0)+" s). Find it in All moments, then Make selected.",4500);}}
  hlMarkUi();};
setInterval(hlMarkUi,1000);
$("#hlClearM").onclick=()=>{HL.moments=[];hlSave();hlUi();};
$("#hlCut").onclick=async()=>{const dur=+$("#hlDur").value||45,sel=HL.moments.filter(m=>m.sel);if(!sel.length){toast("Tick the moments you want first.",2500);return;}
  let n=0;for(const m of sel){if(await hlCutOne(m,dur))n++;}if(n){toast(n+" video"+(n>1?"s":"")+" queued, made in the background.",3500);hlPoll(true);}};
$("#hlDur").addEventListener("change",()=>{const e=$("#hlDur");e.value=String(Math.max(30,Math.min(3600,Math.round(+e.value)||45)));});
for(const id of ["hlDur","hlBack","hlShape","hlCap","hlTitle","hlRef","clEnc"]){const e=$("#"+id),v=store.get("hl_"+id,null);if(v!=null)e.value=v;e.addEventListener("change",()=>store.set("hl_"+id,e.value));}
const HLK={verse:"verse",key:"key point",crowd:"crowd",mark:"mark"};
function hlUi(){
  setTxt($("#hlRec"),hlT()==null?"Not recording":"Recording "+hms(hlT()));
  const box=$("#hlMoments");box.innerHTML="";
  if(!HL.moments.length)box.innerHTML='<div class="hint">Moments appear while you record: verses read, applause, key sentences, and anything you mark.</div>';
  for(const m of HL.moments.slice().reverse()){const el=document.createElement("label");el.className="hlrow";
    el.innerHTML='<input type="checkbox"><span><b></b><div class="n"></div></span><span class="hlsc"></span>';
    const cb=el.querySelector("input");cb.checked=!!m.sel;cb.onchange=()=>{m.sel=cb.checked;hlSave();};
    el.querySelector("b").textContent=m.text;el.querySelector(".n").textContent=(m.s!=null?hms(m.s)+" to "+hms(m.e)+" ("+Math.round(m.e-m.s)+" s)":hms(m.t))+" · "+(HLK[m.kind]||m.kind);el.querySelector(".hlsc").textContent=m.score?"score "+m.score:"mark";box.appendChild(el);}
  hlJobsUi();vrTopUi();
  $("#hlHint").textContent=hlInfo.note||"";
}
const hlInfo={note:"",busy:false};
for(const b of $$("#dlgHl .vrtabs button"))b.onclick=()=>{for(const x of $$("#dlgHl .vrtabs button"))x.classList.toggle("on",x===b);for(const p of $$("#dlgHl .vrp"))p.hidden=p.dataset.vp!==b.dataset.vt;};
function vrTopUi(){
  const box=$("#vrTop");if(!box)return;box.innerHTML="";
  let L=[];try{L=(X.SM().cands.length?X.SM().cands:X.SM().sug).slice().sort((a,b)=>b.score-a.score).slice(0,3);}catch{}
  if(!L.length){box.innerHTML='<div class="hint" style="margin-bottom:10px">Record a service and the strongest moments show up here, ranked by score. Or press <b>Find viral moments</b> after recording.</div>';return;}
  for(const c of L){const el=document.createElement("div");el.className="smrow";
    el.innerHTML=smRing(c.score)+'<span><b></b><div class="n"></div></span><button class="btn sm primary" type="button">Make video</button>';
    el.querySelector("b").textContent=smWhy(c);el.querySelector(".n").textContent="at "+hms(c.s)+" · "+Math.round(c.e-c.s)+" s"+(c.text?" · “"+c.text+"…”":"");
    el.querySelector("button").onclick=async()=>{c.sel=true;const m={id:"vr-"+c.id,kind:"key",t:c.e,text:smWhy(c),score:c.score,src:rec.hpath||HL.src||""};const ok=await hlCutOne({...m,kind:"now"},Math.round(c.e-c.s));if(ok){toast("Queued: it is made in the background.",3000);hlPoll(true);}};
    box.appendChild(el);}
}
function hlJobsUi(){
  const box=$("#hlJobs");if(!HL.jobs.length){box.innerHTML='<div class="hint">Nothing made yet.</div>';return;}box.innerHTML="";
  for(const j of HL.jobs.slice().reverse()){const el=document.createElement("div");el.className="hlrow";
    el.innerHTML='<span></span><span><b></b><div class="n"></div></span><span class="b"></span><div class="hlbar"><i></i></div>';
    el.querySelector("b").textContent=j.name+".mp4";
    const st=j.state==="cutting"?"cutting… low priority":j.state==="waiting"?"waiting: "+(j.why||"busy"):j.state==="queued"?"queued":j.state==="ready"?"ready"+(j.vertical?" · vertical 9:16":""):j.state==="failed"?"failed: "+j.err:j.state;
    el.querySelector(".n").textContent=st+(j.note?" · "+j.note:"");
    el.querySelector(".hlbar i").style.width=(j.pct||0)+"%";if(j.state!=="cutting")el.querySelector(".hlbar").style.visibility=j.state==="ready"?"visible":"hidden";
    const b=el.querySelector(".b");
    if(j.state==="ready"){const o=document.createElement("button");o.className="btn sm";o.textContent="Show";o.onclick=()=>hlPost("/clip-open",{id:j.id});b.appendChild(o);}
    else if(j.state==="queued"||j.state==="waiting"||j.state==="cutting"){const o=document.createElement("button");o.className="btn sm";o.textContent="Cancel";o.onclick=()=>hlPost("/clip-cancel",{id:j.id});b.appendChild(o);}
    box.appendChild(el);}
}
let hlPollT=0;
async function hlPoll(force){
  if(hlInfo.busy)return;hlInfo.busy=true;
  try{const r=await fetch(hlHelper()+"/clips",{cache:"no-store"});if(r.ok){const j=await r.json();HL.jobs=j.jobs||[];hlInfo.note=j.ffass===false?"This ffmpeg can't burn captions in, so videos will have none.":"";if($("#dlgHl").open)hlJobsUi();
      const act=HL.jobs.some(x=>["queued","waiting","cutting"].includes(x.state));$("#hlBtn").classList.toggle("hlwork",act);$("#hlBtn").title=act?"Videos are being made in the background (low priority)":$("#hlBtn").title;}}catch{}
  hlInfo.busy=false;
}
setInterval(()=>{const act=HL.jobs.some(x=>["queued","waiting","cutting"].includes(x.state));if($("#dlgHl").open||act)hlPoll();if($("#dlgHl").open)setTxt($("#hlRec"),hlT()==null?"Not recording":"Recording "+hms(hlT()));},ECO.on?4000:1500);
setInterval(()=>{if(rec.hpath&&rec.hpath!==HL.src){HL.src=rec.hpath;HL.moments=HL.moments.filter(m=>m.src===HL.src);hlSave();}},3000);

return {HL,hlT,hlAdd,HL_CUES,hlKey,hlCaps,hlHelper,hlPost,hlNow,hlPoll};
};
