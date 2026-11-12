/* TRMWO Service App: graphics over the program
 * Loaded before the app (see index.html). The app calls TRMWO_graphics() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_graphics=function(X){
const store=X.store,LOGO=X.LOGO,idb=X.idb,BBPV=X.BBPV,BB=X.BB;
const openDrawer=(...a)=>X.openDrawer(...a),now=(...a)=>X.now(...a),sndPlay=(...a)=>X.sndPlay(...a),$=X.$,rbb=(...a)=>X.rbb(...a),rstBtn=(...a)=>X.rstBtn(...a),toast=(...a)=>X.toast(...a);
/* ---------- graphics: up to 8 images over the program ---------- */
const GFX_POS={tl:"Top left",tr:"Top right",bl:"Bottom left",br:"Bottom right",c:"Centre",full:"Full screen (frame / theme)"};
const GFX_N=8;
function gfxDefault(i){return {anim:"fade",idle:"none",spd:50,name:i===0?"Church logo":"",pos:i===0?"tr":"tr",size:i===0?9:15,opacity:100,proj:false,builtin:i===0?"logo":"",has:i===0};}

if(!Array.isArray(X.gfx())||X.gfx().length!==GFX_N)X.set_gfx(Array.from({length:GFX_N},(_,i)=>gfxDefault(i)));
const gfxRt=Array.from({length:GFX_N},()=>({img:null,on:false,t:-1e9,url:""}));
const GOCC={tl:0,tr:0};
const gfxSave=()=>store.set("gfx",X.gfx());
function gfxLoadImage(i){
  const g=X.gfx()[i],rt=gfxRt[i];rt.img=null;rt.url="";
  const set=url=>{if(!url){g.has=false;renderGfx();return;}const im=new Image();im.onload=()=>{rt.img=im;rt.url=url;renderGfx();};im.onerror=()=>{g.has=false;renderGfx();};im.src=url;};
  if(g.builtin==="logo")set(LOGO.src);
  else if(g.has)idb.get("gfx:"+i).then(set).catch(()=>set(""));
  else renderGfx();
}
function gfxToggle(i){
  const g=X.gfx()[i],rt=gfxRt[i];
  if(!g.has||!rt.img){openDrawer("graphics");gfxFocus(i);return;}
  rt.on=!rt.on;rt.t=now();renderGfx();
  X.snd().forEach((s,k)=>{if(s.has&&s.link===i&&X.sndRt()[k].on!==rt.on)sndPlay(k,rt.on);});
}
function gfxFocus(i){setTimeout(()=>{const el=$(`.gslot[data-i="${i}"]`);if(el){el.scrollIntoView({block:"center"});el.classList.remove("flash");void el.offsetWidth;el.classList.add("flash");}},60);}
function gfxAlpha(rt){const d=Math.min(1,(now()-rt.t)/350);return rt.on?d:1-d;}
const GFX_ANIM={fade:"Fade (soft)",none:"None: appears and disappears at once",slide:"Slide in from the side",rise:"Rise up",drop:"Drop down",pop:"Zoom pop",bounce:"Bounce down",flip:"Flip",wipe:"Wipe across",spin:"Spin in",lightleak:"Light leak (warm glow sweeps over it)",glass:"Glass (frosted, then a shine)",puzzle:"Puzzle (pieces come together)",thunder:"Thunder (flash and flicker)"};
const GFX_IDLE={none:"Static: no movement",float:"Gentle float",pulse:"Pulse",sway:"Sway",breathe:"Breathe (fade in and out)",glow:"Glow",spin:"Slow spin"};
/* ---- extra animation effects (used by lower thirds, graphics and the program transitions) ---- */
const NEWFX={lightleak:1,glass:1,puzzle:1,thunder:1};
const fxRand=i=>((Math.imul(i+1,2654435761)>>>0)%1000)/1000;
// before the picture is drawn: may fade, blur, clip or shake it; returns the opacity to use
function fxNewBefore(ctx,an,u,out,x,y,w,h){
  const e=out?u*u*u:1-Math.pow(1-u,3);
  if(an==="glass"){const bl=(1-e)*Math.max(5,w*.025);if(bl>.4)ctx.filter="blur("+bl.toFixed(1)+"px)";const sc=.94+.06*e,cx=x+w/2,cy=y+h/2;ctx.translate(cx,cy);ctx.scale(sc,sc);ctx.translate(-cx,-cy);return e;}
  if(an==="puzzle"){const cols=6,rows=4,tw=w/cols,th=h/rows;ctx.beginPath();for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){const k=fxRand(r*cols+c),lt=Math.max(0,Math.min(1,e*1.7-k*.7));if(lt>0){const s=.5+.5*lt,cx=x+(c+.5)*tw,cy=y+(r+.5)*th;ctx.rect(cx-tw*s/2-.5,cy-th*s/2-.5,tw*s+1,th*s+1);}}ctx.clip();return 1;}
  if(an==="thunder"){const f=Math.sin(e*46)*.5+.5,on=e>=.72||f>.42;ctx.translate((1-e)*w*.012*Math.sin(e*95),0);return on?Math.max(.6,e):.12;}
  return e;   // light leak: a soft fade; the glow is added afterwards
}
// after the picture: glow, shine, flash and lightning on top (drawn without any move or clip)
function fxNewAfter(ctx,an,u,out,x,y,w,h){
  const g=Math.sin(Math.PI*Math.max(0,Math.min(1,u)));if(g<=.02)return;const e=out?u*u*u:1-Math.pow(1-u,3);
  ctx.save();ctx.filter="none";ctx.globalAlpha=1;
  if(an==="lightleak"){ctx.beginPath();ctx.rect(x-w*.06,y-h*.12,w*1.12,h*1.24);ctx.clip();ctx.globalCompositeOperation="lighter";
    const px=x+w*(out?1-u:u),R=Math.max(w,h)*.75;for(const [dx,col,a] of [[0,"255,160,60",.6],[-.25,"255,70,120",.38],[.22,"255,220,120",.3]]){const cx=px+dx*w,gr=ctx.createRadialGradient(cx,y+h*.5,0,cx,y+h*.5,R);gr.addColorStop(0,`rgba(${col},${(a*g).toFixed(3)})`);gr.addColorStop(1,`rgba(${col},0)`);ctx.fillStyle=gr;ctx.fillRect(x-w*.1,y-h*.2,w*1.2,h*1.4);}}
  else if(an==="glass"){ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();const pos=out?1-u:u;ctx.translate(x+w/2,y+h/2);ctx.rotate(-.35);const bw=w*.28,cx=(pos*1.7-.85)*w,gr=ctx.createLinearGradient(cx-bw,0,cx+bw,0);
    gr.addColorStop(0,"rgba(255,255,255,0)");gr.addColorStop(.5,`rgba(255,255,255,${(.55*g).toFixed(3)})`);gr.addColorStop(1,"rgba(255,255,255,0)");ctx.fillStyle=gr;ctx.fillRect(cx-bw,-h*2,bw*2,h*4);}
  else if(an==="thunder"){const fl=(Math.sin(e*58)*.5+.5)>.8?1:0,a=fl*(1-e)*.75;
    if(a>.02){ctx.globalCompositeOperation="lighter";ctx.fillStyle=`rgba(210,225,255,${a.toFixed(3)})`;ctx.fillRect(x-w*.05,y-h*.1,w*1.1,h*1.2);}
    if(e<.6){const seg=7,seed=Math.floor(e*16);ctx.globalCompositeOperation="lighter";ctx.lineJoin="round";ctx.shadowColor="rgba(150,190,255,.95)";ctx.shadowBlur=h*.12;ctx.strokeStyle="rgba(235,243,255,.95)";ctx.lineWidth=Math.max(2,h*.035);ctx.beginPath();
      let bx=x+w*(.3+.4*fxRand(seed)),by=y-h*.7;ctx.moveTo(bx,by);for(let i=1;i<=seg;i++){bx+=(fxRand(seed*13+i)-.5)*w*.16;by=y-h*.7+(h*1.0)*i/seg;ctx.lineTo(bx,by);}ctx.stroke();}}
  ctx.restore();
}
const gfxOb=u=>{const c=1.70158;return 1+(c+1)*Math.pow(u-1,3)+c*Math.pow(u-1,2);};
const gfxBo=u=>{const n=7.5625,d=2.75;if(u<1/d)return n*u*u;if(u<2/d)return n*(u-=1.5/d)*u+.75;if(u<2.5/d)return n*(u-=2.25/d)*u+.9375;return n*(u-=2.625/d)*u+.984375;};
// moves/scales the canvas for the entrance or exit; returns the opacity factor. u: 0 hidden .. 1 shown. Everything is restored by the caller's save/restore.
function gfxFx(ctx,an,u,out,x,y,w,h,W,H){
  const e=out?u*u*u:1-Math.pow(1-u,3),cx=x+w/2,cy=y+h/2;
  switch(an){
    case "slide":{const dir=cx<W/2?-1:1,dist=dir<0?x+w:W-x;ctx.translate(dir*dist*(1-e),0);return 1;}
    case "rise":ctx.translate(0,h*1.8*(1-e));return e;
    case "drop":ctx.translate(0,-h*1.8*(1-e));return e;
    case "pop":{const sc=.4+.6*(out?e:gfxOb(e));ctx.translate(cx,cy);ctx.scale(sc,sc);ctx.translate(-cx,-cy);return Math.min(1,e*1.6);}
    case "bounce":ctx.translate(0,-(y+h)*(1-(out?e:gfxBo(e))));return Math.min(1,e*4);
    case "flip":{const sx=Math.max(.001,Math.cos((1-e)*Math.PI/2));ctx.translate(cx,cy);ctx.scale(sx,1);ctx.translate(-cx,-cy);return e;}
    case "wipe":ctx.beginPath();ctx.rect(x-4,y-4,(w+8)*e,h+8);ctx.clip();return 1;
    case "spin":{ctx.translate(cx,cy);ctx.rotate(-(1-e)*Math.PI*2);ctx.scale(Math.max(.01,e),Math.max(.01,e));ctx.translate(-cx,-cy);return e;}
    case "lightleak":case "glass":case "puzzle":case "thunder":return fxNewBefore(ctx,an,u,out,x,y,w,h);
    default:return e;
  }
}
// draws every visible graphic; full-screen frames first so logos sit on top
function drawGfx(ctx,W,H,forProj){
  GOCC.tl=GOCC.tr=0;if(!forProj)for(let i=0;i<GFX_N;i++)(X.PVPASS()?BBPV:BB)["g"+i]=null;
  const order=[...X.gfx().keys()].sort((a,b)=>(X.gfx()[b].pos==="full")-(X.gfx()[a].pos==="full"));
  for(const i of order){
    const g=X.gfx()[i],rt=gfxRt[i];if(!rt.img)continue;if(forProj&&!g.proj)continue;
    const an=g.anim||"fade",spd=Math.max(10,g.spd==null?50:g.spd),dur=22500/spd,d=Math.min(1,(now()-rt.t)/dur),u=rt.on?d:1-d;
    const vis=an==="none"?(rt.on?1:0):u;if(vis<=0)continue;
    const im=rt.img,fw=im.naturalWidth||im.width||1,fh=im.naturalHeight||im.height||1;
    // crop (left, right, top, bottom, in % of the image)
    const sx=fw*(g.cl||0)/100,sy=fh*(g.ct||0)/100,iw=Math.max(1,fw*(1-((g.cl||0)+(g.cr||0))/100)),ih=Math.max(1,fh*(1-((g.ct||0)+(g.cb||0))/100));
    const full=g.pos==="full";let x=0,y=0,w=W,h=H;
    if(!full){w=W*g.size/100;h=w*ih/iw;const m=W*.025;x=g.pos==="tl"||g.pos==="bl"?m:g.pos==="c"?(W-w)/2:W-w-m;y=g.pos==="tl"||g.pos==="tr"?m:g.pos==="c"?(H-h)/2:H-h-m;x+=(g.dx||0)*W;y+=(g.dy||0)*H;}
    ctx.save();
    const fa=an==="none"?1:an==="fade"?u:gfxFx(ctx,an,u,!rt.on,x,y,w,h,W,H);
    let ia=1;const idle=g.idle||"none";
    if(idle!=="none"&&!full){const t=now()/1000,sp=spd/50,cx=x+w/2,cy=y+h/2;
      if(idle==="float")ctx.translate(0,Math.sin(t*1.3*sp)*h*.07);
      else if(idle==="pulse"){const k=1+.06*Math.sin(t*2.6*sp);ctx.translate(cx,cy);ctx.scale(k,k);ctx.translate(-cx,-cy);}
      else if(idle==="sway"){ctx.translate(cx,cy);ctx.rotate(.06*Math.sin(t*1.6*sp));ctx.translate(-cx,-cy);}
      else if(idle==="spin"){ctx.translate(cx,cy);ctx.rotate(t*.9*sp);ctx.translate(-cx,-cy);}
      else if(idle==="breathe")ia=.7+.3*(.5+.5*Math.sin(t*1.8*sp));
      else if(idle==="glow"){ctx.shadowColor="rgba(255,255,255,.95)";ctx.shadowBlur=w*.1*(.55+.45*Math.sin(t*2.2*sp));}
    }
    ctx.globalAlpha=Math.max(0,Math.min(1,fa*ia*(g.opacity/100)));
    ctx.drawImage(im,sx,sy,iw,ih,x,y,w,h);
    ctx.restore();ctx.globalAlpha=1;
    if(NEWFX[an]&&u<1)fxNewAfter(ctx,an,u,!rt.on,x,y,w,h);
    if(full)continue;
    if(!forProj)rbb("g"+i,x,y,w,h);
    if(!forProj&&vis>.5){if(g.pos==="tl")GOCC.tl=Math.max(GOCC.tl,y+h);if(g.pos==="tr")GOCC.tr=Math.max(GOCC.tr,y+h);}
  }
}
function renderGfx(){
  // on-air chips
  const chips=$("#gfxChips");chips.innerHTML="";
  X.gfx().forEach((g,i)=>{
    const rt=gfxRt[i],b=document.createElement("button");b.type="button";
    const ready=g.has&&rt.img;
    b.className="gchip"+(ready?"":" empty")+(rt.on?" onair":"");
    b.setAttribute("aria-pressed",String(rt.on));
    b.title=ready?`${g.name||"Graphic "+(i+1)}: ${rt.on?"on air, click to hide":"click to show"}`:`Slot ${i+1} is empty: click to add an image`;
    if(ready){b.style.backgroundImage=`url("${rt.url}")`;b.innerHTML=`<span class="gn">${i+1}</span>`;}else b.textContent="+";
    b.onclick=()=>gfxToggle(i);chips.appendChild(b);
  });
  const anyOn=gfxRt.some(r=>r.on);const rb=$('.rail [data-open="graphics"]');rb.querySelector(".dot")?.remove();if(anyOn)rb.insertAdjacentHTML("beforeend",'<span class="dot" aria-label="on air"></span>');
  if(!$("#drawer").hidden&&X.drawerKey()==="graphics")renderGfxDrawer();
}
let gfxPick=-1;
// Graphics: one graphic's settings at a time, picked from small tabs with each graphic's picture and name
let gfxSel=+store.get("gfxSel",0)||0;
function gfxTabs(){
  const box=$("#gSlots");if(!box)return;let bar=$("#gfxTabs");if(!bar){bar=document.createElement("div");bar.id="gfxTabs";bar.className="pgbar pills";box.before(bar);}
  gfxSel=Math.max(0,Math.min(X.gfx().length-1,gfxSel));box.dataset.pg=gfxSel;bar.innerHTML="";
  X.gfx().forEach((g,i)=>{const b=document.createElement("button");b.type="button";const rt=gfxRt[i],ready=g.has&&rt.img;
    b.innerHTML=(ready&&rt.img.src?`<img src="${rt.img.src}" alt="">`:"")+(i+1)+(g.name?" · "+String(g.name).replace(/[<&]/g,"").slice(0,16):"")+(rt.on?" ●":"");
    b.classList.toggle("on",i===gfxSel);b.title=g.name||"Graphic "+(i+1);b.onclick=()=>{gfxSel=i;store.set("gfxSel",i);gfxTabs();};bar.appendChild(b);});
}
function renderGfxDrawer(){
  setTimeout(gfxTabs,0);
  const box=$("#gSlots");const focusId=document.activeElement?.id;box.innerHTML="";
  X.gfx().forEach((g,i)=>{
    const rt=gfxRt[i],ready=g.has&&rt.img;
    const el=document.createElement("div");el.className="gslot"+(rt.on?" onair":"");el.dataset.i=i;
    el.innerHTML=`<div class="gth">${ready?"":i+1}</div>
      <div class="gtop"><input class="inp" id="g${i}name" placeholder="Name, e.g. Giving QR code" aria-label="Graphic ${i+1} name"><button class="btn sm" data-a="pick">${ready?"Change image":"Choose image"}</button>${ready&&!g.builtin?'<button class="btn sm" data-a="rm">Remove</button>':""}</div>
      <div class="gopts">
        <label class="field"><span>Position</span><select class="inp" id="g${i}pos">${Object.entries(GFX_POS).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></label>
        <label class="field"${g.pos==="full"?" hidden":""}><span>Size <output>${g.size}%</output></span><input type="range" id="g${i}size" min="3" max="60" value="${g.size}"></label>
        <label class="field"><span>Opacity <output>${g.opacity}%</output></span><input type="range" id="g${i}op" min="10" max="100" value="${g.opacity}"></label>
        <label class="field"><span>When it appears and leaves</span><select class="inp" id="g${i}an">${Object.entries(GFX_ANIM).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></label>
        <label class="field"${g.pos==="full"?" hidden":""}><span>While it is on the program</span><select class="inp" id="g${i}idle">${Object.entries(GFX_IDLE).map(([k,v])=>`<option value="${k}">${v}</option>`).join("")}</select></label>
        <label class="field"><span>Animation speed <output>${g.spd==null?50:g.spd}</output></span><input type="range" id="g${i}spd" min="10" max="100" value="${g.spd==null?50:g.spd}"></label>
        <details class="gcrop"${(g.cl||g.cr||g.ct||g.cb)?" open":""}><summary>Crop</summary>${[["cl","Left"],["cr","Right"],["ct","Top"],["cb","Bottom"]].map(([k,l])=>`<label class="field"><span>${l} <output>${g[k]||0}%</output></span><input type="range" data-crop="${k}" min="0" max="45" step="0.5" value="${g[k]||0}"></label>`).join("")}</details>
        <label class="check"><input type="checkbox" id="g${i}proj"> Also on projector</label>
        <button class="btn sm ${rt.on?"red":"primary"}" data-a="toggle" ${ready?"":"disabled"}>${rt.on?"Hide":"Show"}</button>
      </div>`;
    if(ready)el.querySelector(".gth").style.backgroundImage=`url("${rt.url}")`;
    const nm=el.querySelector(`#g${i}name`);nm.value=g.name;nm.oninput=()=>{g.name=nm.value;gfxSave();};nm.onchange=renderGfx;
    const pos=el.querySelector(`#g${i}pos`);pos.value=g.pos;pos.onchange=()=>{g.pos=pos.value;gfxSave();renderGfxDrawer();};
    const sz=el.querySelector(`#g${i}size`);sz.oninput=()=>{g.size=+sz.value;sz.previousElementSibling.querySelector("output").textContent=g.size+"%";gfxSave();};
    const op=el.querySelector(`#g${i}op`);op.oninput=()=>{g.opacity=+op.value;op.previousElementSibling.querySelector("output").textContent=g.opacity+"%";gfxSave();};
    const an=el.querySelector(`#g${i}an`);an.value=g.anim||"fade";an.onchange=()=>{g.anim=an.value;gfxSave();};
    const idl=el.querySelector(`#g${i}idle`);idl.value=g.idle||"none";idl.onchange=()=>{g.idle=idl.value;gfxSave();};
    const sp=el.querySelector(`#g${i}spd`);sp.oninput=()=>{g.spd=+sp.value;sp.previousElementSibling.querySelector("output").textContent=g.spd;gfxSave();};sp.ondblclick=()=>{sp.value=50;sp.oninput();};
    const pj=el.querySelector(`#g${i}proj`);pj.checked=g.proj;pj.onchange=()=>{g.proj=pj.checked;gfxSave();};
    el.querySelectorAll("[data-crop]").forEach(r=>{r.oninput=()=>{g[r.dataset.crop]=+r.value;r.previousElementSibling.querySelector("output").textContent=r.value+"%";gfxSave();};r.ondblclick=()=>{r.value=0;r.oninput();};});
    sz.ondblclick=()=>{sz.value=gfxDefault(i).size;sz.oninput();};op.ondblclick=()=>{op.value=100;op.oninput();};
    el.querySelector(".gopts").appendChild(rstBtn("Reset this graphic: size, opacity, crop, position and animation",()=>{const d=gfxDefault(i);Object.assign(g,{size:d.size,opacity:100,cl:0,cr:0,ct:0,cb:0,dx:0,dy:0,anim:"fade",idle:"none",spd:50});gfxSave();renderGfxDrawer();toast("Graphic reset.",1400);}));
    el.querySelector('[data-a="pick"]').onclick=()=>{gfxPick=i;$("#gFile").click();};
    const rm=el.querySelector('[data-a="rm"]');if(rm)rm.onclick=()=>{rt.on=false;X.gfx()[i]={...gfxDefault(i),builtin:"",has:false,name:""};gfxSave();idb.put("gfx:"+i,"").catch(()=>{});rt.img=null;rt.url="";renderGfx();renderGfxDrawer();};
    el.querySelector('[data-a="toggle"]').onclick=()=>gfxToggle(i);
    box.appendChild(el);
  });
  if(focusId){const f=document.getElementById(focusId);f&&f.focus();}
}
// keep images a sensible size so saving stays fast
function shrinkImage(file){return new Promise((res,rej)=>{
  const url=URL.createObjectURL(file),im=new Image();
  im.onload=()=>{const max=2560,sc=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight));
    if(sc===1&&file.size<3e6){const fr=new FileReader();fr.onload=()=>res(fr.result);fr.onerror=rej;fr.readAsDataURL(file);URL.revokeObjectURL(url);return;}
    const c=document.createElement("canvas");c.width=Math.round(im.naturalWidth*sc);c.height=Math.round(im.naturalHeight*sc);c.getContext("2d").drawImage(im,0,0,c.width,c.height);
    URL.revokeObjectURL(url);res(c.toDataURL("image/png"));};
  im.onerror=()=>{URL.revokeObjectURL(url);rej(new Error("that file isn't an image this browser can open"));};im.src=url;});}
