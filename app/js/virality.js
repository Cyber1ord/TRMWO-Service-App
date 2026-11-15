/* TRMWO Service App: Virality screens (Set up, Working, Shorts, Settings)
 * Loaded before the app (see index.html). The app calls TRMWO_virality() once and hands over what this part borrows from the rest of the app.
 * The engine (moments, scoring, Whisper analysis, the Short maker) lives in highlights.js and smartclips.js; this file is only the screens. */
window.TRMWO_virality=function(X){
const store=X.store,$=X.$,$$=X.$$,SM=X.SM,HL=X.HL,toast=(...a)=>X.toast(...a),setTxt=(...a)=>X.setTxt(...a),hms=(...a)=>X.hms(...a);
const VR={step:1,prev:1,src:"file",dur:0,name:"",path:"",stepNo:1};
const dlg=$("#dlgVr");
const fmtMin=s=>{const m=Math.round(s/60);return m>=120?Math.floor(m/60)+" h "+String(m%60).padStart(2,"0")+" min":m+" minute"+(m===1?"":"s");};
/* ----- which screen ----- */
function vrShow(n){
  if(n===4&&VR.step!==4)VR.prev=VR.step;VR.step=n;
  $$("#dlgVr [data-vv]").forEach(s=>s.hidden=+s.dataset.vv!==n);
  $("#vrFoot1").hidden=n!==1;$("#vrFoot3").hidden=n!==3;$("#vrBack").hidden=n===1;$("#vrGear").hidden=n===4;
  $("#vrTitle").textContent=n===1?"Virality":n===2?"Making your Shorts":n===3?(SM.cands.length||HL.jobs.length?"Your Shorts":"Shorts"):"Settings";
  if(n===3)vrTab(SM.tab||"all");
  try{X.hlUi();}catch{}
}
function vrOpen(n){if(!dlg.open)dlg.showModal();if(n==null)n=VR.step===2&&!SM.fileBusy?1:VR.step;vrShow(n);vrPoll();}
$("#vrBack").onclick=()=>{if(VR.step===4)vrShow(VR.prev||1);else vrShow(1);};
$("#vrGear").onclick=()=>vrShow(4);
/* ----- source ----- */
for(const b of $$("#dlgVr .vrseg [data-src]"))b.onclick=()=>{VR.src=b.dataset.src;for(const x of $$("#dlgVr .vrseg [data-src]"))x.classList.toggle("on",x===b);for(const bx of $$("#dlgVr [data-vsrc]"))bx.hidden=bx.dataset.vsrc!==VR.src;vrNeed();vrWave();};
$("#smPath").addEventListener("change",async()=>{
  const p=$("#smPath").value.trim().replace(/^["']|["']$/g,"");VR.path=p;if(!p){VR.dur=0;vrInfo();return;}
  try{const r=await fetch(X.helperHttp()+"/ana-info",{method:"POST",headers:{"content-type":"application/json","x-trmwo":"analyse"},body:JSON.stringify({path:p})}).then(x=>x.json());
    if(r.error){VR.dur=0;VR.name="";setTxt($("#vrFile"),r.error);return;}VR.dur=r.dur||0;VR.name=r.name;SM.useFile=false;vrRange(true);vrInfo();}
  catch{setTxt($("#vrFile"),"The helper isn't reachable, so the file can't be checked. Run the app's helper.");}
});
function vrInfo(){if(VR.src==="file"||VR.dur)setTxt($("#vrFile"),VR.dur?VR.name+" · "+fmtMin(VR.dur)+" long":"The app listens to it on this computer, finds the strongest moments and cuts them into phone-shaped Shorts.");vrNeed();vrWave();}
/* ----- the part to use ----- */
const total=()=>VR.src==="rec"?Math.max(0,SM.maxT||0):VR.dur;
function vrRange(reset){if(reset){$("#vrFrom").value=0;$("#vrTo").value=1000;}
  let a=+$("#vrFrom").value,b=+$("#vrTo").value;if(a>b-10){if(document.activeElement===$("#vrFrom")){a=b-10;$("#vrFrom").value=Math.max(0,a);}else{b=a+10;$("#vrTo").value=Math.min(1000,b);}a=+$("#vrFrom").value;b=+$("#vrTo").value;}
  const T=total(),s0=T*a/1000,s1=T*b/1000,whole=a<=0&&b>=1000;
  SM.range=T&&!whole?[s0,s1]:null;
  setTxt($("#vrSel"),T?(whole?"whole video · ":"")+fmtMin(s1-s0)+" selected":"whole video");
  const bx=$("#vrSelBox");bx.style.left=(a/10)+"%";bx.style.right=(100-b/10)+"%";vrNeed();
}
$("#vrFrom").oninput=()=>vrRange();$("#vrTo").oninput=()=>vrRange();
function vrWave(){
  const cv=$("#vrWave"),c=cv.getContext("2d"),W=cv.width,H=cv.height;c.clearRect(0,0,W,H);
  const lv=VR.src==="rec"?SM.lvl:(SM.file&&SM.useFile&&SM.file.path===VR.path?SM.file.lvl:[]),n=90;
  c.fillStyle="#f2b030";
  for(let i=0;i<n;i++){let v=-70;if(lv&&lv.length){const a=Math.floor(i*lv.length/n),b=Math.max(a+1,Math.floor((i+1)*lv.length/n));let m=-90;for(let k=a;k<b;k++)if(lv[k]!=null&&lv[k]>m)m=lv[k];v=m;}
    const h=lv&&lv.length?Math.max(3,(Math.min(0,Math.max(-60,v))+60)/60*H*.95):6+((i*37)%5);c.globalAlpha=lv&&lv.length?.9:.28;c.fillRect(i*(W/n)+1,H-h,W/n-2,h);}
  c.globalAlpha=1;
}
/* ----- caption style and length ----- */
function capSet(v){SM.capStyle=v;store.set("vrStyle",v);for(const b of $$("#vrCaps [data-cs]"))b.classList.toggle("on",b.dataset.cs===v);}
for(const b of $$("#vrCaps [data-cs]"))b.onclick=()=>capSet(b.dataset.cs);capSet(SM.capStyle||"clean");
const LENT={20:"Each Short is about 20 seconds.",45:"The app picks the moments and makes each Short about 45 seconds.",75:"Each Short is about 75 seconds.",135:"Each Short is about 2 minutes."};
let lenKey=store.get("vrLenKey","Auto");
function lenSet(btn){const v=btn.dataset.len;lenKey=btn.textContent;store.set("vrLenKey",lenKey);for(const x of $$("#vrLen [data-len]"))x.classList.toggle("on",x===btn);
  const own=v==="custom";$("#hlDur").hidden=!own;if(own){$("#hlDur").focus();return lenApply(+$("#hlDur").value||45);}lenApply(+v);}
function lenApply(sec){const L=X.smClampLen(sec);SM.cfg.len=L;store.set("smLen",L);$("#hlDur").value=String(L);
  setTxt($("#vrLenHint"),LENT[L]||"Each Short is about "+L+" seconds ("+(L<60?L+" s":Math.round(L/6)/10+" min")+").");}
for(const b of $$("#vrLen [data-len]"))b.onclick=()=>lenSet(b);
$("#hlDur").addEventListener("change",()=>lenApply(+$("#hlDur").value));
{const b=$$("#vrLen [data-len]").find(x=>x.textContent===lenKey)||$("#vrLen [data-len]");if(b&&b.dataset.len!=="custom")lenSet(b);else if(b){for(const x of $$("#vrLen [data-len]"))x.classList.toggle("on",x===b);$("#hlDur").hidden=false;lenApply(+store.get("hl_hlDur",45)||45);}}
/* ----- moments you ask for ----- */
const ALIAS={testimony:["testimony","testify","god healed","delivered me","he healed me","god did it"],testimonies:["testimony","testify","god healed","delivered me","he healed me"],"altar call":["altar","come forward","give your life","accept jesus","receive jesus","surrender your life"],salvation:["accept jesus","receive jesus","born again","give your life","salvation"],prayer:["let us pray","lord we","father we","in jesus name"],healing:["healed","healing","be made whole"],laugh:["haha","laugh","laughter"],joke:["haha","laugh"],offering:["offering","seed","give","tithe"],scripture:["the bible says","it is written","turn to"]};
function wantSet(){const terms=$("#vrWant").value.split(/[,;\n]| and /i).map(x=>x.trim().toLowerCase().replace(/^(the|a|an|my)\s+/,"")).filter(x=>x.length>2);
  SM.want=[];SM.wantLab={};for(const t of terms){const subs=ALIAS[t]||(t.split(/\s+/).length>=1?[t]:[t]);for(const q of subs){if(!SM.want.includes(q)){SM.want.push(q);SM.wantLab[q]=t;}}}}
/* ----- time needed ----- */
function vrNeed(){const T=total(),sel=SM.range?SM.range[1]-SM.range[0]:T,w=$("#smWords").checked;
  const el=$("#vrNeed");if(!sel){el.textContent="–";return;}
  const lo=Math.max(1,Math.round(sel/60*(w?.08:.01))),hi=Math.max(lo+1,Math.round(sel/60*(w?.2:.03)));el.textContent=lo+"–"+hi+" min";}
$("#smWords").addEventListener("change",vrNeed);
/* ----- go ----- */
$("#vrGo").onclick=()=>{
  wantSet();SM.tab="all";
  if(VR.src==="rec"){if(SM.maxT<35){toast("Record at least 35 seconds first, or choose a video file.",3500);return;}SM.useFile=false;X.smOpenReview(true);return;}
  if(VR.src==="url"){const v=$("#smUrl").value.trim();if(!v){toast("Paste the link first.",2500);return;}SM.useFile=false;X.smAna({url:v},"url");return;}
  const v=$("#smPath").value.trim();if(!v){toast("Choose a video file first.",2500);return;}
  if(SM.range)toast("Only the part you chose is listed. The whole video is analysed once.",3500);
  X.smAna({path:v},"file");
};
$("#vrFind").onclick=()=>{wantSet();X.smOpenReview(true);};
/* ----- working screen ----- */
const STG=[/listening|starting|downloading|download tool/i,/whisper|reading the words|words/i,/strongest/i,/speaker/i,/^ready/i];
function vrStage(st){
  let k=st.step||0;if(!k){const t=String(st.stage||"");k=STG.findIndex(r=>r.test(t))+1;if(!k)k=VR.stepNo||1;}
  if(!$("#smWords").checked&&k===2)k=3;
  VR.stepNo=k;if(st.state==="ready")k=5;
  $$("#vrSteps li").forEach(li=>{const n=+li.dataset.st,d=n<k||(k===5&&n===5),w=n===k&&k<5;li.className=d?"done":w?"now":"";li.firstChild.textContent=d?"✓":n;});
  const pct=Math.max(0,Math.min(100,st.pct||0)),frac=k===5?1:((k-1)+(k===1||k===2?pct/100:.5))/5;
  $("#vrBar").style.width=Math.max(2,Math.round(frac*100))+"%";setTxt($("#vrStepN"),k===5?"Done":"Step "+k+" of 5");
  const m=String(st.stage||"").match(/about (\d+) min/i);setTxt($("#vrEta"),m?"about "+m[1]+" min left":"");
  setTxt($("#vrWorkFile"),SM.file&&SM.useFile?SM.file.name:VR.name||"");
  const n=SM.cands.length;setTxt($("#vrSoFar"),k===5?n+" Shorts found":n?"So far: "+n+" moments found":String(st.stage||"Working…"));
}
/* ----- Shorts screen ----- */
function vrTab(t){SM.tab=t;for(const b of $$("#vrTabs [data-tab]"))b.classList.toggle("on",b.dataset.tab===t);
  const cards=!(t==="made"||t==="marks");$("#vrCards").hidden=!cards;$("#smInfo").hidden=!cards;$("#vrMade").hidden=t!=="made";$("#vrMarks").hidden=t!=="marks";
  if(cards)X.smUi();else X.hlUi();}
for(const b of $$("#vrTabs [data-tab]"))b.onclick=()=>vrTab(b.dataset.tab);
function vrRefresh(){if(!dlg.open)return;try{if(VR.step===3&&!$("#vrCards").hidden)X.smUi();}catch{}}
/* ----- the recording, live ----- */
function vrPoll(){if(!dlg.open)return;
  const t=X.hlT();setTxt($("#hlRec"),t==null?"Not recording":"Recording "+hms(t));
  if(VR.src==="rec"){VR.dur=SM.maxT||0;vrRange();vrWave();}
}
setInterval(()=>{if(dlg.open)vrPoll();},1500);
dlg.addEventListener("close",()=>{});
vrInfo();
// the top bar button and the left menu button
$("#btnVr")&&($("#btnVr").onclick=()=>vrOpen());
return {vrOpen,vrShow,vrStage,vrRefresh,VR,capStyle:()=>SM.capStyle||"clean"};
};
