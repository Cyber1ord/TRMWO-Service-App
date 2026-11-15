/* TRMWO Service App: topics search
 * Loaded before the app (see index.html). The app calls TRMWO_topics() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_topics=function(X){
const S=X.S,seen=X.seen,store=X.store,listen=X.listen,XIDX=X.XIDX;
const now=(...a)=>X.now(...a),trAdd=(...a)=>X.trAdd(...a),$=X.$,verseToPreview=(...a)=>X.verseToPreview(...a),showRef=(...a)=>X.showRef(...a),renderDetected=(...a)=>X.renderDetected(...a),dispText=(...a)=>X.dispText(...a),toast=(...a)=>X.toast(...a),renderQueue=(...a)=>X.renderQueue(...a),folFeed=(...a)=>X.folFeed(...a),storyCheck=(...a)=>X.storyCheck(...a),onRefs=(...a)=>X.onRefs(...a),lyListen=(...a)=>X.lyListen(...a),askBook=(...a)=>X.askBook(...a),findQuoteAll=(...a)=>X.findQuoteAll(...a),askNearVerse=(...a)=>X.askNearVerse(...a);
/* ---------- topics: "Genesis chapter 17 … circumcision". The verses on that subject in that chapter come first (the first one goes to
   Preview), then every other place in the Bible that speaks of it. "Baptizing" brings up all of them. ---------- */
const TOPIC_FILLER=new Set("god lord jesus christ father holy spirit said say says saying today church people brother sister amen now here look turn open bible read reading word words verse verses chapter chapters book about talk talks talking speak speaks tell tells told seen written pastor preacher hallelujah again going let get got come comes came just thing things time know knows known make makes made want wants take takes took give gives gave good great man men woman women children child need needs really also even very much many more most some every each other another life world".split(" "));
const TOPIC_FAM=[[/^bapti[sz]/,k=>/^bapti[sz]/.test(k)&&!/^baptist/.test(k)],[/^(?:un)?circumcis/,k=>/^(?:un)?circumcis/.test(k)],[/^tith/,k=>/^tith/.test(k)],[/^repent/,k=>/^repent/.test(k)],
  [/^forg[ia]v/,k=>/^forg[ia]v/.test(k)],[/^heal/,k=>/^heal/.test(k)],[/^pray/,k=>/^pray/.test(k)],[/^sabbath/,k=>/^sabbath/.test(k)],[/^sacrific/,k=>/^sacrific/.test(k)],
  [/^covenant/,k=>/^covenant/.test(k)],[/^bless/,k=>/^bless/.test(k)],[/^resurrect/,k=>/^resurrect/.test(k)],[/^anoint/,k=>/^anoint/.test(k)],[/^prophe/,k=>/^prophe/.test(k)],
  [/^(?:marri|marry|wedd)/,k=>/^(?:marri|marry|wedd)/.test(k)],[/^(?:adulter|fornicat)/,k=>/^(?:adulter|fornicat)/.test(k)],[/^(?:idol)/,k=>/^idol/.test(k)],[/^(?:circumcis)/,k=>/^circumcis/.test(k)]];
