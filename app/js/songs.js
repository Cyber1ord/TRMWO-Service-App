/* TRMWO Service App: the song lyrics library
 * Loaded before the app (see index.html). The app calls TRMWO_songs() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_songs=function(X){
const store=X.store;
const $=X.$,now=(...a)=>X.now(...a),toast=(...a)=>X.toast(...a),setTxt=(...a)=>X.setTxt(...a),openEditor=(...a)=>X.openEditor(...a),$$=(...a)=>X.$$(...a),folLyRender=(...a)=>X.folLyRender(...a);
/* ---------- song lyrics library ---------- */
const SECTION_RE=/^\[?\s*(verse|chorus|refrain|bridge|pre[- ]?chorus|tag|intro|outro|ending|vamp)(\s*\d+)?(\s*\(?x\s*\d+\)?)?\s*\]?\s*:?$/i;
function songSlides(text,per){
  const out=[];
  String(text||"").replace(/\r/g,"").split(/\n\s*\n/).forEach(sec=>{
    let lines=sec.split("\n").map(l=>l.trim()).filter(Boolean);if(!lines.length)return;
    let label="";
    const br=lines[0].match(/^\[(.{1,30})\]$/);
    if(br){label=br[1].trim();lines=lines.slice(1);}
    else if(SECTION_RE.test(lines[0])){label=lines[0].replace(/[\[\]:]/g,"").trim();lines=lines.slice(1);}
    for(let i=0;i<lines.length;i+=per)out.push({label,lines:lines.slice(i,i+per)});
  });
  return out;
}
const SAMPLE_SONGS=[
 {id:"ex-amazing-grace",title:"Amazing Grace",by:"Hymn · John Newton, 1779 (example)",lyrics:`Verse 1
Amazing grace! How sweet the sound
That saved a wretch like me!
I once was lost, but now am found;
Was blind, but now I see.

Verse 2
'Twas grace that taught my heart to fear,
And grace my fears relieved;
How precious did that grace appear
The hour I first believed.

Verse 3
Through many dangers, toils and snares,
I have already come;
'Tis grace hath brought me safe thus far,
And grace will lead me home.

Verse 4
When we've been there ten thousand years,
Bright shining as the sun,
We've no less days to sing God's praise
Than when we'd first begun.`},
 {id:"ex-blessed-assurance",title:"Blessed Assurance",by:"Hymn · Fanny Crosby, 1873 (example)",lyrics:`Verse 1
Blessed assurance, Jesus is mine!
O what a foretaste of glory divine!
Heir of salvation, purchase of God,
Born of His Spirit, washed in His blood.

[Chorus]
This is my story, this is my song,
Praising my Savior all the day long;
This is my story, this is my song,
Praising my Savior all the day long.`}
];

if(!Array.isArray(X.songs())){X.set_songs(SAMPLE_SONGS.map(s=>({...s,updated:Date.now()})));store.set("songs",X.songs());}
const LY={song:null,slides:[],idx:0,changed:-1e9};

