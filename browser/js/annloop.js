/* Revival Studio: the announcements loop
 * Loaded before the app (see index.html). The app calls TRMWO_annloop() once.
 * An input ("Announcements loop") that turns through your slides on its own before and after the service: text slides (title + words),
 * your own pictures or flyers, and the giving details (from the Giving screen). A corner shows the time left to the service when a start
 * time is set; at that time the program cuts to the input you choose and the music stops. Music is any sound file input in the app,
 * played while the loop is on the program. The loop can also start itself at a set time.
 * Pictures are kept in the app's own storage (key "designs:loop:<id>"). */
window.TRMWO_annloop=function(X){
const $=X.$,store=X.store,toast=(...a)=>X.toast(...a),now=(...a)=>X.now(...a),sty=()=>X.sty(),oFont=(...a)=>X.oFont(...a);
const DEF={items:[{id:"w",kind:"text",title:"Welcome to the House of God",text:"We are glad you are here. The service begins shortly."},
  {id:"m",kind:"text",title:"Midweek service",text:"Join us every Wednesday at 6 PM for Bible study and prayer."},{id:"g",kind:"give"}],
  secs:8,svc:"",cutTo:"",music:"",startAt:"",thanks:"Thank you for worshipping with us. Go in peace."};
let C=Object.assign({},DEF,store.get("loopCfg",{}));
const L={pics:new Map(),onAir:false,fade:null,started:0,firedStart:"",firedSvc:"",prevT:0};
const save=()=>store.set("loopCfg",C);
const uid=()=>Math.random().toString(36).slice(2,8);
const items=()=>(C.items||[]).filter(it=>it.kind!=="pic"||L.pics.get(it.id));
/* pictures */
async function loadPics(){for(const it of C.items||[])if(it.kind==="pic"&&!L.pics.has(it.id)){try{const d=await X.idb().get("designs:loop:"+it.id);if(d){const im=new Image();im.src=d;await im.decode();L.pics.set(it.id,im);}}catch{}}}
function shrink(file){return new Promise((res,rej)=>{const im=new Image();im.onload=()=>{const m=1920,k=Math.min(1,m/Math.max(im.width,im.height)),c=document.createElement("canvas");c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext("2d").drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(im.src);res(c.toDataURL("image/jpeg",.86));};im.onerror=rej;im.src=URL.createObjectURL(file);});}
async function addPics(files){for(const f of files){try{const d=await shrink(f),id=uid();await X.idb().put("designs:loop:"+id,d);const im=new Image();im.src=d;await im.decode();L.pics.set(id,im);C.items.push({id,kind:"pic",name:f.name.slice(0,40)});}catch{toast("That picture could not be added: "+f.name,4000);}}save();list();}
/* time to the service */
function svcAt(){const m=/^(\d{1,2}):(\d{2})$/.exec(C.svc||"");if(!m)return null;const d=new Date();d.setHours(+m[1],+m[2],0,0);return d.getTime();}
function left(){const s=svcAt();if(!s)return null;const ms=s-Date.now();return ms>0&&ms<12*3600e3?ms:null;}
const fmt=ms=>{const s=Math.ceil(ms/1000),h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;return (h?h+":"+String(m).padStart(2,"0"):m)+":"+String(x).padStart(2,"0");};
/* the drawing */
const ease=x=>1-Math.pow(1-Math.max(0,Math.min(1,x)),3);
function rr(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect?ctx.roundRect(x,y,w,h,r):ctx.rect(x,y,w,h);}
function wrap(ctx,t,x,y,w,lh,max){const out=[];for(const para of String(t||"").split("\n")){let line="";for(const wd of para.split(/\s+/)){const tt=line?line+" "+wd:wd;if(ctx.measureText(tt).width>w&&line){out.push(line);line=wd;}else line=tt;}out.push(line);}
  out.slice(0,max).forEach((l,i)=>ctx.fillText(l,x,y+i*lh));return out.length;}
function bg(ctx,W,H,t,acc){const g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,"#0b1020");g.addColorStop(1,"#15213a");ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  ctx.save();ctx.globalAlpha=.16;ctx.fillStyle=acc;for(let i=0;i<3;i++){const r=H*(.45+.12*i),x=W*(.15+.35*i)+Math.sin(t/5200+i)*W*.04,y=H*(.8-.25*i)+Math.cos(t/6100+i)*H*.04;ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill();ctx.globalAlpha*=.7;}ctx.restore();}
function slide(ctx,W,H,it,a,acc,fam,u){
  if(it.kind==="pic"){const im=L.pics.get(it.id);if(!im)return;const k=Math.min(W/im.width,H/im.height),w=im.width*k,h=im.height*k;
    ctx.save();ctx.globalAlpha=.35;const kc=Math.max(W/im.width,H/im.height);if(window.TRMWO_BAL&&window.TRMWO_BAL.cheap())window.TRMWO_BAL.cheapBlur(ctx,im,0,0,im.width,im.height,(W-im.width*kc)/2,(H-im.height*kc)/2,im.width*kc,im.height*kc,30);else{ctx.filter="blur(30px)";ctx.drawImage(im,(W-im.width*kc)/2,(H-im.height*kc)/2,im.width*kc,im.height*kc);}ctx.restore();
    ctx.globalAlpha=a;ctx.drawImage(im,(W-w)/2,(H-h)/2,w,h);ctx.globalAlpha=1;return;}
  if(it.kind==="give"){const G=window.TRMWO_GIVE;if(!G)return;const keep={...G.G};G.G.mode="full";G.G.at=now()-2000;G.G.out=0;ctx.save();ctx.globalAlpha=a;G.drawGive(ctx,W,H);ctx.restore();Object.assign(G.G,keep);return;}
  const dy=(1-a)*30*u;ctx.save();ctx.globalAlpha=a;ctx.textBaseline="top";const x=W*.1,w=W*.8;
  let s=96*u;ctx.font=oFont(800,s,fam);while(s>40*u&&ctx.measureText(it.title||"").width>w){s-=2*u;ctx.font=oFont(800,s,fam);}
  ctx.fillStyle=acc;ctx.fillRect(x,H*.3-26*u+dy,110*u,8*u);ctx.fillStyle="#ffffff";ctx.fillText(it.title||"",x,H*.3+dy);
  ctx.font=oFont(500,46*u,fam);ctx.fillStyle="#d7deea";wrap(ctx,it.text||"",x,H*.3+s*1.35+dy,w,62*u,5);ctx.restore();}
