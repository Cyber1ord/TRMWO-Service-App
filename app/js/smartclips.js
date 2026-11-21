/* Revival Studio: smart clips
 * Loaded before the app (see index.html). The app calls TRMWO_smartclips() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_smartclips=function(X){
const store=X.store,SND=X.SND,ECO=X.ECO,pgm=X.pgm;
const toast=(...a)=>X.toast(...a),$=X.$,setTxt=(...a)=>X.setTxt(...a),hlPost=(...a)=>X.hlPost(...a),hlCaps=(...a)=>X.hlCaps(...a),hlPoll=(...a)=>X.hlPoll(...a);
/* ---------- v1.30 smart clips: scores the strongest moments (live and after the service), you confirm, the speaker stays centred ---------- */
const SM={lvl:[],pos:[],sug:[],dis:new Set(),cands:[],src:"",maxT:0,fa:null,faBusy:false,faT:0,prev:null,mot:{},cur:null,sw:0,
  cfg:{live:"1",scan:"1",min:+store.get("smMin",65),n:+store.get("smN",8),len:+store.get("smLen",45),follow:store.get("smFollow","1")}};
const smClampLen=v=>Math.max(10,Math.min(3600,v|0||45));
SM.file=null;SM.useFile=false;SM.range=null;SM.want=[];SM.capStyle=store.get("vrStyle","clean");
const smCtx=()=>SM.file&&SM.useFile?{lvl:SM.file.lvl,pos:SM.file.pos,ms:SM.file.ms||[],sents:SM.file.sents||[],T:SM.file.dur,file:true}:{lvl:SM.lvl,pos:SM.pos,ms:smMoments(),sents:smSents(),T:SM.maxT};
function smSents(){const L=(X.TR().lines||[]).filter(l=>l.k==="speech"&&l.r!=null),out=[];
  for(let i=0;i<L.length;i++){const s=L[i].r,nx=L[i+1]?L[i+1].r:s+6;out.push({s,e:Math.min(nx,s+9),x:String(L[i].x||"")});}return out;}
