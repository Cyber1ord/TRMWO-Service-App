/* Revival Studio: Features (System → Features)
 * Loaded before the app (see index.html). The app calls TRMWO_features() once and hands over what this part borrows from the rest of the app (X).
 * Each church turns on only what it uses. A feature that is switched off leaves the menus and panels, and the work it does in the background
 * stops (listening, the speaker finder, the service timer…), so the computer has more to give the stream. Its settings are kept: switching it
 * on again brings everything back as it was. The streaming core (inputs, mixing, overlays, sound, Go live, recording) is always on.
 * Other parts ask window.TRMWO_FT.on("id") before doing background work. */
window.TRMWO_features=function(X){
const $=X.$,store=X.store,toast=(...a)=>X.toast(...a);
const F=[
  {id:"bible",n:"Bible and verses",d:"The Bible panel on the right: verse search, the queue and the verse controls.",
    save:"Frees the right-hand panel. With it off, listening is off too.",hide:[".app>.col:last-child","#rail [data-open=bible]"]},
  {id:"listen",n:"Listening",needs:"bible",d:"Hears the preacher and finds the verse, follows the singer in the lyrics, and writes the live transcript and captions.",
    save:"The biggest saving: listening uses the microphone and speech recognition (Whisper uses the processor or graphics card) the whole service.",
    hide:["#btnListen","#lang","#lAdvLab","#lAdv","#trLine","label:has(>#lyFollow)"]},
  {id:"lyrics",n:"Lyrics and hymns",d:"Songs, set lists and lyrics on screen.",save:"A simpler screen: the Lyrics menu and the lyrics card go.",hide:["#rail [data-open=lyrics]","#ocLy"]},
  {id:"timer",n:"Service timer and stage screen",d:"The order of service with times, the timer on screen and the stage screen.",save:"The timer and the stage screen stop being drawn.",
    hide:["#rail [data-open=timer]","#btnTmO",".tmtrack"]},
  {id:"slides",n:"Presets and slides",d:"Animated scenes, countdowns and the church slides (welcome, giving, small groups…).",save:"A simpler screen.",hide:["#rail [data-open=presets]"]},
  {id:"designer",n:"Overlay designer",d:"Drawing your own overlays with text, boxes and pictures.",save:"A simpler screen.",hide:["#btnDesigner"]},
  {id:"quotes",n:"Quotes",d:"Saved sayings you put on screen beside the camera.",save:"A simpler screen.",hide:["#btnQuotes","#qkQuote"]},
  {id:"virality",n:"Virality",d:"Shorts from your recording, and finding the strong moments while you record.",
    save:"Stops the speaker finder and the moment scoring that run while recording, and its start-up preparation.",hide:["#btnVr","#smBtn"]},
  {id:"remote",n:"Phone remote and phone cameras",d:"Running the app from a phone, and phones used as cameras.",save:"Closes the phone connection.",hide:["#rail [data-open=remote]","#rmPill"],
    off:()=>{const e=$("#rmOn");if(e&&e.checked){e.checked=false;e.dispatchEvent(new Event("change",{bubbles:true}));}}},
  {id:"autopilot",n:"Autopilot",d:"Watches the service and writes down what it would do (start listening, show lyrics, switch camera, record, mark).",
    save:"Its sound check every 50 ms stops (very small).",hide:["#btnAp","#apPill"]},
  {id:"outputs",n:"Projector and extra screens",d:"Sending the verses, lyrics or program to a projector, a stage screen or another window.",save:"A simpler screen.",hide:["#rail [data-open=outputs]"]},
];
const BY=Object.fromEntries(F.map(f=>[f.id,f]));
const PRESETS=[
  {id:"all",n:"Everything",on:F.map(f=>f.id)},
  {id:"stream",n:"Streaming only",on:[]},
  {id:"bible",n:"Streaming + Bible and listening",on:["bible","listen"]},
  {id:"hymns",n:"Streaming + Hymns",on:["lyrics"]},
  {id:"timer",n:"Streaming + Timer",on:["timer"]},
];
let ST=Object.assign({},store.get("features",{}));   // id -> false when switched off (anything else is on)
const on=id=>ST[id]!==false&&(!BY[id]||!BY[id].needs||on(BY[id].needs));
const css=document.createElement("style");css.id="ftCss";document.head.appendChild(css);
function apply(){
  const off=F.filter(f=>!on(f.id)),rules=[];
  for(const f of off)rules.push(f.hide.join(",")+"{display:none!important}");
  if(!on("bible"))rules.push("body:not(.lay-studio) .app{grid-template-columns:minmax(0,1fr)!important}","body.lay-studio .app{grid-template-columns:var(--srcw,264px) minmax(0,1fr)!important}");
  css.textContent=rules.join("\n");
  // menu items of switched-off features are marked, so Find leaves them out; a menu group left empty is hidden too
  document.querySelectorAll(".ftOff").forEach(e=>e.classList.remove("ftOff"));
  for(const f of off)for(const s of f.hide){try{document.querySelectorAll(s).forEach(e=>e.classList.add("ftOff"));}catch{}}
  const rail=$("#rail");
  document.querySelectorAll("#grail [data-gid]").forEach(g=>{
    const bs=[...rail.querySelectorAll("button[data-grp]")].filter(b=>b.dataset.grp.split(" ").includes(g.dataset.gid));
    const empty=bs.length&&bs.every(b=>b.classList.contains("ftOff"));g.classList.toggle("ftOff",empty);g.style.display=empty?"none":"";});
  document.body.dataset.features=F.map(f=>(on(f.id)?"+":"-")+f.id).join(" ");
}
function set(id,val,quiet){
  const was=on(id);ST[id]=val?true:false;store.set("features",ST);apply();
  // what stops when a feature goes off (its settings stay as they are)
  for(const f of F)if(!on(f.id)){
    if(f.id==="listen"&&X.listenOn())X.stopListening();
    if(f.off&&(f.id===id||BY[id]&&f.needs===id))f.off();
  }
  if(val&&f0(id).needs&&!on(f0(id).needs)){ST[f0(id).needs]=true;store.set("features",ST);apply();}   // listening needs the Bible panel
  if(!quiet&&was!==on(id))toast(f0(id).n+(on(id)?" is on again.":" is switched off. Nothing is lost: switch it on again in System → Features."),4000);
  ui();
}
const f0=id=>BY[id]||{n:id};
function preset(p){
  for(const f of F)ST[f.id]=p.on.includes(f.id);store.set("features",ST);apply();
  for(const f of F)if(!on(f.id)){if(f.id==="listen"&&X.listenOn())X.stopListening();if(f.off)f.off();}
  toast(p.n+": "+(p.on.length===F.length?"every feature is on.":p.on.length?"only "+p.on.map(i=>BY[i].n.toLowerCase()).join(" and ")+" besides streaming.":"cameras, mixing, overlays, sound and going live."),4500);
  ui();
}
/* ---------- the window ---------- */
const dlg=document.createElement("dialog");dlg.id="dlgFt";dlg.style.width="min(640px,calc(100vw - 32px))";
dlg.innerHTML=`<div class="ph">Features <span class="spacer"></span><button class="btn sm" type="button" id="ftClose">Done</button></div>
<div class="pb"><div class="hint" style="margin-bottom:8px">Turn on only what this church uses. A feature that is off leaves the menus and stops its background work, so the computer has more for the stream. Its settings are kept. Streaming (cameras, mixing, overlays, sound, going live and recording) is always on.</div>
<div class="sub">Quick setups</div><div class="btchips" id="ftPresets"></div>
<div class="sub" style="margin-top:12px">Features</div><div id="ftList" class="ftlist"></div></div>`;
document.body.appendChild(dlg);
const st=document.createElement("style");st.textContent=`.ftlist{display:flex;flex-direction:column;gap:6px;margin-top:6px}
.ftrow{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;align-items:start;padding:9px 11px;border:1px solid var(--line-2);border-radius:9px;background:var(--panel-2);cursor:pointer}
.ftrow.on{border-color:color-mix(in srgb,var(--gold) 60%,var(--line-2))}.ftrow.dep{margin-left:26px}
.ftrow input{margin-top:3px;width:17px;height:17px;accent-color:var(--gold)}.ftrow b{font-weight:600}.ftrow .ftd{grid-column:2;color:var(--muted);font-size:12.5px;line-height:1.35}
.ftrow .fts{grid-column:2;font-size:12px;color:var(--gold)}.ftrow.dis{opacity:.55}`;document.head.appendChild(st);
function ui(){
  const pr=$("#ftPresets"),cur=F.filter(f=>on(f.id)).map(f=>f.id).sort().join(",");
  pr.innerHTML="";for(const p of PRESETS){const b=document.createElement("button");b.type="button";b.textContent=p.n;b.dataset.preset=p.id;
    b.setAttribute("aria-pressed",String(p.on.slice().sort().join(",")===cur));b.onclick=()=>preset(p);pr.appendChild(b);}
  const L=$("#ftList");L.innerHTML="";
  for(const f of F){const r=document.createElement("label"),dis=f.needs&&!on(f.needs);r.className="ftrow"+(on(f.id)?" on":"")+(f.needs?" dep":"")+(dis?" dis":"");r.dataset.ft=f.id;
    r.innerHTML=`<input type="checkbox"${on(f.id)?" checked":""}${dis?" disabled":""}><b></b><span class="ftd"></span><span class="fts"></span>`;
    r.querySelector("b").textContent=f.n;r.querySelector(".ftd").textContent=f.d+(dis?" (needs "+BY[f.needs].n+")":"");r.querySelector(".fts").textContent=(on(f.id)?"When off: ":"Off: ")+f.save;
    r.querySelector("input").onchange=e=>set(f.id,e.target.checked);L.appendChild(r);}
}
$("#ftClose").onclick=()=>dlg.close();
function open(){ui();if(!dlg.open)dlg.showModal();}
apply();
const api={on,set,open,apply,list:()=>F.map(f=>({id:f.id,name:f.n,on:on(f.id)})),presets:PRESETS};
window.TRMWO_FT=api;return api;
};