function draw(ctx,W,H){const t=now(),st=sty(),acc=st.acc||"#f2b134",fam=st.fam,u=H/1080,its=items();
  bg(ctx,W,H,t,acc);
  if(its.length){const per=Math.max(3,+C.secs||8)*1000,el=t-(L.started||t),i=Math.floor(el/per)%its.length,f=(el%per)/per,a=Math.min(ease(f*per/700),ease((1-f)*per/600));
    slide(ctx,W,H,its[i],Math.max(0,a),acc,fam,u);
    its.forEach((_,j)=>{ctx.fillStyle=j===i?acc:"rgba(255,255,255,.28)";ctx.beginPath();ctx.arc(W/2+(j-(its.length-1)/2)*26*u,H-42*u,(j===i?7:5)*u,0,7);ctx.fill();});}
  // the time left to the service, or the thank-you line after it
  const ms=left();ctx.textBaseline="middle";
  if(ms!=null){const lab="Service begins in",tm=fmt(ms);ctx.font=oFont(600,26*u,fam);const lw=ctx.measureText(lab).width;ctx.font=oFont(800,54*u,fam);const tw=ctx.measureText(tm).width;
    const w=Math.max(lw,tw)+56*u,h=118*u,x=W-w-44*u,y=40*u;ctx.fillStyle="rgba(8,11,18,.78)";rr(ctx,x,y,w,h,18*u);ctx.fill();ctx.fillStyle=acc;rr(ctx,x,y,8*u,h,[18*u,0,0,18*u]);ctx.fill();
    ctx.textAlign="center";ctx.fillStyle="#cfd6e0";ctx.font=oFont(600,26*u,fam);ctx.fillText(lab,x+w/2+4*u,y+32*u);ctx.fillStyle="#ffffff";ctx.font=oFont(800,54*u,fam);ctx.fillText(tm,x+w/2+4*u,y+78*u);ctx.textAlign="left";}
  else if(C.thanks&&svcAt()&&Date.now()>svcAt()){ctx.font=oFont(600,32*u,fam);ctx.fillStyle="#cfd6e0";ctx.textAlign="center";ctx.fillText(C.thanks,W/2,74*u);ctx.textAlign="left";}
}
/* music, start and the cut at service time */
const loopInp=()=>X.inputs().find(i=>i.type==="loop");
const musicInp=()=>C.music?X.inputs().find(i=>i.type==="audio"&&i.name===C.music):null;
function fadeTo(el,target,ms,then){clearInterval(L.fade);const v0=el.volume,t0=Date.now();L.fade=setInterval(()=>{const k=Math.min(1,(Date.now()-t0)/ms);el.volume=Math.max(0,Math.min(1,v0+(target-v0)*k));if(k>=1){clearInterval(L.fade);if(then)then();}},60);}
function tick(){const li=loopInp();if(!li)return;const on=X.programId()===li.id;
  if(on&&!L.onAir){L.onAir=true;L.started=now();const m=musicInp();if(m&&m.media){m.media.loop=true;m.media.volume=0;m.media.play().catch(()=>{});fadeTo(m.media,1,2500);}}
  if(!on&&L.onAir){L.onAir=false;const m=musicInp();if(m&&m.media)fadeTo(m.media,0,2000,()=>{try{m.media.pause();}catch{}});}
  const hm=new Date().toTimeString().slice(0,5),day=new Date().toDateString();
  if(C.startAt&&hm===C.startAt&&L.firedStart!==day+C.startAt&&!on){L.firedStart=day+C.startAt;X.cutTo(li.id);toast("The announcements loop started by itself ("+C.startAt+").",5000);}
  if(on&&C.svc&&C.cutTo&&hm===C.svc&&L.firedSvc!==day+C.svc){L.firedSvc=day+C.svc;const to=X.inputs().find(i=>String(i.id)===String(C.cutTo));if(to){X.cutTo(to.id);toast("Service time: cut to "+to.name+".",5000);}}
}
setInterval(tick,500);
/* the settings dialog (the gear on the loop's tile, or Find) */
let dlg=null;
function css(){if(document.getElementById("loopCss"))return;const s=document.createElement("style");s.id="loopCss";s.textContent=
"#dlgLoop{width:min(760px,calc(100vw - 24px));background:var(--panel);color:var(--fg);border:1px solid var(--line-2);border-radius:12px;padding:16px}#dlgLoop::backdrop{background:#000a}"+
"#dlgLoop h3{margin:0 0 6px}#dlgLoop .li{display:grid;grid-template-columns:auto 1fr auto;gap:6px 10px;align-items:start;border:1px solid var(--line-2);border-radius:8px;padding:8px;margin:6px 0}"+
"#dlgLoop .li .k{font:700 11px system-ui;color:var(--gold);text-transform:uppercase;letter-spacing:.06em;padding-top:6px;width:58px}#dlgLoop .li .b{display:flex;gap:4px}"+
"#dlgLoop .grid{display:grid;grid-template-columns:auto 1fr;gap:8px 12px;align-items:center;margin:10px 0}#dlgLoop textarea{min-height:44px}";document.head.appendChild(s);}
function build(){if(dlg)return;css();dlg=document.createElement("dialog");dlg.id="dlgLoop";
  dlg.innerHTML=`<h3>Announcements loop</h3><div class="hint">Turns through these slides on its own while the loop is on the program, before and after the service.</div>
  <canvas id="lpPrev" width="480" height="270" style="width:100%;max-width:480px;border-radius:8px;display:block;margin:8px 0"></canvas>
  <div id="lpList"></div>
  <div class="line wrap" style="gap:8px"><button class="btn sm" id="lpAddT" type="button">+ Text slide</button><button class="btn sm" id="lpAddP" type="button">+ Pictures or flyers…</button><button class="btn sm" id="lpAddG" type="button">+ Giving details</button><input type="file" id="lpFile" accept="image/*" multiple hidden></div>
  <div class="grid">
    <label>Each slide</label><span class="line" style="margin:0;gap:8px"><input class="inp" id="lpSecs" type="number" min="3" max="60" style="width:80px"> seconds</span>
    <label>Service starts at</label><span class="line wrap" style="margin:0;gap:8px"><input class="inp" id="lpSvc" type="time" style="width:130px"><span class="hint" style="margin:0">shows the time left in the corner</span></span>
    <label>At that time, cut to</label><select class="inp" id="lpCut"></select>
    <label>Music</label><select class="inp" id="lpMusic"></select>
    <label>Start the loop at</label><span class="line wrap" style="margin:0;gap:8px"><input class="inp" id="lpStart" type="time" style="width:130px"><span class="hint" style="margin:0">optional: puts the loop on the program by itself</span></span>
    <label>After the service</label><input class="inp" id="lpThanks" maxlength="90">
  </div>
  <div class="line" style="justify-content:flex-end;gap:8px"><button class="btn" id="lpClose" type="button">Close</button><button class="btn primary" id="lpGo" type="button">Put the loop on the program</button></div>`;
  document.body.appendChild(dlg);
  $("#lpClose").onclick=()=>dlg.close();dlg.addEventListener("close",()=>{cancelAnimationFrame(L.prevT);L.prevT=0;});
  $("#lpAddT").onclick=()=>{C.items.push({id:uid(),kind:"text",title:"New announcement",text:"Your words here."});save();list();};
  $("#lpAddG").onclick=()=>{C.items.push({id:uid(),kind:"give"});save();list();};
  $("#lpAddP").onclick=()=>$("#lpFile").click();$("#lpFile").onchange=e=>{const f=[...e.target.files];e.target.value="";if(f.length)addPics(f);};
  $("#lpGo").onclick=()=>{let li=loopInp();if(!li)li=X.addBuiltin("loop");if(li){X.cutTo(li.id);dlg.close();}};
  const opts=()=>{C.secs=Math.max(3,Math.min(60,+$("#lpSecs").value||8));C.svc=$("#lpSvc").value;C.cutTo=$("#lpCut").value;C.music=$("#lpMusic").value;C.startAt=$("#lpStart").value;C.thanks=$("#lpThanks").value.trim();save();};
  for(const id of ["#lpSecs","#lpSvc","#lpCut","#lpMusic","#lpStart","#lpThanks"]){$(id).addEventListener("input",opts);$(id).addEventListener("change",opts);}}
