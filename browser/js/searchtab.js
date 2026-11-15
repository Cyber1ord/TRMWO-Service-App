/* TRMWO Service App: the Search tab
 * Loaded before the app (see index.html). The app calls TRMWO_searchtab() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_searchtab=function(X){
const S=X.S;
const $=X.$,setTxt=(...a)=>X.setTxt(...a),$$=(...a)=>X.$$(...a),setVersion=(...a)=>X.setVersion(...a),renderPend=(...a)=>X.renderPend(...a),showRef=(...a)=>X.showRef(...a),verseToPreview=(...a)=>X.verseToPreview(...a),addQueue=(...a)=>X.addQueue(...a);
/* ---------- Search tab: the whole Bible as a table (Reference | Scripture), filter, sort, Preview / Program / Queue ---------- */
const SCR={rows:[],sort:"ref",dir:1,sel:-1,code:"",re:null,H:28,books:null};
function scrBooks(code){if(code===Bible.code&&Bible.books)return Bible.books;return Bible.versions.get(code)||null;}
function scrVersions(){const sel=$("#scrVer"),cur=sel.value||X.translation();sel.innerHTML="";
  const seen=new Set();for(const o of $("#verSel").options){if(seen.has(o.value))continue;seen.add(o.value);const op=document.createElement("option");op.value=o.value;op.textContent=o.value.toUpperCase();op.title=o.textContent;sel.appendChild(op);}
  sel.value=[...sel.options].some(o=>o.value===cur)?cur:X.translation();}
