/* TRMWO Service App: related verses
 * Loaded before the app (see index.html). The app calls TRMWO_related() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_related=function(X){
const store=X.store,S=X.S,idb=X.idb;
const $=X.$,$$=(...a)=>X.$$(...a),refRow=(...a)=>X.refRow(...a),refreshTrans=(...a)=>X.refreshTrans(...a),useBooks=(...a)=>X.useBooks(...a),toast=(...a)=>X.toast(...a);
/* ---------- related verses (cross-references) and the whole chapter ---------- */
// data/xrefs.json: cross-references from OpenBible.info (CC BY), most-voted first; data/kjv.json: the KJV text
const REL={tab:store.get("relTab","xref"),xr:null,xrLoading:null,xrFailed:false,key:""};
function relTarget(){if(S.live&&S.live.quote)return null;if(S.live)return {bi:S.live.bi,c:S.live.c,vs:S.live.vs,ve:S.live.ve};const d=X.detected().find(x=>x.kind!=="story"&&x.kind!=="topic");return d?{bi:d.bi,c:d.c,vs:d.vs||1,ve:d.ve||d.vs||1}:null;}
function loadXrefs(){
  if(REL.xr||REL.xrFailed)return Promise.resolve(REL.xr);
  if(!REL.xrLoading)REL.xrLoading=fetch("data/xrefs.json").then(r=>{if(!r.ok)throw new Error(r.status);return r.json();}).then(j=>{REL.xr=j;return j;}).catch(()=>{REL.xrFailed=true;return null;});
  return REL.xrLoading;
}
function parseX(x){const m=/^(\d+)\.(\d+)\.(\d+)(?:-(\d+))?$/.exec(x);return m?{bi:+m[1],c:+m[2],vs:+m[3],ve:m[4]?+m[4]:+m[3]}:null;}
let relT=0;function renderRelatedSoon(){return;}   // the Related verses / Whole chapter panel was removed from the screen
async function renderRelated(){
  const box=$("#relList");if(!box)return;const t=relTarget();
  $$(".reltabs [data-rel]").forEach(b=>b.setAttribute("aria-selected",String(b.dataset.rel===REL.tab)));
  if(!t){$("#relFor").textContent="";box.innerHTML='<div class="hint">When a verse is heard, quoted or shown, related verses and its chapter appear here.</div>';REL.key="";return;}
  if(REL.cleared===`${t.bi}:${t.c}:${t.vs}:${t.ve}`){$("#relFor").textContent="";box.innerHTML='<div class="hint">Cleared. Related verses come back with the next verse.</div>';REL.key="";return;}
  const key=REL.tab+":"+t.bi+":"+t.c+":"+t.vs+":"+t.ve+":"+(Bible.code||"")+":"+(S.live?S.live.vs:"");
  if(key===REL.key)return;REL.key=key;
  if(REL.tab==="chapter"){
    $("#relFor").textContent=`${Bible.label(t.bi,t.c)} · ${Bible.name||"Bible"}`;
    const n=Bible.verses(t.bi,t.c);box.innerHTML="";
    if(!n){box.innerHTML='<div class="hint">Download the Bible (Bible panel) to see the whole chapter.</div>';return;}
    const frag=document.createDocumentFragment();let cur=null;
    for(let v=1;v<=n;v++){const el=refRow({bi:t.bi,c:t.c,vs:v,ve:v});if(v>=t.vs&&v<=t.ve){el.classList.add("cur");cur=cur||el;}frag.appendChild(el);}
    box.appendChild(frag);if(cur)box.scrollTop=Math.max(0,cur.offsetTop-box.offsetTop-40);
    return;
  }
  $("#relFor").textContent="Related to "+Bible.label(t.bi,t.c,t.vs,t.ve);
  box.innerHTML='<div class="hint">Looking up related verses…</div>';
  const xr=await loadXrefs();if(REL.key!==key)return;
  if(!xr){box.innerHTML='<div class="hint">Related verses come with the installed app and the full browser download (data folder).</div>';return;}
  const seenX=new Set(),list=[];
  for(let v=t.vs;v<=t.ve&&list.length<20;v++)for(const x of xr[`${t.bi}.${t.c}.${v}`]||[]){if(!seenX.has(x)){seenX.add(x);const r=parseX(x);if(r)list.push(r);}}
  box.innerHTML="";
  if(!list.length){box.innerHTML='<div class="hint">No related verses listed for this verse.</div>';return;}
  list.slice(0,20).forEach(r=>box.appendChild(refRow(r)));
}
$("#relClear").onclick=()=>{const t=relTarget();REL.cleared=t?`${t.bi}:${t.c}:${t.vs}:${t.ve}`:"";REL.key="";renderRelated();};
$$(".reltabs [data-rel]").forEach(b=>b.onclick=()=>{REL.tab=b.dataset.rel;store.set("relTab",REL.tab);REL.key="";renderRelated();});
// the full KJV ships with the app: use it straight away when no Bible has been downloaded yet
async function useBundledKjv(){
  if(Bible.code||location.protocol==="file:")return false;
  try{const r=await fetch("data/kjv.json");if(!r.ok)return false;
    const books=toBookArray(JSON.parse((await r.text()).replace(/^﻿/,"")));
    await idb.put("kjv",JSON.stringify(books)).catch(()=>{});await refreshTrans();useBooks("kjv",books,{show:false});
    toast("The King James Bible is ready, also offline.",3000);return true;}catch(e){console.warn("bundled KJV",e);return false;}
}
return {renderRelatedSoon,renderRelated,useBundledKjv};
};