function list(){const box=$("#lpList");box.innerHTML="";
  C.items.forEach((it,i)=>{const row=document.createElement("div");row.className="li";const k=document.createElement("span");k.className="k";k.textContent={text:"Text",pic:"Picture",give:"Giving"}[it.kind];
    const mid=document.createElement("div"),b=document.createElement("div");b.className="b";
    if(it.kind==="text"){const ti=Object.assign(document.createElement("input"),{className:"inp",value:it.title||"",maxLength:70});ti.setAttribute("aria-label","Title");
      const tx=Object.assign(document.createElement("textarea"),{className:"inp",value:it.text||"",maxLength:260});tx.setAttribute("aria-label","Words");tx.style.width="100%";ti.style.width="100%";
      ti.oninput=()=>{it.title=ti.value;save();};tx.oninput=()=>{it.text=tx.value;save();};mid.append(ti,tx);}
    else if(it.kind==="pic")mid.textContent=(it.name||"Picture")+(L.pics.get(it.id)?"":" (still loading)");
    else mid.textContent="The accounts, message and QR code from Graphics → Giving screen";
    const mk=(t,lab,f)=>{const x=document.createElement("button");x.type="button";x.className="btn sm";x.textContent=t;x.title=lab;x.setAttribute("aria-label",lab);x.onclick=f;b.appendChild(x);};
    mk("↑","Move up",()=>{if(i>0){[C.items[i-1],C.items[i]]=[C.items[i],C.items[i-1]];save();list();}});
    mk("↓","Move down",()=>{if(i<C.items.length-1){[C.items[i+1],C.items[i]]=[C.items[i],C.items[i+1]];save();list();}});
    mk("✕","Remove",()=>{C.items.splice(i,1);if(it.kind==="pic"){L.pics.delete(it.id);X.idb().del("designs:loop:"+it.id).catch(()=>{});}save();list();});
    row.append(k,mid,b);box.appendChild(row);});
  if(!C.items.length)box.innerHTML='<div class="hint">No slides yet. Add text, pictures or the giving details.</div>';}
