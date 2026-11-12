/* TRMWO Service App: lyrics from the internet (LRCLIB)
 * Loaded before the app (see index.html). The app calls TRMWO_lyricsonline() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_lyricsonline=function(X){
const store=X.store;
const $=X.$,saveSongs=(...a)=>X.saveSongs(...a),renderLyrics=(...a)=>X.renderLyrics(...a),toast=(...a)=>X.toast(...a),helperHttp=(...a)=>X.helperHttp(...a),songMatch=(...a)=>X.songMatch(...a),askShow=(...a)=>X.askShow(...a);
/* ---------- lyrics online (LRCLIB), through the built-in helper ---------- */
async function lyOnline(q){
  const t=(typeof q==="string"?q:$("#lyOnQ").value).trim(),box=$("#lyOnList");if(!t)return;
  box.innerHTML='<div class="hint">Searching…</div>';
  let res=null,pageEl=null;
  // your own address first (through the helper, so sites that block browsers still work), then LRCLIB
  const tpl=($("#lyUrl").value||"").trim();
  if(tpl){const c=await lyCustom(tpl,t);
    if(c&&c.page){pageEl=document.createElement("div");pageEl.className="item lyonitem";pageEl.innerHTML='<div class="r">Your lyrics site</div><div class="b"><button class="btn sm primary" type="button">Open the page</button><button class="btn sm" type="button">Paste lyrics…</button></div><div class="t"></div>';
      pageEl.querySelector(".t").textContent="That address gives a web page, not a list of songs. Open it, copy the lyrics, then press Paste lyrics.";const [o,pz]=pageEl.querySelectorAll("button");o.onclick=()=>window.open(c.page,"trmwo-lyrics","width=900,height=800");pz.onclick=()=>lyPasteNew(t);}
    else if(Array.isArray(c))res=c;}
  try{const r=await fetch("/lyrics-search?q="+encodeURIComponent(t),{cache:"no-store"});if(r.ok)res=[...(res||[]),...(await r.json())];}catch{}
  if(!res||!res.length){try{const r=await fetch("https://lrclib.net/api/search?q="+encodeURIComponent(t));if(r.ok)res=[...(res||[]),...(await r.json()).map(x=>({title:x.trackName,artist:x.artistName,album:x.albumName,lyrics:x.plainLyrics||""}))];}catch{}}
  if(!res&&!pageEl){box.innerHTML='<div class="hint">Couldn\'t reach the lyrics library. Check the internet connection and try again.</div>';return;}
  res=(res||[]).filter(x=>x.lyrics&&x.lyrics.trim());
  box.innerHTML=res.length||pageEl?"":`<div class="hint">No lyrics found for “${t.replace(/[<&]/g,"")}”. Try fewer words, or add the singer's name.</div>`;
  if(pageEl)box.appendChild(pageEl);
  res.slice(0,12).forEach(x=>{
    const el=document.createElement("div");el.className="item lyonitem";
    el.innerHTML='<div class="r"></div><div class="b"><button class="btn sm" data-a="v">View</button><button class="btn sm primary" data-a="s">Save</button></div><div class="t"></div>';
    el.querySelector(".r").textContent=x.title;el.querySelector(".t").textContent=[x.artist,x.album].filter(Boolean).join(" · ")+" — "+(x.lyrics.split("\n").find(l=>l.trim())||"");
    el.querySelector('[data-a="v"]').onclick=()=>{let pre=el.querySelector("pre");if(pre){pre.remove();return;}pre=document.createElement("pre");pre.textContent=x.lyrics;el.appendChild(pre);};
    el.querySelector('[data-a="s"]').onclick=e=>{
      const id="s"+Date.now().toString(36);
      const lyrics=x.lyrics.replace(/\r/g,"").replace(/\n{3,}/g,"\n\n").trim();
      X.songs().push({id,title:x.title||t,by:x.artist||"",lyrics,updated:Date.now()});saveSongs();renderLyrics();
      e.target.textContent="Saved ✓";e.target.disabled=true;toast(`“${x.title}” is saved on this computer. Press Load to use it.`,3000);
    };
    box.appendChild(el);
  });
}
async function lyCustom(tpl,q){
  for(const base of ["",helperHttp()]){try{const r=await fetch(base+"/lyrics-custom?u="+encodeURIComponent(tpl)+"&q="+encodeURIComponent(q),{cache:"no-store",headers:{"x-trmwo":"lyrics"}});if(r.ok)return await r.json();}catch{}}
  return {page:tpl.replace(/\{(song|q|query)\}/gi,encodeURIComponent(q))};   // no helper: open the page instead
}
function lyPasteNew(title){X.set_lyEditing(null);$("#lyEditor").hidden=false;$("#lyTitle").value=title||"";$("#lyBy").value="";$("#lyText").value="";$("#lyText").focus();toast("Paste the lyrics, then press Save song.",3000);}
const lyUrlEl=$("#lyUrl");lyUrlEl.value=store.get("lyUrl","");lyUrlEl.addEventListener("change",()=>{store.set("lyUrl",lyUrlEl.value.trim());});
$("#lyUrlTest").onclick=async()=>{const tpl=lyUrlEl.value.trim();if(!/^https?:\/\//i.test(tpl)){toast("The address should start with https://",3000);return;}if(!/\{(song|q|query)\}/i.test(tpl)){toast("Put {song} in the address where the song name goes.",3500);return;}
  store.set("lyUrl",tpl);const c=await lyCustom(tpl,"amazing grace");toast(Array.isArray(c)?`It works: ${c.length} result${c.length===1?"":"s"} for “amazing grace”.`:c&&c.page?"That address gives a web page: it will open in a window so you can copy the lyrics.":"Couldn't reach that address.",5000);};
$("#lySuggest").checked=store.get("lySuggest",true);$("#lySuggest").onchange=e=>store.set("lySuggest",e.target.checked);
$("#lyFollow").checked=store.get("lyFollow",true);$("#lyFollow").onchange=e=>store.set("lyFollow",e.target.checked);
$("#lyHeard").onclick=()=>{const heard=X.listen().finals.slice(-4).join(" ").trim();if(!heard){toast("Nothing heard yet. Start listening while the song is sung.",3000);return;}
  const m=songMatch(heard,true);if(m.length){askShow({type:"song",heard,cands:m});toast("Found in your saved songs.",2000);return;}
  const words=heard.split(/\s+/).slice(-14).join(" ");$("#lyOnQ").value=words;lyOnline(words);};
$("#lyOnGo").onclick=lyOnline;$("#lyOnQ").addEventListener("keydown",e=>{if(e.key==="Enter")lyOnline();e.stopPropagation();});
return {lyOnline};
};