// "Gen 1", "1 cor 13:4", "john 3 16", "ps 23" → a book (and chapter, verse); anything else is words to find
function scrParse(q){
  const t=q.toLowerCase().replace(/[.,]/g," ").replace(/\s+/g," ").trim();
  const m=/^((?:[123]\s?)?[a-z][a-z ]*?)\s*(?:(\d{1,3})(?:\s*[: ]\s*(\d{1,3}))?)?$/.exec(t);if(!m)return null;
  const name=m[1].trim().replace(/^([123])\s?/,"$1 ");let bi=bookIndexByName(name);if(bi<0)bi=null;
  if(bi==null&&name.replace(/^[123] /,"").length>=2){const k=name.replace(/\s+/g,"");bi=BOOKS.findIndex(b=>b[0].toLowerCase().replace(/\s+/g,"").startsWith(k));if(bi<0)bi=null;}
  if(bi==null)return null;if(!m[2]&&/ /.test(name)&&!/^[123] /.test(name))return null;   // "let there" is words, not a book
  return {bi,c:m[2]?+m[2]:0,vs:m[3]?+m[3]:0};
}
function scrBuild(){
  const code=$("#scrVer").value||X.translation(),books=scrBooks(code);SCR.code=code;SCR.books=books;
  const q=$("#scrQ").value.trim(),out=[];SCR.re=null;SCR.jump=-1;
  if(!books){SCR.rows=[];scrRender();setTxt($("#scrN"),"");
    $("#scrSel").innerHTML=`<span class="hint">${code.toUpperCase()} isn't saved on this computer, so it can't be listed. Download it in the Bible panel, or pick another version.</span>`;return;}
  const ref=q?scrParse(q):null;
  if(ref){const B=books[ref.bi]||[];const cs=ref.c?[ref.c]:B.map((_,i)=>i+1);
    for(const c of cs){const ch=B[c-1];if(!ch)continue;for(let v=1;v<=ch.length;v++){if(ch[v-1]==null)continue;if(ref.vs&&c===ref.c&&v===ref.vs)SCR.jump=out.length;out.push([ref.bi,c,v]);}}}
  else if(q){const words=q.toLowerCase().replace(/[^a-z0-9' ]+/g," ").split(" ").filter(Boolean);
    if(words.length){SCR.re=new RegExp("("+words.map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|")+")","gi");
      const ws=words.map(w=>new RegExp("\\b"+w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"i"));
      books.forEach((B,bi)=>B&&B.forEach((ch,ci)=>ch&&ch.forEach((t,vi)=>{if(t!=null&&ws.every(r=>r.test(t)))out.push([bi,ci+1,vi+1]);})));}}
  else books.forEach((B,bi)=>B&&B.forEach((ch,ci)=>ch&&ch.forEach((t,vi)=>{if(t!=null)out.push([bi,ci+1,vi+1]);})));
  SCR.rows=out;scrSort(false);SCR.sel=SCR.jump>=0?SCR.jump:-1;
  setTxt($("#scrN"),out.length.toLocaleString()+(q?(ref?" verses":" matching verses"):" references"));
  const body=$("#scrBody");body.scrollTop=SCR.sel>=0?Math.max(0,SCR.sel*SCR.H-SCR.H*2):0;scrRender();scrSelUi();
}
function scrText(r){const b=SCR.books;return b&&b[r[0]]&&b[r[0]][r[1]-1]?cleanVerse(b[r[0]][r[1]-1][r[2]-1]||""):"";}
function scrSort(render=true){const d=SCR.dir;
  if(SCR.sort==="ref")SCR.rows.sort((a,b)=>d*((a[0]-b[0])||(a[1]-b[1])||(a[2]-b[2])));
  else{const k=new Map(SCR.rows.map(r=>[r,scrText(r).replace(/^[^a-z]+/i,"").toLowerCase()]));SCR.rows.sort((a,b)=>d*k.get(a).localeCompare(k.get(b)));}
  $$(".scrhead [data-sort]").forEach(h=>h.className=h.dataset.sort===SCR.sort?(d>0?"up":"down"):"");
  if(render){SCR.sel=-1;$("#scrBody").scrollTop=0;scrRender();scrSelUi();}}
const scrEsc=t=>t.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[c]);
// only the rows in view are drawn, so 31,000 verses scroll smoothly
function scrRender(){
  const body=$("#scrBody"),sp=$("#scrSpace");if(!body||$('[data-panel="scr"]').hidden)return;sp.style.height=SCR.rows.length*SCR.H+"px";
  const first=Math.max(0,Math.floor(body.scrollTop/SCR.H)-5),last=Math.min(SCR.rows.length,first+Math.ceil(body.clientHeight/SCR.H)+12);
  const lv=S.live;let h="";
  for(let i=first;i<last;i++){const r=SCR.rows[i],t=scrEsc(scrText(r)),on=lv&&lv.bi===r[0]&&lv.c===r[1]&&r[2]>=lv.vs&&r[2]<=lv.ve;
    h+=`<div class="scrrow${i===SCR.sel?" sel":""}${on?" on":""}" data-i="${i}" style="top:${i*SCR.H}px"><span>${BOOKS[r[0]][0]} ${r[1]}:${r[2]}</span><span title="${t}">${SCR.re?t.replace(SCR.re,"<mark>$1</mark>"):t}</span><span><button type="button" data-q="${i}" title="Add to the queue">+</button></span></div>`;}
  sp.innerHTML=h;
}
function scrSelUi(){const box=$("#scrSel"),r=SCR.rows[SCR.sel];if(!r){if(SCR.books)box.innerHTML='<span class="hint">Click a verse to put it on Preview, double-click to put it on the program, + to add it to the queue.</span>';return;}
  box.innerHTML=`<b>${BOOKS[r[0]][0]} ${r[1]}:${r[2]} · ${SCR.code.toUpperCase()}</b>`;box.append(scrText(r));}
const scrRef=r=>({bi:r[0],c:r[1],vs:r[2],ve:r[2],kind:"search"});
function scrUse(i,prog){const r=SCR.rows[i];if(!r)return;SCR.sel=i;scrRender();scrSelUi();
  if(SCR.code!==X.translation()&&$("#verSel").querySelector(`option[value="${SCR.code}"]`))setVersion(SCR.code);
  if(prog){S.pend=null;renderPend();showRef(scrRef(r),{direct:true});setTimeout(scrRender,50);}else verseToPreview(scrRef(r));}
function scrMove(d){if(!SCR.rows.length)return;const i=Math.max(0,Math.min(SCR.rows.length-1,(SCR.sel<0?-1:SCR.sel)+d));SCR.sel=i;
  const body=$("#scrBody"),y=i*SCR.H;if(y<body.scrollTop)body.scrollTop=y;else if(y+SCR.H>body.scrollTop+body.clientHeight)body.scrollTop=y+SCR.H-body.clientHeight;scrRender();scrSelUi();verseToPreview(scrRef(SCR.rows[i]));}
{let t=0;$("#scrQ").addEventListener("input",()=>{clearTimeout(t);t=setTimeout(scrBuild,160);});
 $("#scrQ").addEventListener("keydown",e=>{if(e.key==="ArrowDown"){e.preventDefault();$("#scrWrap").focus();scrMove(1);}else if(e.key==="Enter"){e.preventDefault();if(SCR.sel<0&&SCR.rows.length)SCR.sel=0;scrUse(SCR.sel,true);}});
 $("#scrVer").onchange=scrBuild;
 $("#scrBody").addEventListener("scroll",()=>requestAnimationFrame(scrRender),{passive:true});
 $("#scrBody").addEventListener("click",e=>{const q=e.target.closest("[data-q]");if(q){const r=SCR.rows[+q.dataset.q];if(r)addQueue(scrRef(r));return;}const row=e.target.closest(".scrrow");if(row)scrUse(+row.dataset.i,false);});
 $("#scrBody").addEventListener("dblclick",e=>{if(e.target.closest("[data-q]"))return;const row=e.target.closest(".scrrow");if(row)scrUse(+row.dataset.i,true);});
 $("#scrWrap").addEventListener("keydown",e=>{const pg=Math.max(1,Math.floor($("#scrBody").clientHeight/SCR.H)-1);
   const k={ArrowDown:1,ArrowUp:-1,PageDown:pg,PageUp:-pg}[e.key];if(k){e.preventDefault();e.stopPropagation();scrMove(k);}
   else if(e.key==="Enter"&&SCR.sel>=0){e.preventDefault();e.stopPropagation();scrUse(SCR.sel,true);}
   else if(e.key==="Home"||e.key==="End"){e.preventDefault();e.stopPropagation();scrMove(e.key==="Home"?-1e9:1e9);}});
 $$(".scrhead [data-sort]").forEach(h=>h.onclick=()=>{if(SCR.sort===h.dataset.sort)SCR.dir=-SCR.dir;else{SCR.sort=h.dataset.sort;SCR.dir=1;}scrSort();});
 try{new ResizeObserver(()=>scrRender()).observe($("#scrBody"));}catch{}
 setInterval(()=>{if(!$('[data-panel="scr"]').hidden){const k=S.live?S.live.bi+":"+S.live.c+":"+S.live.vs:"";if(SCR._lv!==k){SCR._lv=k;scrRender();}}},700);}
function scrOpen(){scrVersions();if(SCR.code!==$("#scrVer").value||!SCR.rows.length||SCR.books!==scrBooks($("#scrVer").value))scrBuild();else scrRender();}
return {scrOpen};
};
