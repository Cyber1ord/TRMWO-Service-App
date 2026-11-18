/* Revival Studio: time of day and countdown to service on the program
 * Loaded before the app (see index.html). The app calls TRMWO_clock() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_clock=function(X){
const store=X.store,PR_THEMES=X.PR_THEMES,PR_DEF=X.PR_DEF,tx=X.tx,LOGO=X.LOGO,PR_BG=X.PR_BG,PR_ANIM=X.PR_ANIM,PR_FONTS=X.PR_FONTS,idb=X.idb;
const now=(...a)=>X.now(...a),prFrame=(...a)=>X.prFrame(...a),$=X.$,tmoUi=(...a)=>X.tmoUi(...a),toast=(...a)=>X.toast(...a),finishTx=(...a)=>X.finishTx(...a),cutTo=(...a)=>X.cutTo(...a),tmGo=(...a)=>X.tmGo(...a),prFontsEnsure=(...a)=>X.prFontsEnsure(...a),prMediaMake=(...a)=>X.prMediaMake(...a);
/* ---------- v1.29 time of day on the program, countdown to service ---------- */
const CLK=Object.assign({on:false,pos:"tr",size:"m",sec:false},store.get("clk",{}));
const CD=Object.assign({on:false,target:0,start:0,title:"Service begins in",sub:"Welcome to The Revivalists Media",input:"",timer:false},store.get("cd",{}));if(CD.on&&Date.now()-CD.target>10000)CD.on=false;   // the countdown ended while the app was closed
CD.phase=CD.on?"count":"";CD.phaseAt=0;CD.shown=now();
/* v1.32 countdown looks: the classic screen, or a cinematic scene (theme, background, text effect) with your own picture or video behind it */
const CDM={media:null};
const CD_LOOKS={classic:{n:"Classic (the original blue and gold)"},gold:{n:"Royal gold",theme:"gold",bg:"cinema",anim:"focus",font:"elegant",tstyle:"gold"},crimson:{n:"Crimson glory",theme:"crimson",bg:"silk",anim:"letters",font:"classic",tstyle:"gold"},emerald:{n:"Emerald grace",theme:"emerald",bg:"dust",anim:"shine",font:"graceful",tstyle:"gold"},amethyst:{n:"Amethyst night",theme:"amethyst",bg:"bokeh",anim:"words",font:"classic",tstyle:"white"},ocean:{n:"Ocean deep",theme:"ocean",bg:"cosmos",anim:"focus",font:"elegant",tstyle:"white"},sunrise:{n:"Sunrise",theme:"sunrise",bg:"embers",anim:"rise",font:"modern",tstyle:"gold"},graphite:{n:"Graphite",theme:"graphite",bg:"mesh",anim:"type",font:"modern",tstyle:"white"},media:{n:"My own picture or video",theme:"gold",bg:"media",anim:"zoom",font:"elegant",tstyle:"gold"}};
const cdApply=k=>{const L=CD_LOOKS[k],T=L&&PR_THEMES[L.theme];if(!L||!T)return;CD.sc={theme:L.theme,c1:T.c1,c2:T.c2,c3:T.c3,bg:L.bg,anim:L.anim,font:L.font,tstyle:L.tstyle,fx:true,frame:true,logo:true};};
if(!CD.look||!CD_LOOKS[CD.look])CD.look="classic";
if(!CD.sc||typeof CD.sc!=="object"){cdApply("gold");}
const cdScene=()=>Object.assign({},PR_DEF.start,CD.sc,{eyebrow:"",title:CD.title||"Service begins in",sub:CD.sub||"",extra:"",mode:"full",count:"cd",cdm:true,dur:0});
function cdPauseMedia(){try{const M=CDM.media;if(M&&M.kind==="video")M.el.pause();}catch{}}
function drawCdScene(ctx,W,H,a,n){
  const P=cdScene();
  if(CD.phase==="count"){prFrame(ctx,W,H,"start",P,Math.max(0,(n-CD.shown)/1000),a,true);return;}
  const dt=Math.max(0,(n-CD.phaseAt)/1000),P2=Object.assign({},P,{title:"Starting now",sub:CD.sub||"",count:"min"});
  prFrame(ctx,W,H,"thanks",P2,dt,a,true);
  if(dt<.45){ctx.save();ctx.fillStyle="rgba(255,255,255,"+(.6*(1-dt/.45)*a)+")";ctx.fillRect(0,0,W,H);ctx.restore();}
}
const p2=n=>String(n).padStart(2,"0");
function timeOfDay(d,sec){let h=d.getHours();const ap=h>=12?"PM":"AM";h=h%12||12;return [h+":"+p2(d.getMinutes())+(sec?":"+p2(d.getSeconds()):""),ap];}
function drawClockOv(ctx,W,H){
  if(!CLK.on)return;const k=W/1280,fs=({s:22,m:30,l:44}[CLK.size]||30)*k,[tm,ap]=timeOfDay(new Date(),CLK.sec);
  ctx.save();ctx.font=`700 ${fs}px Barlow, "Segoe UI", system-ui, sans-serif`;ctx.textBaseline="middle";
  const wT=ctx.measureText(CLK.sec?"00:00:00":"00:00").width,wA=ctx.measureText(" PM").width*.7,pad=fs*.55,w=wT+wA+pad*2,h=fs*1.7,m=22*k;
  const x=CLK.pos[1]==="r"?W-m-w:m,y=CLK.pos[0]==="t"?m:H-m-h;
  ctx.fillStyle="rgba(5,10,20,.62)";ctx.beginPath();ctx.roundRect(x,y,w,h,h*.28);ctx.fill();ctx.strokeStyle="rgba(242,176,48,.55)";ctx.lineWidth=Math.max(1,1.5*k);ctx.stroke();
  ctx.fillStyle="#fff";ctx.textAlign="right";ctx.fillText(tm,x+pad+wT,y+h/2+fs*.03);
  ctx.fillStyle="#f2b030";ctx.textAlign="left";ctx.font=`700 ${fs*.62}px Barlow, "Segoe UI", system-ui, sans-serif`;ctx.fillText(" "+ap,x+pad+wT,y+h/2+fs*.06);
  ctx.restore();
}
function clkSave(){store.set("clk",{on:CLK.on,pos:CLK.pos,size:CLK.size,sec:CLK.sec});}
function clkUi(){const b=$("#btnClk");if(b){b.setAttribute("aria-pressed",CLK.on);b.classList.toggle("on",CLK.on);}const o=$("#clkOn");if(o)o.checked=CLK.on;}
function clkSet(v){CLK.on=v==null?!CLK.on:!!v;clkSave();clkUi();}
$("#btnClk").onclick=()=>clkSet();
$("#clkMore").onclick=()=>{cdFillInputs();cdUi();clkUi();$("#tmoPos").value=X.TMO().pos;$("#tmoSize").value=X.TMO().size;$("#tmoSizeV").textContent=X.TMO().size+"%";$("#tmoName").checked=X.TMO().name;tmoUi();$("#clkPos").value=CLK.pos;$("#clkSize").value=CLK.size;$("#clkSec").checked=CLK.sec;$("#cdTitle").value=CD.title;$("#cdSub").value=CD.sub;$("#cdTimer").checked=!!CD.timer;$("#dlgClk").showModal();};
$("#clkOn").onchange=e=>clkSet(e.target.checked);
$("#clkPos").onchange=e=>{CLK.pos=e.target.value;clkSave();};$("#clkSize").onchange=e=>{CLK.size=e.target.value;clkSave();};$("#clkSec").onchange=e=>{CLK.sec=e.target.checked;clkSave();};
function cdFillInputs(){const sel=$("#cdIn"),keep=CD.input;sel.innerHTML='<option value="">Stay on the current program</option>';for(const i of X.inputs()){const o=document.createElement("option");o.value=i.name;o.textContent=i.name;sel.appendChild(o);}sel.value=keep||"";}
function cdSave(){store.set("cd",{on:CD.on,target:CD.target,start:CD.start,title:CD.title,sub:CD.sub,input:CD.input,timer:CD.timer,look:CD.look,sc:CD.sc});}
function cdBegin(target){if(window.TRMWO_PROOF&&window.TRMWO_PROOF.gate("cd",()=>cdBegin(target)))return;   // a last spelling check before it goes on air
  CD.title=$("#cdTitle").value.trim()||"Service begins in";CD.sub=$("#cdSub").value.trim();CD.input=$("#cdIn").value;CD.timer=$("#cdTimer").checked;
  CD.target=target;CD.start=Date.now();CD.on=true;CD.phase="count";CD.phaseAt=0;CD.shown=now();CD.test=false;cdSave();cdUi();
  toast("Countdown started. The program now shows the pre-service screen.",3500);
}
function cdUi(){const b=$("#cdSt");if(!b)return;if(!CD.on){b.hidden=true;return;}const r=Math.max(0,CD.target-Date.now());b.hidden=false;b.textContent=CD.phase==="count"?`Countdown running: ${cdFmt(r)} left (starts ${new Date(CD.target).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}).`:"Starting now…";}
function cdFmt(ms){const s=Math.max(0,Math.ceil(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s/60)%60;return h?`${h}:${p2(m)}:${p2(s%60)}`:`${p2(m)}:${p2(s%60)}`;}
$("#cdGoAt").onclick=()=>{const v=$("#cdAt").value;if(!v){toast("Pick the start time first.",3000);return;}const [h,m]=v.split(":").map(Number),d=new Date();d.setHours(h,m,0,0);if(d.getTime()<=Date.now()){toast("That time has already passed today. Pick a later time.",4000);return;}cdBegin(d.getTime());};
$("#cdGoMin").onclick=()=>{const n=Math.max(1,Math.min(240,+$("#cdMin").value||10));cdBegin(Date.now()+n*60000);};
$("#cdTest").onclick=()=>{cdBegin(Date.now()+15000);CD.test=true;CD.input="";CD.timer=false;};
$("#cdCancel").onclick=()=>{CD.on=false;CD.phase="";cdSave();cdUi();cdPauseMedia();toast("Countdown cancelled.",2000);};
function cdFinish(){
  if(CD.test){CD.test=false;return;}
  try{if(CD.input){const i=X.inputs().find(x=>x.name===CD.input);if(i){if(tx.active)finishTx();cutTo(i.id);}}
    if(CD.timer&&X.tmSections().length)tmGo(0,true);}catch(e){console.warn(e);}
}
function drawCountdown(ctx,W,H,t){
  if(!CD.on)return;const n=now();
  if(CD.phase==="count"&&CD.target-Date.now()<=0){CD.phase="now";CD.phaseAt=n;}
  if(CD.phase==="now"&&n-CD.phaseAt>6000){CD.phase="out";CD.phaseAt=n;cdFinish();}
  if(CD.phase==="out"&&n-CD.phaseAt>700){CD.on=false;CD.phase="";cdSave();cdUi();cdPauseMedia();return;}
  const rem=Math.max(0,CD.target-Date.now()),a=Math.max(0,Math.min(1,CD.phase==="out"?1-(n-CD.phaseAt)/700:Math.min(1,(n-CD.shown)/500)));
  if(CD.look!=="classic"){drawCdScene(ctx,W,H,a,n);return;}
  const F=s=>`800 ${s}px Barlow, "Segoe UI", system-ui, sans-serif`,F6=s=>`600 ${s}px Barlow, "Segoe UI", system-ui, sans-serif`;
  ctx.save();ctx.globalAlpha=a;
  const g=ctx.createRadialGradient(W/2,H*.45,H*.05,W/2,H*.5,H*.9);g.addColorStop(0,"#16346b");g.addColorStop(.55,"#0a1a38");g.addColorStop(1,"#040914");ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  const T=t/1000;for(let i=0;i<5;i++){const r=H*(.22+.1*i)+Math.sin(T*.4+i*1.7)*H*.02,cx=W*(.5+.38*Math.sin(T*.12+i*1.3)),cy=H*(.5+.3*Math.cos(T*.1+i*2.1));const q=ctx.createRadialGradient(cx,cy,0,cx,cy,r);q.addColorStop(0,"rgba(242,176,48,.07)");q.addColorStop(1,"rgba(242,176,48,0)");ctx.fillStyle=q;ctx.fillRect(0,0,W,H);}
  ctx.textAlign="center";ctx.textBaseline="middle";
  if(LOGO.complete&&LOGO.naturalWidth){const lh=H*.17,lw=lh*LOGO.naturalWidth/LOGO.naturalHeight;ctx.drawImage(LOGO,W/2-lw/2,H*.07,lw,lh);}
  if(CD.phase==="count"){
    ctx.fillStyle="#f2b030";ctx.font=F(H*.05);ctx.fillText(CD.title.toUpperCase(),W/2,H*.37);
    const last=rem<=10000,pulse=last?1+.05*Math.sin(n/110):1;ctx.save();ctx.translate(W/2,H*.53);ctx.scale(pulse,pulse);
    ctx.fillStyle=last?"#f2b030":"#fff";ctx.shadowColor="rgba(0,0,0,.5)";ctx.shadowBlur=H*.02;ctx.font=F(H*.24);ctx.fillText(cdFmt(rem),0,0);ctx.restore();
    if(CD.sub){ctx.fillStyle="rgba(255,255,255,.85)";ctx.font=F6(H*.045);ctx.fillText(CD.sub,W/2,H*.74);}
    const tot=Math.max(1,CD.target-CD.start),f=Math.max(0,Math.min(1,1-rem/tot));ctx.fillStyle="rgba(255,255,255,.12)";ctx.fillRect(W*.2,H*.88,W*.6,H*.008);ctx.fillStyle="#f2b030";ctx.fillRect(W*.2,H*.88,W*.6*f,H*.008);
  }else{
    const dt=(n-CD.phaseAt)/1000;
    if(dt<.45){ctx.fillStyle=`rgba(255,255,255,${.7*(1-dt/.45)})`;ctx.fillRect(0,0,W,H);}
    for(let i=0;i<3;i++){const u=((dt*.8+i/3)%1),r=H*(.1+.75*u);ctx.strokeStyle=`rgba(242,176,48,${.55*(1-u)})`;ctx.lineWidth=H*.012*(1-u)+1;ctx.beginPath();ctx.arc(W/2,H*.52,r,0,Math.PI*2);ctx.stroke();}
    const e=Math.min(1,dt/.6),c1=1.70158,c3=c1+1,sc=.55+.45*(1+c3*Math.pow(e-1,3)+c1*Math.pow(e-1,2));
    ctx.save();ctx.translate(W/2,H*.52);ctx.scale(sc,sc);ctx.font=F(H*.16);ctx.shadowColor="rgba(242,176,48,.6)";ctx.shadowBlur=H*.05;
    const cl=v=>Math.max(0,Math.min(1,v)),sw=((dt*.7)%1.4)-.2,gx=ctx.createLinearGradient(-W*.4,0,W*.4,0);gx.addColorStop(0,"#fff");gx.addColorStop(cl(sw-.12),"#fff");gx.addColorStop(cl(sw),"#f2b030");gx.addColorStop(cl(sw+.12),"#fff");gx.addColorStop(1,"#fff");
    ctx.fillStyle=gx;ctx.fillText("STARTING NOW",0,0);ctx.restore();
    if(CD.sub){ctx.globalAlpha=a*cl((dt-.5)*2);ctx.fillStyle="rgba(255,255,255,.9)";ctx.font=F6(H*.05);ctx.fillText(CD.sub,W/2,H*.72);}
  }
  ctx.globalAlpha=a;ctx.fillStyle="rgba(255,255,255,.6)";ctx.textAlign="left";ctx.font=F6(H*.034);ctx.fillText(timeOfDay(new Date(),false).join(" "),W*.03,H*.94);
  ctx.restore();
}
setInterval(()=>{if(CD.on&&$("#dlgClk").open)cdUi();},1000);
function cdLookInit(){
  const opt=a=>a.map(([v,n])=>`<option value="${v}">${n}</option>`).join("");
  $("#cdLook").innerHTML=Object.entries(CD_LOOKS).map(([v,L])=>`<option value="${v}">${L.n}</option>`).join("");
  $("#cdTheme").innerHTML=Object.entries(PR_THEMES).map(([v,t])=>`<option value="${v}">${t.n}</option>`).join("")+'<option value="church">My church colours (Overlays → Style)</option>';
  $("#cdBg").innerHTML=opt(PR_BG);$("#cdAnim").innerHTML=opt(PR_ANIM);$("#cdFont").innerHTML=Object.entries(PR_FONTS).map(([v,f])=>`<option value="${v}">${f.n}</option>`).join("");
  const ui=()=>{const sc=CD.sc;$("#cdLook").value=CD.look;$("#cdScn").hidden=CD.look==="classic";$("#cdTheme").value=(PR_THEMES[sc.theme]||sc.theme==="church")?sc.theme:"gold";$("#cdBg").value=sc.bg;$("#cdAnim").value=sc.anim;$("#cdFont").value=sc.font;$("#cdTstyle").value=sc.tstyle;
    $("#cdFx").checked=sc.fx!==false;$("#cdFrame").checked=sc.frame!==false;$("#cdLogo").checked=sc.logo!==false;
    $("#cdMediaRow").hidden=sc.bg!=="media";$("#cdMediaName").textContent=CDM.media?(CDM.media.name||CDM.media.kind)+" ("+CDM.media.kind+")":"No file chosen yet";};
  window._cdLookUi=ui;
  $("#cdLook").onchange=()=>{CD.look=$("#cdLook").value;if(CD.look!=="classic")cdApply(CD.look);cdSave();ui();};
  const bind=(id,key)=>$("#"+id).addEventListener("change",e=>{const v=e.target.type==="checkbox"?e.target.checked:e.target.value;CD.sc[key]=v;if(key==="theme"){const T=PR_THEMES[v];if(T){CD.sc.c1=T.c1;CD.sc.c2=T.c2;CD.sc.c3=T.c3;}}cdSave();ui();});
  bind("cdTheme","theme");bind("cdBg","bg");bind("cdAnim","anim");bind("cdFont","font");bind("cdTstyle","tstyle");bind("cdFx","fx");bind("cdFrame","frame");bind("cdLogo","logo");
  $("#cdFont").addEventListener("change",()=>{try{prFontsEnsure(cdScene());}catch{}});
  $("#cdMediaPick").onclick=()=>$("#cdMediaFile").click();
  $("#cdMediaFile").onchange=async e=>{const f=e.target.files&&e.target.files[0];e.target.value="";if(!f)return;
    if(!/^(image|video)\//.test(f.type)){toast("Please choose a picture or a video file.",3000);return;}
    if(f.size>400e6){toast("That file is over 400 MB. Please use a shorter or smaller one.",4000);return;}
    try{await idb.put("file:cdbg",{blob:f,type:f.type,name:f.name});}catch(er){toast("Couldn't save that file in the app: "+(er.message||er),4000);}
    try{if(CDM.media&&CDM.media.url)URL.revokeObjectURL(CDM.media.url);}catch{}
    CDM.media=prMediaMake(f,f.type);if(CDM.media)CDM.media.name=f.name;CD.sc.bg="media";cdSave();ui();toast("Background ready.",1800);};
  $("#cdMediaDel").onclick=async()=>{try{await idb.del("file:cdbg");}catch{}try{if(CDM.media&&CDM.media.url)URL.revokeObjectURL(CDM.media.url);}catch{}CDM.media=null;ui();};
  (async()=>{try{const r=await idb.get("file:cdbg");if(r&&r.blob){CDM.media=prMediaMake(r.blob,r.type);if(CDM.media)CDM.media.name=r.name||"";ui();}}catch{}})();
  $("#clkMore").addEventListener("click",ui);
  let ps=0;window.TRMWO_gate(()=>{const c=$("#cdPrev"),x=c.getContext("2d");if(!ps)ps=now();let e=(now()-ps)/1000;if(e>14){ps=now();e=0;}
    x.fillStyle="#0b0f14";x.fillRect(0,0,c.width,c.height);try{const P=Object.assign(cdScene(),{count:"min",mins:10});prFrame(x,c.width,c.height,"start",P,e,1,true);}catch(er){}},70,()=>$("#dlgClk").open&&CD.look!=="classic");
  ui();
}
try{cdLookInit();}catch(e){console.error("cd look",e);}
clkUi();

return {CLK,CD,CDM,p2,drawClockOv,clkSet,drawCountdown};
};