function selects(){const ins=X.inputs().filter(i=>i.type!=="loop"&&i.type!=="audio"&&i.type!=="audioin");
  $("#lpCut").innerHTML='<option value="">(do not cut)</option>'+ins.map(i=>`<option value="${i.id}">${String(i.name).replace(/[<&>"]/g,"")}</option>`).join("");$("#lpCut").value=C.cutTo||"";
  const au=X.inputs().filter(i=>i.type==="audio");$("#lpMusic").innerHTML='<option value="">(no music)</option>'+au.map(i=>`<option>${String(i.name).replace(/[<&>"]/g,"")}</option>`).join("");$("#lpMusic").value=C.music||"";
  if(!au.length)$("#lpMusic").title="Add a sound file input first (Add input → Audio file), then pick it here.";}
function preview(){const c=$("#lpPrev");if(!c||!dlg.open)return;draw(c.getContext("2d"),c.width,c.height);L.prevT=requestAnimationFrame(preview);}
async function open(){build();await loadPics();$("#lpSecs").value=C.secs;$("#lpSvc").value=C.svc||"";$("#lpStart").value=C.startAt||"";$("#lpThanks").value=C.thanks||"";
  list();selects();if(!L.started)L.started=now();dlg.showModal();preview();}
loadPics();
return {draw:(ctx,W,H)=>{if(!L.started)L.started=now();draw(ctx,W,H);},open,cfg:()=>C};
};