$("#gFile").onchange=async e=>{
  const f=e.target.files[0];e.target.value="";if(!f||gfxPick<0)return;const i=gfxPick;
  try{const data=await shrinkImage(f);await idb.put("gfx:"+i,data);
    const g=X.gfx()[i];g.builtin="";g.has=true;if(!g.name)g.name=f.name.replace(/\.[^.]+$/,"").slice(0,30);
    if(/frame|theme|overlay|border|background/i.test(f.name)&&g.pos!=="full")g.pos="full";
    gfxSave();gfxLoadImage(i);toast(`Graphic ${i+1} is ready. Click its button on the On air card to show it.`,3000);}
  catch(err){toast("Couldn't use that image: "+err.message,5000);}
};
async function gfxSnapshot(withImages){
  const cfg=X.gfx().map(g=>({...g}));if(!withImages)return {cfg};
  const imgs={};for(let i=0;i<GFX_N;i++){if(X.gfx()[i].has&&!X.gfx()[i].builtin){try{const d=await idb.get("gfx:"+i);if(d)imgs[i]=d;}catch{}}}
  return {cfg,imgs};
}
async function gfxApply(snap){
  if(!snap||!Array.isArray(snap.cfg))return;
  if(snap.imgs)for(const [i,d] of Object.entries(snap.imgs)){try{await idb.put("gfx:"+i,d);}catch{}}
  X.set_gfx(snap.cfg.slice(0,GFX_N).map((g,i)=>({...gfxDefault(i),...g})));while(X.gfx().length<GFX_N)X.gfx().push(gfxDefault(X.gfx().length));
  gfxRt.forEach(r=>{r.on=false;});gfxSave();X.gfx().forEach((_,i)=>gfxLoadImage(i));
}
return {GFX_N,gfxRt,GOCC,gfxSave,gfxLoadImage,gfxToggle,NEWFX,fxRand,fxNewBefore,fxNewAfter,drawGfx,renderGfx,renderGfxDrawer,gfxSnapshot,gfxApply};
};