const TOPIC_MARK=/\b(?:scriptures?|verses?|passages?|texts?)\s+(?:on|about|concerning|regarding|for)\b|\bwhat\s+the\s+(?:bible|word|scriptures?)\s+says\s+(?:about|on|concerning)\b|\b(?:talks?|speaks?|speaking|talking|teaches|teaching|says)\s+(?:about|of|on)\b|\bsubject\s+of\b|\ball\s+(?:the\s+)?(?:references|scriptures|verses)\b/;
function topicKeys(w){
  w=String(w).toLowerCase();const out=new Set(),m=Index.map;if(!m)return out;
  const fam=TOPIC_FAM.find(f=>f[0].test(w));
  if(fam){for(const k of m.keys())if(fam[1](k))out.add(k);return out;}
  const b=stem(ARCH[w]||w);if(m.has(b))out.add(b);
  if(b.length>=7){const pre=b.slice(0,Math.max(6,b.length-3));for(const k of m.keys())if(k.length>=6&&k.startsWith(pre))out.add(k);}
  else if(b.length>=5){for(const k of m.keys())if(k.length<=b.length+3&&k.startsWith(b))out.add(k);}
  return out;
}
function topicIds(keys){const ids=new Set();for(const k of keys)for(const id of Index.map.get(k)||[])ids.add(id);return ids;}
function topicWords(text,ref){
  const bw=new Set(ref?String(BOOKS[ref.bi][0]).toLowerCase().split(/\s+/):[]);
  const out=[];for(const w of String(text).toLowerCase().replace(/[^a-z' ]+/g," ").split(/\s+/)){
    if(w.length<4||STOP.has(w)||TOPIC_FILLER.has(w)||bw.has(w)||ALIAS_MAP.has(w)||X.NUMWORD().test(w)||/^(?:first|second|third|fourth|fifth)$/.test(w))continue;
    if(!out.includes(w))out.push(w);}
  return out;
}
function mergeVerses(list){const out=[];for(const [bi,c,vs] of list){const l=out[out.length-1];if(l&&l[0]===bi&&l[1]===c&&vs===l[3]+1&&l[3]-l[2]<5)l[3]=vs;else out.push([bi,c,vs,vs]);}return out;}
function topicCheck(win){
  if(!(Bible.loaded()&&Index.ready))return null;
  const low=String(win).toLowerCase(),mark=TOPIC_MARK.test(low);
  const refs=detectRefs(win,{final:true,last:S.last}).filter(r=>r.bi!=null&&r.c);const ref=refs[refs.length-1]||null;
  if(!ref&&!mark)return null;
  const ch=ref&&Bible.books&&Bible.books[ref.bi]&&Bible.books[ref.bi][ref.c-1];
  let best=null;
  for(const w of topicWords(win,ref)){
    const keys=topicKeys(w);if(!keys.size)continue;const ids=topicIds(keys);if(!ids.size||ids.size>700)continue;
    const fam=TOPIC_FAM.some(f=>f[0].test(w));
    const here=[];if(ch)ch.forEach((v,i)=>{for(const t of terms(cleanVerse(v)))if(keys.has(t)){here.push(i+1);break;}});
    const ok=ref?(here.length||fam||mark):(mark&&(fam||ids.size<=300));if(!ok)continue;
    const sc=(here.length?1000:0)+(fam?200:0)-ids.size/10;if(!best||sc>best.sc)best={w,keys,ids,here,sc};
  }
  if(!best)return null;
  const k="topic:"+best.w+":"+(ref?ref.bi+":"+ref.c:"all"),last=seen.get(k);if(last&&now()-last<120000)return {ref,quiet:true};seen.set(k,now());
  const all=[...best.ids].map(id=>Index.ids[id]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);
  const inCh=ref?all.filter(a=>a[0]===ref.bi&&a[1]===ref.c):[],elsew=ref?all.filter(a=>!(a[0]===ref.bi&&a[1]===ref.c)):all;
  const word=best.w[0].toUpperCase()+best.w.slice(1);
  const item={kind:"topic",title:ref?`${word} · ${BOOKS[ref.bi][0]} ${ref.c}`:`${word} · every verse`,word:best.w,ref:ref?{bi:ref.bi,c:ref.c}:null,here:mergeVerses(inCh),elsewhere:mergeVerses(elsew).slice(0,600),count:all.length,time:Date.now()};
  X.detected().unshift(item);X.set_detected(X.detected().slice(0,60));store.set("detected",X.detected());
  try{trAdd("story","Topic: "+item.title+" ("+all.length+" verses)");}catch{}
  const first=item.here[0];
  if(first&&$("#optAuto").checked){const it={bi:first[0],c:first[1],vs:first[2],ve:Math.min(first[3],first[2]+6),kind:"heard",time:Date.now()};if(X.pvVerse())verseToPreview(it);else showRef(it,{silent:true});}
  renderDetected();
  return {ref};
}
function topicCard(t){
  const el=document.createElement("div");el.className="item story topic";
  el.innerHTML='<div class="st"><span class="si" aria-hidden="true">🔎</span><b></b><span class="sp"></span></div><div class="slist"></div><div class="sfoot"></div>';
  el.querySelector("b").textContent=t.title+"  ("+t.count+" verse"+(t.count===1?"":"s")+")";
  if(t.time){const tg=document.createElement("span");tg.className="tag story";tg.textContent="Topic";const tm=document.createElement("span");tm.className="tm";tm.textContent=new Date(t.time).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});el.querySelector(".sp").append(tg,tm);}
  const list=el.querySelector(".slist"),foot=el.querySelector(".sfoot");
  const head=txt=>{const h=document.createElement("div");h.className="stx";h.style.cssText="margin:8px 0 2px;color:var(--gold);font:700 12px var(--cond);letter-spacing:.1em;text-transform:uppercase;white-space:normal";h.textContent=txt;list.appendChild(h);};
  const row=(a,n,total)=>{const [bi,c,vs,ve]=a,label=Bible.label(bi,c,vs,ve),pick={bi,c,vs,ve:Math.min(ve,vs+12)};
    const r=document.createElement("div");r.className="srow";
    r.innerHTML='<span class="sbr" aria-hidden="true">'+(n===total-1?"└":"├")+'</span><span class="sref"></span><span class="stx"></span><span class="sbt"><button class="btn sm primary" type="button">Show</button><button class="btn sm" type="button">+ Queue</button></span>';
    r.querySelector(".sref").textContent=label;let tx="";try{tx=cleanVerse(dispText(bi,c,vs)||"");}catch{}r.querySelector(".stx").textContent=tx;r.title=label+(tx?": "+tx:"");
    const [sh,qu]=r.querySelectorAll("button");sh.title="Show "+label;sh.onclick=()=>{if(showRef(pick))toast(label+(X.pvMode()?" is on Preview.":" is on screen."),1600);};
    qu.title="Add "+label+" to the queue";qu.onclick=()=>{X.queue().push({bi,c,vs,ve});store.set("queue",X.queue());renderQueue();toast(label+" added to the queue.",1500);};
    r.querySelector(".sref").onclick=r.querySelector(".stx").onclick=()=>sh.click();list.appendChild(r);};
  if(t.ref){head("In "+BOOKS[t.ref.bi][0]+" "+t.ref.c+(t.here.length?"":" — nothing on this subject; the rest of the Bible is below"));t.here.forEach((a,i)=>row(a,i,t.here.length));}
  const more=t.elsewhere||[];
  if(more.length){head((t.ref?"Elsewhere in the Bible":"Everywhere in the Bible")+" · "+more.length+" place"+(more.length===1?"":"s"));
    const STEP=100;let shown=0;const moreBtn=document.createElement("button");moreBtn.className="btn sm";moreBtn.type="button";
    const draw=()=>{const to=Math.min(more.length,shown+STEP);for(let i=shown;i<to;i++)row(more[i],i,more.length);shown=to;moreBtn.hidden=shown>=more.length;moreBtn.textContent="Show more ("+(more.length-shown)+" left)";list.appendChild(moreBtn);};
    moreBtn.onclick=draw;draw();}
  const qall=document.createElement("button");qall.className="btn sm";qall.type="button";qall.textContent="+ Queue all";
  qall.onclick=()=>{const all=[...(t.here||[]),...more];for(const [bi,c,vs,ve] of all)X.queue().push({bi,c,vs,ve});store.set("queue",X.queue());renderQueue();toast(all.length+" passages added to the queue.",2000);};
  if(t.here.length+more.length>1)foot.appendChild(qall);
  return el;
}
function handleText(text,final){
  try{folFeed(text);}catch(e){console.warn(e);}
  if(final)try{storyCheck(listen.finals.slice(-2).join(" "));}catch(e){console.warn(e);}
  let tp=null;if(final)try{tp=topicCheck(listen.finals.slice(-2).join(" "));}catch(e){console.warn(e);}
  const prevTail=listen.finals.length?listen.finals[listen.finals.length-1].split(" ").slice(-6).join(" "):"";
  const refs=detectRefs((final?"":prevTail+" ")+text,{final,last:S.last});
  if(refs.length)onRefs(refs,null,tp&&tp.ref?{skip:r=>r.bi===tp.ref.bi&&r.c===tp.ref.c}:null);   // a topic is being shown for that chapter: it picks the verse
  else if(final){try{lyListen(listen.finals.slice(-2).join(" "));}catch(e){console.warn(e);}try{askBook((prevTail+" "+text).trim());}catch(e){console.warn(e);}quoteCheck(text,listen.finals.slice(-3).join(" "));}
}
// a verse being quoted without its reference: try the latest sentence, then the last few together
function quoteCheck(text,wider){
  if(!(Bible.loaded()&&(Index.ready||XIDX.size)))return;
  if(String(wider||text||"").split(/\s+/).length<4)return;      // too short to be a quote: saves work
  const last=(t,n)=>String(t||"").split(" ").slice(-n).join(" ");
  const q=findQuoteAll(text)||(wider&&wider!==text?findQuoteAll(last(wider,40)):null);
  if(q&&!(S.live&&S.live.bi===q.bi&&S.live.c===q.c&&S.live.vs===q.vs)){onRefs([q]);return;}
  if(!q)askNearVerse(last(wider||text,40));
}
return {topicCard,handleText,quoteCheck};
};
