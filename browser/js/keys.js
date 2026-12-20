/* Revival Studio: keyboard shortcuts
 * Loaded before the app (see index.html). The app calls TRMWO_keys() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_keys=function(X){
const audio=X.audio,store=X.store;
const cut=(...a)=>X.cut(...a),auto=(...a)=>X.auto(...a),sfSet=(...a)=>X.sfSet(...a),programAllScreens=(...a)=>X.programAllScreens(...a),nmToggle=(...a)=>X.nmToggle(...a),nmStep=(...a)=>X.nmStep(...a),toggleOv=(...a)=>X.toggleOv(...a),stepPoint=(...a)=>X.stepPoint(...a),$=X.$,pureSet=(...a)=>X.pureSet(...a),clearLive=(...a)=>X.clearLive(...a),takePend=(...a)=>X.takePend(...a),dropPend=(...a)=>X.dropPend(...a),stepVerse=(...a)=>X.stepVerse(...a),stepLyric=(...a)=>X.stepLyric(...a),openOutput=(...a)=>X.openOutput(...a),tmPlay=(...a)=>X.tmPlay(...a),closeDrawer=(...a)=>X.closeDrawer(...a),cutTo=(...a)=>X.cutTo(...a),setPreview=(...a)=>X.setPreview(...a),$$=(...a)=>X.$$(...a),toast=(...a)=>X.toast(...a),saveBlob=(...a)=>X.saveBlob(...a),stamp=(...a)=>X.stamp(...a);
/* ---------- keyboard shortcuts, changeable (Keys in the left menu) ---------- */
const KEY_ACTIONS=[
  ["cut","Cut preview to program","Switching",["Space"],()=>cut()],
  ["auto","Auto transition","Switching",["Enter"],()=>auto()],
  ["sfProgram","Stream: back to the program","Switching",[],()=>sfSet("program")],
  ["allScreens","Program on all other screens (on / off)","Switching",[],()=>programAllScreens()],
  ["nm","Now ministering: show next / hide","Overlays",["L"],()=>nmToggle()],
  ["nmNext","Now ministering: next person","Overlays",["Shift+L"],()=>nmStep(1)],
  ["nmPrev","Now ministering: previous person","Overlays",[],()=>nmStep(-1)],
  ["tp","Topic on / off","Overlays",["O"],()=>toggleOv("tp")],
  ["pt","Points on / off","Overlays",["P"],()=>toggleOv("pt")],
  ["ptNext","Next point","Overlays",["]"],()=>stepPoint(1)],
  ["ptPrev","Previous point","Overlays",["["],()=>stepPoint(-1)],
  ["tk","Ticker on / off","Overlays",["T"],()=>toggleOv("tk")],
  ["xmas","Christmas package: on / off","Overlays",["Shift+X"],()=>window.TRMWO_XM&&window.TRMWO_XM.toggle()],
  ["give","Giving: lower third on / off","Overlays",["Q"],()=>window.TRMWO_GIVE&&window.TRMWO_GIVE.toggle("lower")],
  ["giveFull","Giving: full screen on / off","Overlays",["Shift+Q"],()=>window.TRMWO_GIVE&&window.TRMWO_GIVE.toggle("full")],
  ["loop","Announcements loop on the program","Switching",[],()=>{const l=window.TRMWO_LOOP;if(l)document.getElementById("lpGo")?document.getElementById("lpGo").click():l.open();}],
  ["fadeAll","Fade all overlays out","Overlays",[],()=>$("#btnFadeAll").click()],
  ["pure","Pure sound: all sound effects off / on","Audio",["B"],()=>pureSet(!audio.pure)],
  ["clear","Clear verse from screens","Bible",["Escape"],()=>clearLive()],
  ["pendTake","Show the verse waiting on Preview","Bible",["Shift+Enter"],()=>takePend()],
  ["pendDrop","Drop the verse waiting on Preview","Bible",[],()=>dropPend()],
  ["vNext","Next verse","Bible",["ArrowRight"],()=>stepVerse(1)],
  ["vPrev","Previous verse","Bible",["ArrowLeft"],()=>stepVerse(-1)],
  ["listen","Start / stop listening","Bible",["M"],()=>$("#btnListen").click()],
  ["ly","Lyrics on / off","Lyrics",["Y"],()=>toggleOv("ly")],
  ["lyNext","Next lyric","Lyrics",["ArrowDown"],()=>stepLyric(1)],
  ["lyPrev","Previous lyric","Lyrics",["ArrowUp"],()=>stepLyric(-1)],
  ["goLive","Go live / end the stream","Live & record",[],()=>$("#btnLive").click()],
  ["rec","Start / stop recording","Live & record",[],()=>$("#btnRec").click()],
  ["stage","Open / close the timer on its stage screen","Timer",["K"],()=>openOutput("stage")],
  ["tmPlay","Start / pause the service timer","Timer",["G"],()=>tmPlay()],
  ["setNext","Set list: next song","Lyrics",[],()=>setStepSong(1)],
  ["setPrev","Set list: previous song","Lyrics",[],()=>setStepSong(-1)],
  ["mark","Mark: start / end a section to save","Live & record",[],()=>{const b=$("#secBtn");if(b)b.click();}],
  ["qkQuote","Quick button: Quote","Quick buttons",[],()=>{const b=$("#qkQuote");if(b)b.click();}],
  ["qkVoice","Quick button: Voice command","Quick buttons",[],()=>{const b=$("#qkVoice");if(b)b.click();}],
  ["qkMute","Quick button: Mute","Quick buttons",[],()=>{const b=$("#qkMute");if(b)b.click();}],
  ["gfx1","Graphic 1: show / hide","Graphics",[],()=>chipClick("#gfxChips",0)],
  ["gfx2","Graphic 2: show / hide","Graphics",[],()=>chipClick("#gfxChips",1)],
  ["gfx3","Graphic 3: show / hide","Graphics",[],()=>chipClick("#gfxChips",2)],
  ["gfx4","Graphic 4: show / hide","Graphics",[],()=>chipClick("#gfxChips",3)],
  ["gfx5","Graphic 5: show / hide","Graphics",[],()=>chipClick("#gfxChips",4)],
  ["gfx6","Graphic 6: show / hide","Graphics",[],()=>chipClick("#gfxChips",5)],
  ["gfx7","Graphic 7: show / hide","Graphics",[],()=>chipClick("#gfxChips",6)],
  ["gfx8","Graphic 8: show / hide","Graphics",[],()=>chipClick("#gfxChips",7)],
  ["snd1","Sound 1: play / fade out","Sounds",[],()=>chipClick("#sndChips",0)],
  ["snd2","Sound 2: play / fade out","Sounds",[],()=>chipClick("#sndChips",1)],
  ["snd3","Sound 3: play / fade out","Sounds",[],()=>chipClick("#sndChips",2)],
  ["snd4","Sound 4: play / fade out","Sounds",[],()=>chipClick("#sndChips",3)]
];
// a filled graphic or sound slot is pressed like its button on the dashboard; an empty slot is left alone
function chipClick(sel,i){const b=$(sel+" > :nth-child("+(i+1)+")");if(b&&!b.classList.contains("empty"))b.click();}
function setStepSong(d){const rows=[...document.querySelectorAll("#lySetList .lyset")],cur=rows.findIndex(r=>r.classList.contains("now"));const r=rows[cur<0?(d>0?0:rows.length-1):cur+d];const b=r&&r.querySelector(".t");if(b)b.click();}

