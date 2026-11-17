/* Revival Studio: the sermon pack
 * Loaded before the app (see index.html). The app calls TRMWO_sermonpack() once.
 * When a recording made with the built-in recorder ends, a small card offers "Make the sermon pack". The pack is one folder beside the
 * recording with: the full video, the sound as an MP3 (even loudness for podcasts), the transcript (text and subtitles), the verses shown
 * (with the time into the video), and three short vertical clips with captions. The clips are picked from the strongest moments by the
 * Smart Clips scoring; the operator can swap any of them before they are made. Everything is made by the app's helper on this computer.
 * Also from Find (Ctrl+K, "Sermon pack") for the last recording. */
window.TRMWO_sermonpack=function(X){
const $=X.$,store=X.store,toast=(...a)=>X.toast(...a),hms=(...a)=>X.hms(...a);
const P={src:"",cands:[],picks:[],busy:false,poll:0,clipIds:[],dir:""};
function css(){if(document.getElementById("packCss"))return;const s=document.createElement("style");s.id="packCss";s.textContent=
"#packCard{position:fixed;right:18px;bottom:18px;z-index:9000;width:min(380px,calc(100vw - 36px));background:var(--panel);border:1px solid var(--gold);border-radius:12px;padding:14px 16px;box-shadow:0 14px 40px #000a}"+
"#packCard b{display:block;font-size:15px;margin-bottom:4px}#packCard .hint{margin:0 0 10px}#packCard .row{display:flex;gap:8px;justify-content:flex-end}"+
"#dlgPack{width:min(680px,calc(100vw - 24px));background:var(--panel);color:var(--fg);border:1px solid var(--line-2);border-radius:12px;padding:16px}#dlgPack::backdrop{background:#000a}"+
"#dlgPack h3{margin:0 0 4px}#dlgPack .pk{display:grid;grid-template-columns:auto 1fr auto;gap:6px 10px;align-items:center;margin:10px 0}"+
"#dlgPack .pk .ic{width:22px;text-align:center}#dlgPack .pk .st{font:600 12px var(--mono,monospace);color:var(--muted)}#dlgPack .pk .st.done{color:#39d98a}#dlgPack .pk .st.failed{color:#ff6b6b}#dlgPack .pk .st.working{color:var(--gold)}"+
"#dlgPack .clip{border:1px solid var(--line-2);border-radius:8px;padding:8px 10px;margin:6px 0;display:grid;grid-template-columns:1fr auto;gap:2px 10px}"+
"#dlgPack .clip .t{font-weight:600}#dlgPack .clip .w{font-size:12px;color:var(--muted)}#dlgPack .clip .q{grid-column:1/-1;font-size:13px;color:var(--soft,#c9d1dc)}";
document.head.appendChild(s);}
const send=(path,body)=>fetch(X.helperHttp()+path,{method:"POST",headers:{"content-type":"application/json","x-trmwo":"clip"},body:JSON.stringify(body||{})}).then(r=>r.json());
/* the card when a recording ends */
function offer(path,dur){if(!path)return;store.set("packWin",{path,t0:Date.now()-dur*1000,t1:Date.now()});if(dur<60||!store.get("packOffer",true))return;css();P.src=path;store.set("packLast",path);
  let c=document.getElementById("packCard");if(c)c.remove();c=document.createElement("div");c.id="packCard";c.setAttribute("role","dialog");c.setAttribute("aria-label","Sermon pack");
  c.innerHTML=`<b>Make the sermon pack?</b><p class="hint">One folder with the full video, an MP3, the transcript, the verses used and 3 short clips, ready to post.</p><div class="row"><button class="btn" type="button" data-x="no">Not now</button><button class="btn primary" type="button" data-x="go">Make the sermon pack</button></div>`;
  document.body.appendChild(c);c.querySelector('[data-x="no"]').onclick=()=>c.remove();c.querySelector('[data-x="go"]').onclick=()=>{c.remove();open(path);};
  setTimeout(()=>{if(c.isConnected)c.remove();},180000);}
addEventListener("trmwo:rec-ended",e=>{const d=e.detail||{};offer(d.path,d.dur||0);});
/* the dialog: what goes in, the three clips (swap any), then progress */
let dlg=null;
function build(){if(dlg)return;css();dlg=document.createElement("dialog");dlg.id="dlgPack";
  dlg.innerHTML=`<h3>Sermon pack</h3><div class="hint" id="pkSrc"></div>
  <div class="pk" id="pkList"></div>
  <b class="sub">YouTube thumbnail</b><div id="pkThumb"></div>
  <b class="sub">Short clips (vertical, with captions)</b><div class="hint" id="pkClipHint">Picked from the strongest moments. Press Swap to choose another moment instead.</div><div id="pkClips"></div>
  <div class="line" style="justify-content:flex-end;gap:8px;margin-top:10px"><button class="btn" id="pkOpen" type="button" hidden>Open the folder</button><button class="btn" id="pkClose" type="button">Close</button><button class="btn primary" id="pkGo" type="button">Make the pack</button></div>`;
  document.body.appendChild(dlg);
  $("#pkClose").onclick=()=>dlg.close();$("#pkGo").onclick=make;
  $("#pkOpen").onclick=()=>fetch(X.helperHttp()+"/open-folder",{method:"POST",headers:{"content-type":"application/json","x-trmwo":"transcript"},body:JSON.stringify({folder:P.dir})}).catch(()=>{});
  dlg.addEventListener("close",()=>{if(!P.busy){clearInterval(P.poll);P.poll=0;}});}
const ROWS=[["video","🎬","Full video"],["mp3","🎧","Sound only (MP3, even loudness for podcasts)"],["text","📝","Transcript and the verses used"],["thumb","🖼","YouTube thumbnail (1280 × 720)"],["clips","📱","3 short clips"]];
function listUi(st){const L=$("#pkList");L.innerHTML="";
  for(const [k,ic,t] of ROWS){const s=st&&st[k]||{s:"ready"},a=document.createElement("span"),b=document.createElement("span"),c=document.createElement("span");
    a.className="ic";a.textContent=ic;b.textContent=(k==="clips"?(P.picks.length===1?"1 short clip":P.picks.length+" short clips"):t)+(s.note?" · "+s.note:"");c.className="st "+s.s;c.textContent={ready:"",waiting:"waiting",working:"making…",done:"done",failed:"failed",none:"none"}[s.s]??s.s;if(s.err)c.title=s.err;L.append(a,b,c);}}
function clipsUi(){const box=$("#pkClips");box.innerHTML="";
  if(!P.picks.length){box.innerHTML='<div class="hint">No strong moments were found in this recording (it may have no transcript or sound history). The pack is made without clips.</div>';return;}
  P.picks.forEach((c,i)=>{const el=document.createElement("div");el.className="clip";
    const t=document.createElement("div"),sw=document.createElement("button"),w=document.createElement("div"),q=document.createElement("div");
    t.className="t";t.textContent=`Clip ${i+1}: ${hms(c.s)} – ${hms(c.e)} (${Math.round(c.e-c.s)} s)`;
    sw.className="btn sm";sw.type="button";sw.textContent="Swap";sw.disabled=P.busy||P.cands.length<=P.picks.length;sw.onclick=()=>swap(i);
    w.className="w";w.textContent="Score "+c.score+" · "+(X.smWhy?X.smWhy(c):"");q.className="q";q.textContent=c.text?"“"+c.text+"…”":"";
    el.append(t,sw,w,q);box.appendChild(el);});}
function swap(i){const used=new Set(P.picks.map(c=>c.id)),start=P.cands.findIndex(c=>c.id===P.picks[i].id);
  for(let n=1;n<=P.cands.length;n++){const c=P.cands[(start+n)%P.cands.length];if(!used.has(c.id)&&!P.picks.some(p=>Math.min(p.e,c.e)-Math.max(p.s,c.s)>0)){P.picks[i]=c;break;}}clipsUi();}
function open(path){build();P.src=path||P.src||store.get("packLast","");P.busy=false;P.dir="";P.clipIds=[];
  if(!P.src){toast("Make a recording with the built-in recorder first. The sermon pack is made from it.",5000);return;}
  $("#pkSrc").textContent="From: "+P.src.split(/[\\/]/).pop()+" · saved in a folder beside the recording";
  let cands=[];try{cands=(X.smBuild()||[]).slice();}catch{}P.cands=cands;P.picks=[];
  for(const c of cands){if(P.picks.length>=3)break;if(!P.picks.some(p=>Math.min(p.e,c.e)-Math.max(p.s,c.s)>0))P.picks.push(c);}
  try{X.thumb().mount($("#pkThumb"),P.src);}catch{$("#pkThumb").textContent="";}P.thumb=null;
  listUi(null);clipsUi();$("#pkGo").hidden=false;$("#pkGo").disabled=false;$("#pkOpen").hidden=true;$("#pkClose").textContent="Close";dlg.showModal();}
/* make it: the helper builds the folder; the clips are queued as ordinary clip jobs that go into the pack's Clips folder */
async function make(){if(P.busy)return;P.busy=true;$("#pkGo").disabled=true;clipsUi();
  const W=store.get("packWin",{}),inWin=l=>W.path!==P.src||(l.t>=W.t0-5000&&l.t<=W.t1+5000),TL=((X.TR&&X.TR().lines)||[]).filter(l=>l.k==="verse"&&l.r!=null&&inWin(l)),HL=X.HL();   // every verse put on screen while recording, from the transcript
  const verses=(TL.length?TL.map(l=>({t:l.r,text:l.x})):HL.moments.filter(m=>m.kind==="verse"&&(!m.src||m.src===P.src)).map(m=>({t:m.t,text:m.text}))).sort((a,b)=>a.t-b.t).map(v=>({at:hms(v.t),text:v.text}));
  let txt="",srt="";try{if((X.TR().lines||[]).length){txt=X.trText();srt=X.trSrt();}}catch{}   // no transcript yet: the pack is made without one
  let j;try{j=await send("/pack",{src:P.src,txt,srt,verses});}catch{j={error:"The sermon pack needs the app's helper (the installed app)."};}
  if(j.error){toast(j.error,7000);P.busy=false;$("#pkGo").disabled=false;clipsUi();return;}
  P.dir=j.dir;
  // the thumbnail: the picture chosen in the dialog (or the best one), saved into the pack
  P.thumb={s:"working"};(async()=>{const th=X.thumb();for(let i=0;i<90&&!th.ready();i++)await new Promise(r=>setTimeout(r,1000));
    const r=th.ready()?await th.save():{error:"no picture could be taken from the recording"};P.thumb=r.error?{s:"failed",err:r.error}:{s:"done"};})();
  for(const [i,c] of P.picks.entries()){const words=String(c.text||"").replace(/[^\w ']+/g," ").trim().split(/\s+/).slice(0,5).join(" ");
    try{const r=await send("/clip",{src:P.src,start:c.s,dur:Math.max(5,Math.round(c.e-c.s)),name:`Clip ${i+1} - ${words||hms(c.s).replace(/:/g,"-")}`,vertical:true,captions:true,style:X.capStyle(),caps:X.hlCaps(c.s,c.e),pack:true});
      if(r&&r.id)P.clipIds.push(r.id);}catch{}}
  clearInterval(P.poll);P.poll=setInterval(poll,1500);poll();}
async function poll(){
  let ps=null,cs=null;try{ps=(await (await fetch(X.helperHttp()+"/pack-state",{cache:"no-store"})).json()).job;}catch{}try{cs=(await (await fetch(X.helperHttp()+"/clips",{cache:"no-store"})).json()).jobs||[];}catch{}
  const st={};if(ps)for(const s of ps.steps)st[s.k]={s:s.s,err:s.err};if(P.thumb)st.thumb=P.thumb;
  const mine=(cs||[]).filter(c=>P.clipIds.includes(c.id)),done=mine.filter(c=>c.state==="ready"||c.state==="done").length,bad=mine.filter(c=>c.state==="failed"||c.state==="cancelled").length;
  st.clips=!P.picks.length?{s:"none"}:{s:done+bad>=P.clipIds.length&&P.clipIds.length?(bad&&!done?"failed":"done"):"working",note:`${done} of ${P.picks.length} made`+(mine.some(c=>c.state==="cutting")?` (making one: ${Math.round(mine.find(c=>c.state==="cutting").pct||0)}%)`:"")+(mine.some(c=>c.state==="waiting")?" (waiting while the computer is busy)":"")};
  if(dlg&&dlg.open)listUi(st);
  const allDone=ps&&ps.state!=="working"&&(st.clips.s!=="working")&&!(P.thumb&&P.thumb.s==="working");
  if(allDone){clearInterval(P.poll);P.poll=0;P.busy=false;
    if(dlg&&dlg.open){$("#pkGo").hidden=true;$("#pkOpen").hidden=false;$("#pkClose").textContent="Done";}
    toast(ps.state==="done"&&st.clips.s!=="failed"?"The sermon pack is ready: "+P.dir:"The sermon pack is made, but some parts failed. Open it from Find → Sermon pack to see which.",8000);}}
return {open,offer,P};
};