function smMoments(){return X.HL().moments.filter(m=>!X.HL().src||!m.src||m.src===X.HL().src);}
function smMed(){const v=smCtx().lvl.filter(x=>x>-69).sort((a,b)=>a-b);return v.length?v[v.length>>1]:-40;}
function smLv(a,b){const LV=smCtx().lvl;let s=0,n=0,pk=-99;for(let i=Math.max(0,Math.floor(a));i<Math.min(LV.length,Math.ceil(b));i++){const v=LV[i];if(v!=null&&v>-69){s+=v;n++;if(v>pk)pk=v;}}return n>3?{mean:s/n,peak:pk}:null;}
function smScore(a,b,ms,sents){
  let sc=40;const why=[],inW=ms.filter(m=>m.t>=a&&m.t<=b);
  const verse=inW.filter(m=>m.kind==="verse"),key=inW.filter(m=>m.kind==="key"),crowd=inW.filter(m=>m.kind==="crowd"),mark=inW.filter(m=>m.kind==="mark");
  if(verse.length){sc+=Math.min(32,20+verse.length*6);why.push("scripture");}
  if(key.length){sc+=Math.round((Math.max(...key.map(m=>m.score))-40)*.6)+(key.length>1?4:0);why.push("key sentence");}
  if(crowd.length){sc+=26+(crowd.length>1?5:0);why.push("crowd response");}
  if(mark.length){sc+=18;why.push("marked by you");}
  const tes=inW.filter(m=>m.kind==="testimony"),wor=inW.filter(m=>m.kind==="worship");
  if(tes.length){sc+=26+(tes.length>1?4:0);why.push("testimony");}
  if(wor.length){sc+=22;why.push("worship");}
  const lv=smLv(a,b);if(lv){const d=lv.mean-smMed();if(d>=1.5){sc+=Math.min(24,Math.round(d*4));why.push("energy peak");}}
  const ss=sents.filter(x=>x.s>=a-1&&x.s<=b),words=ss.reduce((n,x)=>n+x.x.split(/\s+/).filter(Boolean).length,0),wps=words/Math.max(1,b-a);
  if(sents.length){if(wps<.6)sc-=15;else if(wps>=2.6){sc+=5;why.push("passionate delivery");}}
  if(ss[0]&&X.HL_CUES().test(ss[0].x)){sc+=4;}X.HL_CUES().lastIndex=0;
  if(SM.want.length){const hit=SM.want.find(q=>ss.some(x=>x.x.toLowerCase().includes(q)));if(hit){sc+=24;why.unshift("you asked for “"+((SM.wantLab&&SM.wantLab[hit])||hit)+"”");}}
  const first=(ss[0]&&ss[0].x)||"";
  return {score:Math.max(20,Math.min(99,Math.round(sc))),why,text:first.split(/\s+/).slice(0,10).join(" ")};
}
function smSnap(t,X){const m=smMed();let best=Math.round(t),bv=1e9;for(let i=Math.round(t)-4;i<=Math.round(t)+4;i++){const v=X.lvl[i];if(v!=null&&v<bv){bv=v;best=i;}}return bv<m-5?best:t;}
function smBuild(){
  const X=smCtx(),ms=X.ms,sents=X.sents,T=X.T;if(T<35)return [];
  const len=smClampLen(SM.cfg.len),R=SM.range,anch=ms.filter(m=>!R||(m.t>=R[0]&&m.t<=R[1])).map(m=>({t:m.t,k:m.kind}));
  // what you asked for (the "Moments to include" box): sentences with those words become moments of their own
  if(SM.want.length)for(const g of sents){const lo=g.x.toLowerCase(),w=SM.want.find(q=>lo.includes(q));if(w&&!anch.some(a=>a.k==="ask"&&Math.abs(a.t-g.s)<40))anch.push({t:g.s,k:"ask",w});}
  // energy peaks: the loudest, most intense stretches also count, even when nothing else was detected
  const sm=[];for(let i=0;i+10<=X.lvl.length;i+=5){const r=smLv(i,i+10);if(r)sm.push({t:i+5,v:r.mean});}
  sm.sort((a,b)=>b.v-a.v);for(const p of sm){if(R&&(p.t<R[0]||p.t>R[1]))continue;if(anch.filter(a=>a.k==="energy").length>=4)break;if(!anch.some(a=>a.k==="energy"&&Math.abs(a.t-p.t)<60))anch.push({t:p.t,k:"energy"});}
  const out=[];
  for(const a of anch){
    let s0=a.k==="verse"?a.t-8:a.k==="key"?a.t-12:a.k==="crowd"?a.t-len*.7:a.k==="testimony"?a.t-8:a.k==="worship"?a.t-3:a.k==="mark"?a.t-len*.8:a.k==="ask"?a.t-6:a.t-len/2;
    s0=Math.max(0,s0);let s=s0;
    if(sents.length){const c=sents.filter(x=>x.s<=s0+1);if(c.length)s=c[c.length-1].s;}
    let e=s+len;if(sents.length){const c=sents.find(x=>x.e>=e);if(c&&c.e-e<=20)e=c.e;}
    if(!sents.length){s=smSnap(s,X);e=smSnap(e,X);}
    if(e>T){e=T;s=Math.max(0,e-len);}
    const mn=smMin();if(e-s<mn){e=Math.min(T,s+mn);s=Math.max(0,e-mn);}if(e-s<mn)continue;
    const r=smScore(s,e,ms,sents);out.push({id:"c"+Math.round(s)+"-"+Math.round(e),s,e,score:r.score,why:r.why.length?r.why:["steady teaching"],text:r.text,sel:false,title:a.k==="ask"?"You asked for “"+((SM.wantLab&&SM.wantLab[a.w])||a.w)+"”":""});
  }
  out.sort((a,b)=>b.score-a.score);const keep=[];
  for(const c of out){if(keep.some(k=>Math.min(k.e,c.e)-Math.max(k.s,c.s)>.3*Math.min(k.e-k.s,c.e-c.s)))continue;keep.push(c);}
  return keep.slice(0,Math.max(3,SM.cfg.n*2));
}
const smWhy=c=>c.why.join(" + ");
const smRing=sc=>{const col=sc>=80?"#2fbf71":sc>=65?"#f2b030":"#8b97a6";return '<div class="smring" style="background:conic-gradient('+col+" "+sc*3.6+'deg,#26303c 0)"><i>'+sc+"</i></div>";};
/* live: every few seconds while recording, look at what has happened so far and suggest strong moments */
function smLive(){
  if(SM.cfg.live!=="1")return;const c=smBuild();let fresh=0;
  for(const x of c){if(x.score<SM.cfg.min)continue;
    if(SM.sug.some(k=>Math.min(k.e,x.e)-Math.max(k.s,x.s)>.3*Math.min(k.e-k.s,x.e-x.s))||[...SM.dis].some(id=>id===x.id))continue;
    SM.sug.push(x);fresh++;toast("★ New moment · "+x.score+" · "+smWhy(x),5500);}
  if(fresh)smPopUi();
}
function smPopUi(){const act=SM.sug.filter(x=>!SM.dis.has(x.id)),b=$("#smBtn");if(b){const n=Math.max(act.length,0);b.hidden=!n;$("#smCount").textContent=n;}}
$("#smBtn").onclick=()=>smOpenReview(false);
/* the review screen */
function smOpenReview(analyse){
  if(analyse||!SM.cands.length){smAnalyse();}else{const sug=SM.sug.filter(x=>!SM.cands.some(c=>c.id===x.id));SM.cands.push(...sug);}
  for(const x of SM.sug)if(x.sel){const c=SM.cands.find(y=>y.id===x.id);if(c)c.sel=true;}
  X.vrOpen(3);smUi();
}
function smAnalyse(){
  const old=new Map(SM.cands.map(c=>[c.id,c.sel]));SM.cands=smBuild().slice(0,SM.cfg.n);
  for(const c of SM.cands){c.sel=!!old.get(c.id)||c.score>=Math.min(SM.cfg.min,55)&&SM.cands.indexOf(c)<3;}
  for(const x of SM.sug)if(!SM.cands.some(c=>c.id===x.id)&&!SM.cands.some(c=>Math.min(c.e,x.e)-Math.max(c.s,x.s)>.3*(x.e-x.s)))SM.cands.push(x);
  SM.cands.sort((a,b)=>b.score-a.score);
}
/* the words of an uploaded video (from Whisper) become sentences and moments, so the picks are judged by what was said */
const SMW={
  tst:/\b(testimon(?:y|ies)|testify|god (?:healed|delivered|did it|came through|saved|set me free|provided|restored|turned)|i was (?:healed|delivered|sick|diagnosed|bound|lost)|the doctors? (?:said|told|confirmed)|cancer|barren|born again|my life (?:changed|was changed)|thank (?:you )?(?:jesus|god|lord) for|he (?:healed|delivered|saved|restored) me|today i stand)\b/i,
  amen:/^\W*(amen|hallelujah|praise (?:god|the lord)|thank you,? jesus|glory to god|yes,? lord|come on|oh yes|say amen)\W*$/i,
  strong:/\b(i declare|i decree|god is|jesus is|the bible says|it is written|you are (?:not|more|loved|called|chosen|healed|free|an? )|nobody|no one|never|always|every(?:one|thing)?|don'?t give up|faith|grace|breakthrough|victory|healing|miracle|forgive|surrender|purpose|promise)\b/gi
};
function smWords(segs){
  const sents=[],ms=[];let lastKey=-99;
  const L=(segs||[]).filter(g=>g&&g.e>g.s);
  for(const g of L)if(g.x)sents.push({s:g.s,e:Math.min(g.e,g.s+14),x:g.x});
  // scripture: the same reference finder the app uses while listening
  for(const g of sents){let n=0;try{n=detectRefs(g.x,{final:true}).length;}catch{}if(n)ms.push({t:g.s,kind:"verse",text:g.x.slice(0,120),score:78});}
  // strong preaching points: a complete thought, 8 to 28 words, with conviction in it; the best one in each 25 s
  const cand=[];
  for(let i=0;i<sents.length;i++){
    let x=sents[i].x;const w0=x.split(/\s+/).length;if(w0<5&&sents[i+1]&&sents[i].e+1>=sents[i+1].s&&!/[.!?]$/.test(x))x+=" "+sents[i+1].x;
    const w=x.split(/\s+/).filter(Boolean);if(w.length<8||w.length>30)continue;
    SMW.strong.lastIndex=0;const cues=new Set((x.match(SMW.strong)||[]).map(c=>c.toLowerCase())).size;if(!cues)continue;
    const sc=Math.min(97,50+cues*10+(/[.!?]["”]?$/.test(x)?6:0)+(w.length>=10&&w.length<=22?8:0)+(/\b(you|we|your|our)\b/i.test(x)?4:0));
    if(sc>=66)cand.push({t:sents[i].s,sc,x});
  }
  cand.sort((a,b)=>b.sc-a.sc);
  for(const c of cand){if(ms.some(m=>m.kind==="key"&&Math.abs(m.t-c.t)<25))continue;ms.push({t:c.t,kind:"key",text:"“"+c.x.slice(0,140)+"”",score:c.sc});}
  // crowd response: applause or "amen" called out, twice or more close together
  const rs=L.filter(g=>g.k==="applause"||(g.x&&g.x.split(/\s+/).length<=5&&SMW.amen.test(g.x)));
  for(let i=0;i<rs.length;i++){const near=rs.filter(r=>Math.abs(r.s-rs[i].s)<=12).length;if(near>=2||rs[i].k==="applause"){if(!ms.some(m=>m.kind==="crowd"&&Math.abs(m.t-rs[i].s)<25))ms.push({t:rs[i].s,kind:"crowd",text:"Crowd response",score:80});}}
  // testimonies: a stretch where the words tell what God did
  for(let i=0;i<sents.length;i++){
    if(!SMW.tst.test(sents[i].x))continue;
    const hits=sents.filter(g=>g.s>=sents[i].s-10&&g.s<=sents[i].s+30&&SMW.tst.test(g.x)).length;
    if(hits>=2||/testimon|testify/i.test(sents[i].x)){if(!ms.some(m=>m.kind==="testimony"&&Math.abs(m.t-sents[i].s)<60))ms.push({t:sents[i].s,kind:"testimony",text:sents[i].x.slice(0,120),score:76});}
  }
  // worship: a minute where most of the time is music or singing
  const mu=L.filter(g=>g.k==="music");
  for(const m0 of mu){const win=mu.filter(g=>g.s>=m0.s&&g.s<=m0.s+75).reduce((n,g)=>n+(g.e-g.s),0);
    if(win>=40&&!ms.some(m=>m.kind==="worship"&&Math.abs(m.t-m0.s)<150))ms.push({t:m0.s,kind:"worship",text:"Worship",score:72});}
  ms.sort((a,b)=>a.t-b.t);
  return {sents,ms};
}
const smMax=()=>Math.max(smCtx().T,30);
const smMin=()=>Math.max(5,Math.min(30,smClampLen(SM.cfg.len)));
function smVisible(){let l=SM.cands.slice();
  if(SM.range){const [a,b]=SM.range;l=l.filter(c=>c.e>a&&c.s<b);}
  if(SM.tab==="chosen")l=l.filter(c=>c.sel);else if(SM.tab==="best")l.sort((a,b)=>b.score-a.score);else l.sort((a,b)=>a.s-b.s);return l;}
const smJob=c=>c.jobId?X.HL().jobs.find(j=>j.id===c.jobId):null;
function smCaption(c){const w=String(c.text||"").replace(/[“”"]/g,"").split(/\s+/).filter(Boolean).slice(0,6);return w.length?w.map((x,i)=>i===1||i===2?"<em>"+x.replace(/[<&>]/g,"")+"</em>":x.replace(/[<&>]/g,"")).join(" "):"";}
function smUi(){
  const box=$("#vrCards");if(!box)return;box.innerHTML="";const L=smVisible();
  setTxt($("#smInfo"),(SM.file&&SM.useFile?SM.file.name+" · ":"")+(SM.cands.length?L.length+" of "+SM.cands.length+" Shorts":"No Shorts yet"));
  for(const b of document.querySelectorAll("#vrTabs [data-tab]"))b.classList.toggle("on",b.dataset.tab===(SM.tab||"all"));
  $("#smBack").hidden=!(SM.file&&SM.useFile);
  if(!L.length)box.innerHTML='<div class="hint" style="padding:8px 2px">'+(SM.cands.length?"Nothing in this list.":"Nothing to suggest yet. Choose a video on the Set up screen, or record a service with the built-in recorder (at least 35 seconds).")+"</div>";
  for(const c of L){const el=document.createElement("div");el.className="vrcard"+(c.sel?" sel":"");
    const trk=smTrack(c.s,c.e),th=c.thumb?'style="background-image:url('+c.thumb+');background-size:auto 100%;background-position:'+Math.round((c.thumbX==null?.5:c.thumbX)*100)+'% 50%"':'';
    el.innerHTML='<div class="th" '+th+'><s></s><u></u></div><div class="ci"><b></b><div class="meta"></div><div class="why"></div><div class="st"></div><div class="mini"><span class="pk" role="button" tabindex="0"></span><span class="tr" role="button" tabindex="0">✎ Trim</span><span class="mk" role="button" tabindex="0">▶ Make</span></div><div class="smed" hidden></div></div>';
    el.querySelector("s").textContent=Math.round(c.e-c.s)+" s";el.querySelector("u").innerHTML=smCaption(c);
    el.querySelector("b").textContent=c.title||smWhy(c);
    el.querySelector(".meta").innerHTML='<span class="sc">Score '+c.score+"</span> · at "+X.hms()(c.s)+(SM.cfg.follow==="1"?(trk?" · follows the speaker":" · centre crop"):"");
    el.querySelector(".why").textContent=smWhy(c)+(c.text?" · “"+c.text+"…”":"");
    const j=smJob(c),st=el.querySelector(".st");
    if(j){st.textContent=j.state==="ready"?"✔ Made"+(j.note?" · "+j.note:""):j.state==="failed"?"Failed: "+j.err:j.state==="cutting"?"Making… "+(j.pct||0)+"%":j.state==="waiting"?"Waiting: "+(j.why||"busy"):"Queued";st.className="st "+j.state;}
    const pk=el.querySelector(".pk");const setPk=()=>{pk.textContent=c.sel?"☑ Chosen":"☐ Choose";};setPk();
    const act=(n,f)=>{const b=el.querySelector(n);b.onclick=f;b.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();f();}};};
    act(".pk",()=>{c.sel=!c.sel;el.classList.toggle("sel",c.sel);setPk();smSelCount();});
    act(".mk",()=>smMakeOne(c));
    const ed=el.querySelector(".smed");
    const draw=()=>{ed.innerHTML='<span>Start</span><button class="btn sm" data-a="s-5">−5 s</button><button class="btn sm" data-a="s+5">+5 s</button><span>End</span><button class="btn sm" data-a="e-5">−5 s</button><button class="btn sm" data-a="e+5">+5 s</button><button class="btn sm" data-a="e+15">+15 s</button><span class="v">'+Math.round(c.e-c.s)+' s</span><span>Length (s)</span><input class="inp" data-len type="number" min="'+smMin()+'" max="3600" value="'+Math.round(c.e-c.s)+'" style="width:76px">';
      const li=ed.querySelector("[data-len]");if(li)li.onchange=()=>{const Ln=Math.max(smMin(),Math.min(3600,Math.round(+li.value)||smMin())),d=Ln-(c.e-c.s);if(Math.abs(d)>=1)smNudge(c,"e"+(d>=0?"+":"")+d,draw,el);else draw();};
      for(const b of ed.querySelectorAll("[data-a]"))b.onclick=()=>smNudge(c,b.dataset.a,draw,el);};
    act(".tr",()=>{ed.hidden=!ed.hidden;if(!ed.hidden)draw();});
    box.appendChild(el);}
  smSelCount();
  $("#smHint").textContent=SM.file&&SM.useFile?(SM.file.sents&&SM.file.sents.length?"The words were read, so picks follow what was said and Shorts get captions. The speaker is followed too.":"Only the sound was analysed, so picks are rougher and Shorts have no captions. Run it again with the words ticked for better picks."):!X.HL().src?"Shorts are cut from a recording made with the built-in recorder, or from a video you choose.":"";
}
function smSelCount(){const n=SM.cands.filter(c=>c.sel).length;const b=$("#smCut");if(b)b.textContent=n?"Make "+n+" Short"+(n>1?"s":""):"Choose Shorts to make";}
function smNudge(c,a,draw,el){
  const k=a[0],d=+a.slice(1);let s=c.s,e=c.e;
  if(k==="s")s=Math.max(0,s+d);else e=e+d;
  if(e>smMax()+0.01){const over=e-smMax();e=smMax();if(k==="e")s=Math.max(0,s-over);}
  if(e-s<smMin()){toast("A Short must be at least "+smMin()+" seconds.",2200);return;}
  if(e-s>3600){toast("That is the longest Short the maker makes (1 hour).",2200);return;}
  c.s=s;c.e=e;c.id="c"+Math.round(s)+"-"+Math.round(e);draw();smUi2(c,el);
}
function smUi2(c,el){el.querySelector("s").textContent=Math.round(c.e-c.s)+" s";const trk=smTrack(c.s,c.e);el.querySelector(".meta").innerHTML='<span class="sc">Score '+c.score+"</span> · at "+X.hms()(c.s)+(SM.cfg.follow==="1"?(trk?" · follows the speaker":" · centre crop"):"");}
async function smMakeOne(c){const ok=await smCutList([c]);if(ok)smUi();}
function smTrack(a,b){if(SM.cfg.follow!=="1")return null;const p=smCtx().pos.filter(q=>q[0]>=a-1&&q[0]<=b+1);return p.length>=3?p:null;}
$("#smAnalyse").onclick=()=>{smAnalyse();smUi();};
async function smCutList(sel){
  const isF=!!(SM.file&&SM.useFile),src=isF?SM.file.path:(X.HL().src||X.rec().hpath);if(!src){toast("Shorts are made from a recording made with the built-in recorder, or from a video you choose.",5000);return 0;}
  let n=0;for(const c of sel){
    try{const j=await hlPost("/clip",{src,start:c.s,dur:c.e-c.s,name:"Short "+X.hms()(c.s).replace(/:/g,"-")+" score "+c.score,vertical:$("#hlShape").value==="v",captions:(!isF||!!(SM.file&&SM.file.sents&&SM.file.sents.length))&&$("#hlCap").value==="1",style:SM.capStyle,title:$("#hlTitle").value.trim(),ref:"",enc:$("#clEnc").value,caps:isF?(SM.file.sents||[]).filter(g=>g.e>=c.s-1&&g.s<=c.e+1).map(g=>({s:Math.max(0,g.s-.3),e:g.e,t:g.x})):hlCaps(c.s,c.e),track:smTrack(c.s,c.e)||undefined});
      if(j.error){toast(j.error,6000);break;}c.jobId=j.id;n++;}catch{toast("The Short maker needs the app's helper (desktop app or the helper running).",5000);break;}}
  if(n){toast(n+" Short"+(n>1?"s":"")+" queued, made in the background at low priority.",4000);hlPoll(true);}return n;
}
$("#smCut").onclick=async()=>{const sel=SM.cands.filter(c=>c.sel);if(!sel.length){toast("Choose the Shorts you want first.",2500);return;}if(await smCutList(sel))smUi();};
for(const id of ["smLive","smScan","smMin","smN","smFollow"]){const e=$("#"+id),k=id,v=store.get(k,null);if(v!=null)e.value=String(v);e.addEventListener("change",()=>{store.set(k,e.value);SM.cfg[id.slice(2).toLowerCase()]=id==="smMin"||id==="smN"?+e.value:e.value;if(id==="smFollow")smFaceInit();});}
SM.cfg.live=$("#smLive").value;SM.cfg.scan=$("#smScan").value;SM.cfg.min=+$("#smMin").value;SM.cfg.n=+$("#smN").value;SM.cfg.follow=$("#smFollow").value;
/* what is sampled each second while recording: loudness, and where the speaker is */
let smWasRec=false;
const ftOn=()=>!window.TRMWO_FT||window.TRMWO_FT.on("virality");   // Virality switched off in Features: none of its background work runs
setInterval(()=>{
  if(!ftOn())return;
  const t=X.hlT()();
  if(X.rec().hpath&&X.rec().hpath!==SM.src){SM.src=X.rec().hpath;SM.lvl=[];SM.pos=[];SM.sug=[];SM.dis.clear();SM.cands=[];SM.maxT=0;smPopUi();}
  if(t==null){if(smWasRec){smWasRec=false;if(SM.cfg.scan==="1"&&SM.maxT>=35){smAnalyse();if(SM.cands.length){toast("Service analysed: "+SM.cands.length+" moments scored. Open Virality ▾ → Find viral moments.",6000);const b=$("#smBtn");if(b){b.hidden=false;$("#smCount").textContent=SM.cands.length;}}}}return;}
  smWasRec=true;SM.maxT=Math.max(SM.maxT,t);SM.lvl[Math.floor(t)]=SND.lufs<=-69?-70:Math.round(SND.lufs*10)/10;
  if(t-(SM.lastLiveT||0)>=15){SM.lastLiveT=t;try{smLive();}catch{}}
},1000);
/* the speaker finder: a very small face detector (runs here, offline). It notes where the speaker is, about once a second, and the clip cutter follows. */
/* Its first detection prepares its graphics-card programs, which holds up the page for about a second (measured 1.1 s): the program
   picture would freeze. So it is made ready with one practice detection on a blank picture while the app is idle and off air, and
   never for the first time while live or recording (then the speaker is found after the service, from the recording). */
const onAir=()=>{try{return !!(X.onAir&&X.onAir());}catch{return false;}};
function smFaceInit(){
  if(SM.cfg.follow!=="1"||SM.fa||SM.faLoad||SM.faFail)return;SM.faLoad=true;
  const s=document.createElement("script");s.src="vendor/faceapi/face-api.js";
  s.onload=async()=>{try{await faceapi.nets.tinyFaceDetector.loadFromUri("vendor/faceapi");const cv=document.createElement("canvas");cv.width=384;cv.height=216;const cx=cv.getContext("2d",{willReadFrequently:true});
      cx.fillStyle="#000";cx.fillRect(0,0,384,216);const t0=performance.now();await faceapi.detectAllFaces(cv,new faceapi.TinyFaceDetectorOptions({inputSize:256,scoreThreshold:.35}));SM.faWarmMs=Math.round(performance.now()-t0);
      SM.cv=cv;SM.cx=cx;SM.fa=faceapi;}catch{SM.faFail=true;}SM.faLoad=false;};
  s.onerror=()=>{SM.faFail=true;SM.faLoad=false;};document.head.appendChild(s);
}
// made ready a little after start, when the app is idle and off air (if "Follow the speaker" is on)
(function warm(n){setTimeout(()=>{if(SM.fa||SM.faFail||SM.cfg.follow!=="1"||!ftOn())return;if(onAir()){if(n<40)warm(n+1);return;}
  (window.requestIdleCallback||(f=>setTimeout(f,0)))(()=>{if(!onAir())smFaceInit();else warm(n+1);},{timeout:5000});},n?60000:20000);})(0);
async function smFaceFrame(arr,t){
  const W=384,H=216;
  const det=await SM.fa.detectAllFaces(SM.cv,new SM.fa.TinyFaceDetectorOptions({inputSize:256,scoreThreshold:.35}));
  if(!det.length){SM.cur=null;return;}
  const img=SM.cx.getImageData(0,0,W,H).data,luma=i=>img[i]*.3+img[i+1]*.59+img[i+2]*.11;
  let faces=det.map(d=>{const b=d.box,cx=(b.x+b.width/2)/W;let m=0;
    if(SM.prev){const x0=Math.max(0,Math.floor(b.x)),x1=Math.min(W-1,Math.ceil(b.x+b.width)),y0=Math.max(0,Math.floor(b.y+b.height*.55)),y1=Math.min(H-1,Math.ceil(b.y+b.height));let sm=0,n=0;
      for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*W+x)*4;sm+=Math.abs(luma(i)-SM.prev[i]);n++;}m=n?sm/n:0;}
    return {cx,w:b.width/W,m};});
  SM.prev=new Float32Array(img.length);for(let i=0;i<img.length;i+=4)SM.prev[i]=luma(i);
  let pick;
  if(faces.length===1)pick=faces[0];
  else{ // several people: the one whose mouth area moves most while the room is hearing speech; hysteresis stops it jumping
    const loud=SM.file&&SM.useFile?true:SND.lufs>-48;
    for(const f of faces){const k=Object.keys(SM.mot).find(x=>Math.abs(+x-f.cx)<.1);const key=k!=null?k:String(f.cx);const old=SM.mot[key]||0;delete SM.mot[k];SM.mot[key]=old*.6+(loud?f.m:0)*.4+f.w*.5;f.sc=SM.mot[key];}
    const best=faces.reduce((a,b)=>b.sc>a.sc?b:a),cur=SM.cur!=null?faces.find(f=>Math.abs(f.cx-SM.cur)<.1):null;
    if(cur&&best!==cur&&best.sc<cur.sc*1.6+.5){SM.sw=0;pick=cur;}else if(cur&&best!==cur){if(++SM.sw>=3){pick=best;SM.sw=0;}else pick=cur;}else pick=best;
  }
  SM.cur=pick.cx;arr.push([Math.round(t*10)/10,Math.round(pick.cx*1000)/1000]);if(arr.length>30000)arr.splice(0,5000);
}
async function smFaceTick(){
  if(!ftOn())return;
  const t=X.hlT()();if(t==null||SM.cfg.follow!=="1"||SM.faBusy||SM.fileBusy)return;
  if(!SM.fa){if(!onAir())smFaceInit();return;}   // never prepared for the first time on air (see smFaceInit)
  // no working graphics chip: the face finder would run on the processor and could starve the sound; the speaker is found after the service instead
  if(onAir()&&window.TRMWO_BAL&&window.TRMWO_BAL.B&&window.TRMWO_BAL.B.tier==="none")return;
  if(t-SM.faT<Math.max(ECO.on?2:.9,(SM.faMs||0)*4/1000))return;SM.faT=t;SM.faBusy=true;const t0=performance.now();
  try{SM.cx.drawImage(pgm,0,0,384,216);await smFaceFrame(SM.pos,t);}catch(e){SM.faErr=String(e&&e.message||e);}finally{SM.faMs=performance.now()-t0;SM.faBusy=false;}
}
setInterval(smFaceTick,500);
const smPost=async(path,body)=>{const r=await fetch(X.hlHelper()()+path,{method:"POST",headers:{"content-type":"application/json","x-trmwo":"analyse"},body:JSON.stringify(body||{})});return r.json();};
const smGet=async path=>{const r=await fetch(X.hlHelper()()+path,{headers:{"x-trmwo":"analyse"},cache:"no-store"});return r.json();};
async function smAna(body,kind){
  if(SM.fileBusy)return;SM.fileBusy=true;const prog=$("#smProg"),cx=$("#smCancelAna");X.vrOpen(2);X.vrStage({stage:"Starting…",state:"working"});
  body.words=!!$("#smWords").checked;body.lang="en";
  try{
    const r=await smPost(kind==="url"?"/ana-url":"/ana-file",body);if(r.error){setTxt(prog,r.error);toast(r.error,5000);return;}
    SM.job=r.id;cx.hidden=false;let st;
    for(;;){await new Promise(z=>setTimeout(z,1000));st=await smGet("/ana-state?id="+r.id);if(st.error){setTxt(prog,"The helper lost this job.");return;}
      setTxt(prog,st.stage+(st.state==="working"&&st.pct?" "+st.pct+"%":""));X.vrStage(st);if(st.state==="ready")break;if(st.state==="failed"||st.state==="cancelled"){setTxt(prog,st.state==="failed"?st.err:"Cancelled.");if(st.state==="failed")toast(st.err,6000);return;}}
    const full=await smGet("/ana-state?id="+r.id+"&levels=1");
    SM.file={path:full.path,name:full.name,dur:full.dur,lvl:full.levels||[],pos:[],sents:[],ms:[],words:!!full.words};
    if(full.segs&&full.segs.length){const w=smWords(full.segs);SM.file.sents=w.sents;SM.file.ms=w.ms;}
    SM.useFile=true;SM.cands=[];smAnalyse();smUi();X.vrStage({stage:"Finding the strongest moments",state:"working",step:3});
    setTxt(prog,SM.cands.length+" moments found in "+full.name+". Finding the speaker…");
    if(SM.cfg.follow==="1"&&SM.cands.length){if(!onAir())smFaceInit();for(let i=0;i<60&&!SM.fa&&!SM.faFail;i++)await new Promise(z=>setTimeout(z,500));
      if(SM.fa){let k=0;for(const c of SM.cands){k++;setTxt(prog,"Finding the speaker in moment "+k+" of "+SM.cands.length+"…");X.vrStage({stage:"Finding the speaker",state:"working",step:4,pct:Math.round(100*(k-1)/SM.cands.length)});await smFileTrack(c);}}}
    setTxt(prog,"Done: "+SM.cands.length+" moments in "+full.name+".");X.vrStage({stage:"Ready",state:"ready"});smUi();X.vrOpen(3);
  }catch(e){setTxt(prog,"The helper isn't reachable. Run the app's helper to analyse files.");}
  finally{SM.fileBusy=false;cx.hidden=true;}
}
async function smFileTrack(c){
  const f=SM.file;if(!f)return;
  try{const r=await smPost("/ana-frames",{src:f.path,s:c.s,e:c.e});if(r.error||!r.n)return;SM.prev=null;SM.mot={};SM.cur=null;
    for(let i=1;i<=r.n;i++){const resp=await fetch(X.hlHelper()()+"/ana-frame?id="+r.id+"&i="+i,{headers:{"x-trmwo":"analyse"}});if(!resp.ok)continue;const blob=await resp.blob();if(i===Math.max(1,Math.ceil(r.n/3))){try{c.thumb=URL.createObjectURL(blob);}catch{}}const bm=await createImageBitmap(blob);
      SM.cx.drawImage(bm,0,0,384,216);try{bm.close();}catch{}await smFaceFrame(f.pos,c.s+(i-1)*1.5);await new Promise(z=>setTimeout(z,30));}
    const mid=c.s+(r.n/3)*1.5,q=f.pos.filter(p=>Math.abs(p[0]-mid)<4).sort((a,b)=>Math.abs(a[0]-mid)-Math.abs(b[0]-mid))[0];if(q)c.thumbX=q[1];
  }catch{}
}
$("#smPick").onclick=async()=>{try{const r=await smPost("/ana-pick",{});if(r.path){$("#smPath").value=r.path;$("#smPath").dispatchEvent(new Event("change"));}}catch{toast("The file chooser needs the helper.",3000);}};
$("#smCancelAna").onclick=()=>{if(SM.job)smPost("/ana-cancel",{id:SM.job});};
$("#smBack").onclick=()=>{SM.useFile=false;SM.cands=[];smAnalyse();smUi();setTxt($("#smProg"),"");};
return {SM,smBuild,smWhy,smRing,smLive,smOpenReview,smAnalyse,smWords,smUi,smFaceTick,smAna,smClampLen};
};
