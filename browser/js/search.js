/* TRMWO Service App: verse search
 * Loaded before the app (see index.html). The app calls TRMWO_search() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_search=function(X){
const store=X.store,S=X.S,XIDX=X.XIDX;
const $=X.$,dispText=(...a)=>X.dispText(...a),showRef=(...a)=>X.showRef(...a),toast=(...a)=>X.toast(...a),renderQueue=(...a)=>X.renderQueue(...a),refRow=(...a)=>X.refRow(...a);
/* ---------- search ---------- */
let searchT;
$("#searchBox").addEventListener("input",()=>{clearTimeout(searchT);searchT=setTimeout(doSearch,180);});
$("#searchBox").addEventListener("keydown",e=>{if(e.key==="Enter"){const first=$("#searchList .btn.primary");first&&first.click();}});
/* a story or a name, with the places in the Bible where it is told */
function storyCard(st){
  const el=document.createElement("div");el.className="item story";
  el.innerHTML='<div class="st"><span class="si" aria-hidden="true">📖</span><b></b><span class="sp"></span></div><div class="slist"></div><div class="sfoot"></div>';
  el.querySelector("b").textContent=st.title;
  if(st.time){const tg=document.createElement("span");tg.className="tag story";tg.textContent="Heard";const tm=document.createElement("span");tm.className="tm";tm.textContent=new Date(st.time).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});el.querySelector(".sp").append(tg,tm);}
  const list=el.querySelector(".slist"),pick=r=>r.whole?{bi:r.bi,c:r.c,vs:1,ve:1}:{bi:r.bi,c:r.c,vs:r.vs,ve:Math.min(r.ve,r.vs+12)};
  // each passage on its own line, under the story: reference, the first words, Show and + Queue
  st.refs.forEach((r,n)=>{
    const row=document.createElement("div");row.className="srow";
    row.innerHTML=`<span class="sbr" aria-hidden="true">${n===st.refs.length-1?"└":"├"}</span><span class="sref"></span><span class="stx"></span><span class="sbt"><button class="btn sm primary" type="button">Show</button><button class="btn sm" type="button">+ Queue</button></span>`;
    row.querySelector(".sref").textContent=r.label;
    let tx="";try{tx=cleanVerse(dispText(r.bi,r.c,r.whole?1:r.vs)||"");}catch{}
    row.querySelector(".stx").textContent=tx?tx:"";row.title=r.label+(tx?": "+tx:"");
    const [sh,qu]=row.querySelectorAll("button");
    sh.title="Show "+r.label+(r.whole?" from verse 1 (Next goes through the chapter)":"");
    sh.onclick=()=>{if(showRef(pick(r)))toast(r.label+(X.pvMode()?" is on Preview.":" is on screen."),1600);};
    qu.title="Add "+r.label+" to the queue";
    qu.onclick=()=>{X.queue().push({bi:r.bi,c:r.c,vs:r.whole?1:r.vs,ve:r.whole?1:r.ve});store.set("queue",X.queue());renderQueue();toast(r.label+" added to the queue.",1500);};
    row.querySelector(".sref").onclick=row.querySelector(".stx").onclick=()=>sh.click();
    list.appendChild(row);
  });
  if(st.refs.length>1){const q=document.createElement("button");q.className="btn sm";q.type="button";q.textContent="+ Queue all";q.onclick=()=>{for(const r of st.refs)X.queue().push({bi:r.bi,c:r.c,vs:r.whole?1:r.vs,ve:r.whole?1:r.ve});store.set("queue",X.queue());renderQueue();toast(`${st.refs.length} passage${st.refs.length>1?"s":""} added to the queue.`,2000);};
    el.querySelector(".sfoot").appendChild(q);}
  return el;
}
/** One search for every box: references, stories, names and words. Returns the verses found (first = best). */
function searchInto(box,q,{jump=false,info=null}={}){
  box.innerHTML="";q=String(q||"").trim();const out=[];const note=t=>{if(info){info.textContent=t;return;}const h=document.createElement("div");h.className="hint";h.textContent=t;box.appendChild(h);};
  if(!q)return out;
  const cur=S.live&&!S.live.quote?S.live:S.last;
  const m=jump&&q.match(/^(?:v(?:erse|s)?\.?\s*)?(\d{1,3})(?:\s*(?:-|to)\s*(\d{1,3}))?$/i);
  if(m&&cur){const vs=+m[1],ve=m[2]?+m[2]:vs,nv=Bible.verses(cur.bi,cur.c);if(nv==null||vs<=nv){note("In "+Bible.label(cur.bi,cur.c));const r={bi:cur.bi,c:cur.c,vs,ve:nv?Math.min(ve,nv):ve};box.appendChild(refRow(r));out.push(r);return out;}}
  const refs=detectRefs(q,{final:true});
  if(refs.length){note("Reference");for(const r of refs){if(!r.vs){r.vs=1;r.ve=1;}const x={bi:r.bi,c:r.c,vs:r.vs,ve:r.ve};box.appendChild(refRow(x));out.push(x);}
    const r=refs[0];if(Bible.loaded()&&r.vs===r.ve&&!jump){const nv=Bible.verses(r.bi,r.c);for(let v=r.vs+1;v<=Math.min(nv,r.vs+8);v++)box.appendChild(refRow({bi:r.bi,c:r.c,vs:v,ve:v}));}
    return out;}
  const stories=findStories(q);
  if(stories.length){if(!info){const h=document.createElement("div");h.className="hint";h.textContent=stories.length>1?"Stories":"Story";box.appendChild(h);}stories.forEach(st=>box.appendChild(storyCard(st)));
    const f=stories[0].refs[0];if(f)out.push(f.whole?{bi:f.bi,c:f.c,vs:1,ve:1}:{bi:f.bi,c:f.c,vs:f.vs,ve:Math.min(f.ve,f.vs+12)});}
  const words=q.split(/\s+/);
  if(words.length===1&&Bible.loaded()){const w=whereMentioned(q);if(w){box.appendChild(storyCard({title:`${w.word}: in ${w.total} verse${w.total>1?"s":""} (most in these chapters)`,refs:w.refs.map(r=>({...r,whole:false,label:r.label}))}));if(!out.length)out.push({bi:w.refs[0].bi,c:w.refs[0].c,vs:w.refs[0].vs,ve:w.refs[0].vs});}}
  if(words.length>=2&&Bible.loaded()&&Index.ready){let res=Index.search(q,stories.length?6:12);
    // modern wording ("love is patient") is found through the built-in modern versions too
    const seenR=new Set(res.map(r=>r.join(":")));for(const [,ix] of XIDX){if(!ix.ready)continue;for(const r of ix.search(q,4)){const k=r.join(":");if(!seenR.has(k)){seenR.add(k);res.push(r);}}}
    res=res.slice(0,stories.length?8:14);if(res.length){const h=document.createElement("div");h.className="hint";h.textContent="Verses with these words";box.appendChild(h);}
    res.forEach(([bi,c,vs])=>{const x={bi,c,vs,ve:vs};box.appendChild(refRow(x));out.push(x);});}
  if(!box.children.length)note(Bible.loaded()?"Nothing found. Try other words, a reference like John 3:16, or a story like the prodigal son.":"Download the Bible (Bible tab) to search words and stories.");
  else if(info)info.textContent=stories.length?"Stories and verses":"Best matches";
  return out;
}
function doSearch(){
  const q=$("#searchBox").value.trim();if(!q){$("#searchList").innerHTML="";$("#searchInfo").textContent="Type a reference, words from a verse, a story (David and Goliath) or a name (Samson).";return;}
  searchInto($("#searchList"),q,{info:$("#searchInfo")});
}
return {storyCard,searchInto,doSearch};
};