const keysOf=id=>{const a=KEY_ACTIONS.find(x=>x[0]===id);return X.KEYMAP()[id]!==undefined?X.KEYMAP()[id]:a?a[3]:[];};
const KEY_NAMES={" ":"Space",ArrowLeft:"←",ArrowRight:"→",ArrowUp:"↑",ArrowDown:"↓",Escape:"Esc"};
const keyLabel=c=>c.split("+").map(p=>KEY_NAMES[p]||p).join("+");
function comboOf(e){
  let k=e.key;if(/^Key[A-Z]$/.test(e.code))k=e.code.slice(3);else if(/^Digit\d$/.test(e.code))k=e.code.slice(5);else if(/^Numpad\d$/.test(e.code))k="Num"+e.code.slice(6);
  else if(k===" ")k="Space";else if(k.length===1)k=k.toUpperCase();
  if(["Shift","Control","Alt","Meta"].includes(k))return "";
  return (e.ctrlKey||e.metaKey?"Ctrl+":"")+(e.altKey?"Alt+":"")+(e.shiftKey&&k.length>1||e.shiftKey&&/^[A-Z0-9]$/.test(k)?"Shift+":"")+k;
}
const RESERVED=new Set(["Ctrl+Shift+E"]);   // Super admin: fixed, never assignable
let keyIndex=new Map();
function keyBuild(){keyIndex=new Map();for(const a of KEY_ACTIONS)for(const c of keysOf(a[0]))if(!RESERVED.has(c))keyIndex.set(c,a);keyLabels();}
// the small key labels on the buttons follow the chosen keys
function keyLabels(){
  for(const [sel,id] of [["#btnCut","cut"],["#btnAuto","auto"],["#btnLT","nm"],["#btnTP","tp"],["#btnPT","pt"],["#btnTK","tk"],["#btnLY","ly"],["#btnClear","clear"]]){
    const b=$(sel);if(!b)continue;let kb=b.querySelector("kbd");const ks=keysOf(id);
    if(!ks.length){kb&&kb.remove();continue;}if(!kb){kb=document.createElement("kbd");b.appendChild(kb);}kb.textContent=keyLabel(ks[0]);}
}
document.addEventListener("keydown",e=>{
  if(KEYS_LISTEN.id){return;}
  if(e.key==="Escape"&&!$("#drawer").hidden&&!e.target.closest("dialog")){e.preventDefault();closeDrawer();return;}   // Esc closes a panel first; it never clears the verse while a panel is open
  if(e.target.closest("input,textarea,select,[contenteditable]")&&e.key!=="Escape")return;
  if(e.target.closest("dialog"))return;
  // inputs 1–9: preview; Shift + number: straight to program (fixed keys)
  if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&/^Digit[1-9]$/.test(e.code)&&!keyIndex.has(comboOf(e))){const inp=X.inputs()[+e.code.slice(5)-1];if(inp){e.preventDefault();e.shiftKey?cutTo(inp.id):setPreview(inp.id);}return;}
  const a=keyIndex.get(comboOf(e));if(!a)return;
  e.preventDefault();try{a[4]();}catch(err){console.warn(err);}
});
/* the shortcuts window */
const KEYS_LISTEN={id:null};let keyCat="All";
function renderKeys(){
  const box=$("#keyList");if(!box)return;const q=$("#keySearch").value.trim().toLowerCase();box.innerHTML="";
  $$("#keyCats button").forEach(b=>b.classList.toggle("cur",b.dataset.c===keyCat));
  let lastCat="";
  for(const a of KEY_ACTIONS){
    const [id,label,cat,def]=a,ks=keysOf(id),changed=X.KEYMAP()[id]!==undefined&&JSON.stringify(X.KEYMAP()[id])!==JSON.stringify(def);
    if(keyCat!=="All"&&cat!==keyCat)continue;if(q&&!(label.toLowerCase().includes(q)||ks.some(k=>keyLabel(k).toLowerCase().includes(q))))continue;
    if(cat!==lastCat){lastCat=cat;const h=document.createElement("div");h.className="fxsec ksec";h.textContent=cat;box.appendChild(h);}
    const r=document.createElement("div");r.className="krow"+(changed?" chg":"")+(KEYS_LISTEN.id===id?" listen":"");
    r.innerHTML='<span class="a"></span><span class="ks"></span>';r.querySelector(".a").textContent=label;
    if(changed){const s=document.createElement("small");s.textContent="changed (default: "+(def.length?def.map(keyLabel).join(", "):"none")+")";r.querySelector(".a").appendChild(s);}
    if(KEYS_LISTEN.id===id){const s=document.createElement("small");s.className="lis";s.textContent="Press the new key… (Esc to cancel)";r.querySelector(".a").appendChild(s);}
    const ksEl=r.querySelector(".ks");
    if(KEYS_LISTEN.id===id)ksEl.innerHTML="<kbd>…</kbd>";else if(!ks.length)ksEl.innerHTML='<span class="off">Off</span>';else ks.forEach(k=>{const kb=document.createElement("kbd");kb.textContent=keyLabel(k);ksEl.appendChild(kb);});
    const mk=(t,fn,cls)=>{const b=document.createElement("button");b.type="button";b.className="btn sm"+(cls?" "+cls:"");b.textContent=t;b.onclick=fn;r.appendChild(b);return b;};
    if(KEYS_LISTEN.id===id)mk("Cancel",()=>{KEYS_LISTEN.id=null;renderKeys();});
    else{if(changed)mk("↺",()=>{delete X.KEYMAP()[id];keySave();},"").title="Back to the default key";
      if(ks.length)mk("Off",()=>{X.KEYMAP()[id]=[];keySave();}).title="No key for this action";
      mk("Change",()=>{KEYS_LISTEN.id=id;$("#keyWarn").hidden=true;renderKeys();});}
    box.appendChild(r);
  }
  if(!box.children.length)box.innerHTML='<div class="hint">Nothing matches.</div>';
}
function keySave(){store.set("keymap",X.KEYMAP());keyBuild();renderKeys();}
document.addEventListener("keydown",e=>{
  if(!KEYS_LISTEN.id)return;e.preventDefault();e.stopPropagation();
  if(e.key==="Escape"){KEYS_LISTEN.id=null;renderKeys();return;}
  const c=comboOf(e);if(!c)return;const id=KEYS_LISTEN.id;
  if(RESERVED.has(c)){$("#keyWarn").hidden=false;$("#keyWarnT").textContent=`${keyLabel(c)} is kept for the Super admin panel and cannot be used for anything else. Choose another key.`;$("#keySwap").hidden=true;return;}
  if(/^(Shift\+)?[1-9]$/.test(c)){$("#keyWarn").hidden=false;$("#keyWarnT").textContent=`${keyLabel(c)} is kept for putting inputs on preview. Choose another key, or add Ctrl or Alt.`;$("#keySwap").hidden=true;return;}
  const other=KEY_ACTIONS.find(a=>a[0]!==id&&keysOf(a[0]).includes(c));
  if(other){$("#keyWarn").hidden=false;$("#keyWarnT").innerHTML="";const t=$("#keyWarnT");t.append(Object.assign(document.createElement("b"),{textContent:keyLabel(c)})," is already used by ",Object.assign(document.createElement("b"),{textContent:other[1]}),".");
    $("#keySwap").hidden=false;$("#keySwap").onclick=()=>{const mine=keysOf(id);X.KEYMAP()[other[0]]=keysOf(other[0]).filter(k=>k!==c).concat(mine.filter(k=>k!==c)).slice(0,2);X.KEYMAP()[id]=[c];KEYS_LISTEN.id=null;$("#keyWarn").hidden=true;keySave();toast(`${keyLabel(c)} now does “${KEY_ACTIONS.find(a=>a[0]===id)[1]}”.`,3000);};return;}
  X.KEYMAP()[id]=[c];KEYS_LISTEN.id=null;$("#keyWarn").hidden=true;keySave();
},true);
$("#btnHelp").onclick=()=>{KEYS_LISTEN.id=null;$("#keyWarn").hidden=true;renderKeys();$("#dlgHelp").showModal();};
$("#dlgHelp").addEventListener("close",()=>{KEYS_LISTEN.id=null;});
$("#keySearch").addEventListener("input",renderKeys);
$$("#keyCats button").forEach(b=>b.onclick=()=>{keyCat=b.dataset.c;renderKeys();});
$("#keyOther").onclick=()=>{$("#keyWarn").hidden=true;};
$("#keyReset").onclick=()=>{const b=$("#keyReset");if(!b.dataset.armed){b.dataset.armed=1;b.textContent="Sure? Click again";setTimeout(()=>{delete b.dataset.armed;b.textContent="Reset all to defaults";},3000);return;}delete b.dataset.armed;b.textContent="Reset all to defaults";X.set_KEYMAP({});keySave();toast("All keys are back to the defaults.",2500);};
$("#keyExport").onclick=()=>saveBlob(new Blob([JSON.stringify({app:"TRMWO Service App",type:"keys",keys:X.KEYMAP()},null,2)],{type:"application/json"}),`trmwo-keys-${stamp()}.json`);
$("#keyImport").onclick=()=>$("#keyFile").click();
$("#keyFile").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;try{const j=JSON.parse(await f.text()),k=j.keys||j;if(typeof k!=="object")throw new Error("not a keys file");
  const ok={};for(const [id,v] of Object.entries(k))if(KEY_ACTIONS.some(a=>a[0]===id)&&Array.isArray(v))ok[id]=v.filter(x=>typeof x==="string").slice(0,2);X.set_KEYMAP(ok);keySave();toast("Keys imported.",2500);}catch(err){toast("Import failed: "+err.message,4000);}};
keyBuild();
return {KEY_ACTIONS};
};