const saveSongs=()=>store.set("songs",X.songs());
const per=()=>+$("#lyLines").value||2;
/* ---------- set list: several songs in the order they will be sung ---------- */
let SET=[];try{SET=(store.get("lySet",[])||[]).filter(x=>typeof x==="string");}catch{}
const saveSet=()=>store.set("lySet",SET);
const inSet=id=>SET.includes(id);
function setNext(){const i=LY.song?SET.indexOf(LY.song.id):-1;if(i<0)return null;for(let k=i+1;k<SET.length;k++)if(X.songs().some(s=>s.id===SET[k]))return SET[k];return null;}
function setToggle(id){const i=SET.indexOf(id);if(i<0)SET.push(id);else SET.splice(i,1);saveSet();renderSet();renderLyrics();}
function setMove(i,d){const j=i+d;if(j<0||j>=SET.length)return;[SET[i],SET[j]]=[SET[j],SET[i]];saveSet();renderSet();}
function renderSet(){
  const box=$("#lySetList");if(!box)return;
  const songs=X.songs();SET=SET.filter(id=>songs.some(s=>s.id===id));
  const cur=LY.song?SET.indexOf(LY.song.id):-1;
  box.textContent="";const hd=$("#lySetCount");if(hd)hd.textContent=SET.length?"("+SET.length+")":"";
  if(!SET.length){const h=document.createElement("div");h.className="lysetempty";h.textContent="Empty. In Lyrics, press + Set list on each song.";box.appendChild(h);return;}
  let nowEl=null;
  SET.forEach((id,i)=>{const s=songs.find(x=>x.id===id);const r=document.createElement("div");r.className="lyset"+(i===cur?" now":"")+(cur>=0&&i<cur?" done":"");
    const n=document.createElement("span");n.className="n";n.textContent=i+1;const t=document.createElement("button");t.type="button";t.className="t";t.title="Load this song";
    t.textContent=s.title;if(i===cur){const b=document.createElement("em");b.textContent="NOW";t.appendChild(b);nowEl=r;}
    t.onclick=()=>loadSong(id,{quiet:true});
    r.append(n,t);
    [["▲",-1,"Move up"],["▼",1,"Move down"],["✕",0,"Remove from set list"]].forEach(([c,d,ti])=>{const b=document.createElement("button");b.type="button";b.className="x";b.textContent=c;b.title=ti;b.setAttribute("aria-label",ti);
      b.onclick=e=>{e.stopPropagation();if(d)setMove(i,d);else setToggle(id);};r.appendChild(b);});
    box.appendChild(r);});
  if(nowEl){const top=nowEl.offsetTop-box.offsetTop-4;if(Math.abs(box.scrollTop-top)>6)box.scrollTop=top;}
}
function loadSong(id,{quiet=false}={}){
  const s=X.songs().find(x=>x.id===id);if(!s)return;
  LY.song=s;LY.slides=songSlides(s.lyrics,per());LY.idx=0;LY.changed=now();store.set("lyCur",id);
  renderLyrics();renderSet();if(!quiet)toast(`“${s.title}” is loaded. Press Lyrics (Y) to put it on screen.`,2600);
}
function stepLyric(d){if(d>0&&LY.song&&LY.idx>=LY.slides.length-1){const nx=setNext();if(nx){loadSong(nx,{quiet:true});return;}}if(!LY.slides.length)return;const i=Math.max(0,Math.min(LY.slides.length-1,LY.idx+d));if(i!==LY.idx){LY.idx=i;LY.changed=now();renderLyricsLive();}}
function gotoLyric(i){LY.idx=i;LY.changed=now();renderLyricsLive();}
$("#lyPrev").onclick=()=>stepLyric(-1);$("#lyNext").onclick=()=>stepLyric(1);
$("#lyLines").addEventListener("change",()=>{
  if(!LY.song)return;const oldPer=LY.slides[0]?.lines?.length||per();const startLine=LY.idx*oldPer;
  LY.slides=songSlides(LY.song.lyrics,per());LY.idx=Math.min(LY.slides.length-1,Math.floor(startLine/per()));renderLyrics();
});
function songMatches(s,q){if(!q)return 1;q=q.toLowerCase();if(s.title.toLowerCase().includes(q))return 3;if((s.by||"").toLowerCase().includes(q))return 2;return s.lyrics.toLowerCase().includes(q)?1:0;}
function renderLyrics(){
  const q=$("#lySearch").value.trim();const box=$("#lyList");box.innerHTML="";setTxt($("#lySongCount"),X.songs().length?"("+X.songs().length+")":"");
  const list=X.songs().map(s=>[s,songMatches(s,q)]).filter(([,m])=>m).sort((a,b)=>b[1]-a[1]||a[0].title.localeCompare(b[0].title));
  if(!X.songs().length)box.innerHTML='<div class="hint">No songs saved yet. Press + New song to add the first one.</div>';
  else if(!list.length)box.innerHTML=`<div class="hint">No song matches “${q.replace(/[<&]/g,"")}”.</div>`;
  list.forEach(([s])=>{
    const el=document.createElement("div");el.className="song"+(LY.song&&LY.song.id===s.id?" cur":"");
    const first=(s.lyrics.split("\n").find(l=>l.trim()&&!SECTION_RE.test(l.trim())&&!/^\[.*\]$/.test(l.trim()))||"").trim();
    el.innerHTML='<span class="st"></span><span class="sb"></span><span class="b"><button class="btn sm primary" data-a="load"></button><button class="btn sm" data-a="set"></button><button class="btn sm" data-a="edit">Edit</button></span>';
    el.querySelector(".st").textContent=s.title;el.querySelector(".sb").textContent=(s.by?s.by+" · ":"")+first;
    const lb=el.querySelector('[data-a="load"]');const isCur=LY.song&&LY.song.id===s.id;lb.textContent=isCur?"Loaded":"Load";if(isCur)lb.classList.remove("primary");
    const sb=el.querySelector('[data-a="set"]');sb.textContent=inSet(s.id)?"✓ In set list":"+ Set list";sb.onclick=()=>setToggle(s.id);
    lb.onclick=()=>{loadSong(s.id);window._lyTab&&window._lyTab(1);};el.querySelector('[data-a="edit"]').onclick=()=>openEditor(s);
    box.appendChild(el);
  });
  // loaded song + slides
  const cur=$("#lyCurrent"),sl=$("#lySlides");sl.innerHTML="";
  if(!LY.song){cur.textContent="No song loaded. Pick one from the list above.";$("#lyCount").textContent="";}
  else{
    cur.innerHTML="<b></b> <span class='hint'></span>";cur.querySelector("b").textContent=LY.song.title;cur.querySelector(".hint").textContent=LY.song.by?"· "+LY.song.by:"";
    LY.slides.forEach((x,i)=>{
      const b=document.createElement("button");b.type="button";b.className="slide";b.dataset.i=i;
      b.innerHTML='<span class="n"></span><span><span class="lb"></span><span class="tx"></span></span>';
      b.querySelector(".n").textContent=String(i+1).padStart(2,"0");b.querySelector(".lb").textContent=x.label&&(i===0||LY.slides[i-1].label!==x.label)?x.label:"";
      b.querySelector(".tx").textContent=x.lines.join("\n");b.onclick=()=>gotoLyric(i);sl.appendChild(b);
    });
  }
  renderLyricsLive();renderSet();
}
/* the preview panel above the lyrics search: every part of the loaded song, current one highlighted, click to go there */
function lyPanelRender(){
  const box=$("#lyPL");if(!box)return;
  $("#lyPT").textContent=LY.song?LY.song.title:"No song loaded";
  $("#lyPS").textContent=LY.song?(LY.slides.length?`${LY.idx+1} / ${LY.slides.length}`:"no words"):"Open Lyrics to pick a song";
  if(!LY.song||!LY.slides.length){box._sl=null;box.innerHTML='<div class="lyempty">'+(LY.song?"This song has no words yet.":"Pick a song with the search box, or open Lyrics.")+'</div>';return;}
  if(box._sl!==LY.slides||box._n!==LY.slides.length||box._id!==LY.song.id){
    box._sl=LY.slides;box._n=LY.slides.length;box._id=LY.song.id;box.textContent="";
    LY.slides.forEach((x,i)=>{const b=document.createElement("button");b.type="button";b.className="lyb";b.dataset.i=i;
      const lb=x.label&&(i===0||LY.slides[i-1].label!==x.label)?x.label:"";if(lb){const e=document.createElement("span");e.className="lbl";e.textContent=lb;b.appendChild(e);}
      x.lines.forEach(ln=>{const d=document.createElement("span");d.className="lyl";d.textContent=ln;b.appendChild(d);});
      b.onclick=()=>gotoLyric(i);box.appendChild(b);});
  }
  let cur=null;const fol=X.FOL&&X.FOL();
  box.querySelectorAll(".lyb").forEach(b=>{const i=+b.dataset.i,on=i===LY.idx;
    b.classList.toggle("cur",on);b.classList.toggle("nx",i===LY.idx+1);b.classList.toggle("sung",!!(fol&&fol.on&&i<LY.idx));
    if(on){cur=b;const done=fol&&fol.on?(fol.lyDone||0):-1;b.querySelectorAll(".lyl").forEach((l,k)=>{l.classList.toggle("fr",k<done);l.classList.toggle("fn",k===done);});}
    else b.querySelectorAll(".lyl").forEach(l=>l.classList.remove("fr","fn"));});
  if(cur){const top=cur.offsetTop-box.offsetTop-6;if(Math.abs(box.scrollTop-top)>8)box.scrollTop=top;}
}
function renderLyricsLive(){
  const n=LY.slides.length;$("#lyPos").textContent=n?`${LY.idx+1}/${n}`:"–";$("#lyCount").textContent=n?`${n} slides`:"";
  const now_=$("#lyNow");
  if(!LY.song){now_.innerHTML="<b>No song loaded</b><span>Open Lyrics to pick or add a song</span>";}
  else{const c=LY.slides[LY.idx],nx=LY.slides[LY.idx+1];
    now_.innerHTML="<b></b><span></span><span class='nx'></span>";
    now_.querySelector("b").textContent=LY.song.title+(c?.label?" · "+c.label:"");
    now_.querySelector("span").textContent=c?c.lines.join("\n"):"";
    now_.querySelector(".nx").textContent=nx?"Next: "+nx.lines[0]:"End of song";}
  lyPanelRender();
  $$("#lySlides .slide").forEach(b=>{const on=+b.dataset.i===LY.idx;b.classList.toggle("cur",on);if(on&&!$("#drawer").hidden)b.scrollIntoView({block:"nearest"});});
  try{X.FOL()&&folLyRender();}catch{}
}
renderSet();
return {renderSet,setToggle,lyPanelRender,SECTION_RE,songSlides,LY,saveSongs,per,loadSong,stepLyric,gotoLyric,songMatches,renderLyrics};
};
