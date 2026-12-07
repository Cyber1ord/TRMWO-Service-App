/* Revival Studio: Camera frame inputs.
 * A camera frame is an input that shows the live program picture inside a window of your own design, with offering details
 * (bank accounts, payment link and QR code, other ways to give, a message) and announcements (a panel that takes turns and a bottom ticker).
 * Loaded before the app. The app calls TRMWO_frames() once and hands over what the frames borrow from it (X). */
window.TRMWO_frames=function(X){
const FONTS={clean:["Clean",'system-ui,"Segoe UI",Roboto,Arial,sans-serif'],bold:["Bold",'"Arial Black","Segoe UI Black",Impact,sans-serif'],serif:["Serif",'Georgia,"Times New Roman",serif'],elegant:["Elegant",'"Palatino Linotype",Palatino,"Book Antiqua",serif'],mono:["Typewriter",'Consolas,"Courier New",monospace']};
const TYPES={win:"Live picture window",text:"Text",img:"Picture / logo",qr:"QR code",accts:"Bank accounts",other:"Other ways to give",msg:"Offering message",ann:"Announcements panel",tick:"Bottom ticker"};
const uid=()=>Math.random().toString(36).slice(2,8);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const el=(t,p,k)=>{const e=document.createElement(t);if(p)Object.assign(e,p);(k||[]).forEach(c=>e.append(c));return e;};
/* pictures kept in the app's store (idb) and decoded once */
const IMG=new Map();
function getImg(key){
  if(!key)return null;let r=IMG.get(key);
  if(r)return r.ok?r.img:null;
  r={ok:false,img:new Image()};IMG.set(key,r);
  (async()=>{try{const v=await X.idb().get(key);if(!v||!v.blob)return;const u=URL.createObjectURL(v.blob);r.img.onload=()=>{r.ok=true;};r.img.src=u;}catch{}})();
  return null;
}
async function putImg(file){const key="file:fr_"+uid()+uid();await X.idb().put(key,{blob:file,type:file.type,name:file.name});IMG.delete(key);return key;}
function imgKeys(fr){const k=[];if(fr.bg&&fr.bg.img)k.push(fr.bg.img);(fr.els||[]).forEach(e=>{if(e.img)k.push(e.img);(e.items||[]).forEach(i=>{if(i&&i.img)k.push(i.img);});});return k;}
function dropFrame(fr){imgKeys(fr).forEach(k=>{try{X.idb().del(k);}catch{}IMG.delete(k);});}
/* QR codes are made once per text */
const QRC=new Map();
function qrOf(text){const k=String(text||"").trim();if(!k)return null;if(!QRC.has(k))QRC.set(k,window.TRMWO_QR?window.TRMWO_QR(k):null);return QRC.get(k);}
/* ---- templates ---- */
const E=(t,x,y,w,h,o)=>Object.assign({id:uid(),t,x,y,w,h},o||{});
function templates(){
  const g=X.giveDefaults?X.giveDefaults():[];
  const A=g.length?g:[{bank:"BANK NAME",name:"Account Name",num:"0123456789"}];
  return {
    offer:{n:"Offering",fr:{bg:{type:"grad",c1:"#10061f",c2:"#5a2bb0"},font:"clean",text:"#ffffff",accent:"#f1cf7a",els:[
      E("text",4,3.5,92,11,{text:"GIVE CHEERFULLY",size:78,align:"left",bold:true,color:"#f1cf7a"}),
      E("win",4,17,48,54,{shape:"round",border:true}),
      E("accts",55,17,41,31,{title:"Bank accounts",mode:A.length>1?"turn":"side",sec:7,list:A.slice(0,3),pan:true}),
      E("qr",55,50,12.6,22.4,{text:"https://",caption:"Scan to give"}),
      E("other",70,50,26,22.4,{title:"Other ways to give",lines:"Mobile money: 0800 000 0000\nUSSD: *123#",pan:true}),
      E("msg",4,75,92,15,{head:"Thank you for sowing",text:"God loves a cheerful giver.",pan:true})]}},
    announce:{n:"Announcements",fr:{bg:{type:"grad",c1:"#06142e",c2:"#1a3f8f"},font:"clean",text:"#ffffff",accent:"#7fd1ff",els:[
      E("win",3,5,62,76,{shape:"round",border:true}),
      E("ann",67,5,30,76,{sec:8,pan:true,items:[{title:"Welcome",text:"We are glad you are here."},{title:"Midweek service",text:"Wednesday 6 PM"}]}),
      E("tick",0,87,100,13,{items:["Welcome to church","Invite someone for next Sunday"],speed:50,label:"NOTICE"})]}},
    flyers:{n:"Flyers beside the camera",fr:{bg:{type:"grad",c1:"#06142e",c2:"#1a3f8f"},font:"clean",text:"#ffffff",accent:"#7fd1ff",els:[
      E("win",3,5,34,90,{shape:"round",border:true}),
      E("ann",40,5,57,90,{sec:12,pan:false,fly:true,fit:"contain",items:[]})]}},
    blank:{n:"Blank (just the window)",fr:{bg:{type:"color",c1:"#000000"},font:"clean",text:"#ffffff",accent:"#e11d48",els:[E("win",0,0,100,100,{shape:"rect",border:false})]}}
  };
}
function newFrame(kind){const T=templates()[kind]||templates().blank;return JSON.parse(JSON.stringify(T.fr));}
const KINDS={offer:"Offering frame",announce:"Announcement frame",flyers:"Flyer frame",blank:"Blank frame"};
/* ---- drawing ---- */
function fam(fr){return (FONTS[fr.font]||FONTS.clean)[1];}
function rr(ctx,x,y,w,h,r){r=Math.max(0,Math.min(r,w/2,h/2));ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
function wrap(ctx,text,maxW){const out=[];String(text||"").split("\n").forEach(par=>{let line="";par.split(/\s+/).forEach(w=>{if(!w)return;const t=line?line+" "+w:w;if(ctx.measureText(t).width>maxW&&line){out.push(line);line=w;}else line=t;});out.push(line);});return out;}
/* the biggest letters (up to maxSize) at which the words fit the box */
function fit(ctx,text,w,h,maxSize,weight,family,lh){
  lh=lh||1.2;let s=Math.max(8,Math.floor(maxSize));
  for(;s>8;s-=2){ctx.font=`${weight} ${s}px ${family}`;const L=wrap(ctx,text,w);if(L.length*s*lh<=h&&L.every(l=>ctx.measureText(l).width<=w+1))return {s,L};}
  ctx.font=`${weight} 8px ${family}`;return {s:8,L:wrap(ctx,text,w)};
}
function panel(ctx,fr,x,y,w,h,k){ctx.save();rr(ctx,x,y,w,h,14*k);ctx.fillStyle="rgba(0,0,0,.34)";ctx.fill();ctx.lineWidth=2*k;ctx.strokeStyle=X.hexA(fr.accent||"#fff",.55);ctx.stroke();ctx.restore();}
function turn(n,sec,t){if(n<=1)return {i:0,a:1};const p=t/Math.max(2,sec),i=Math.floor(p)%n,f=p-Math.floor(p);return {i,a:Math.min(1,f*sec/.5,(1-f)*sec/.5)};}
function bgDraw(ctx,fr,W,H){
  const b=fr.bg||{};
  if(b.type==="image"){const im=getImg(b.img);ctx.fillStyle=b.c1||"#000";ctx.fillRect(0,0,W,H);if(im){const s=Math.max(W/im.naturalWidth,H/im.naturalHeight),w=im.naturalWidth*s,h=im.naturalHeight*s;ctx.drawImage(im,(W-w)/2,(H-h)/2,w,h);}return;}
  if(b.type==="grad"){const g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,b.c1||"#000");g.addColorStop(1,b.c2||"#333");ctx.fillStyle=g;}else ctx.fillStyle=b.c1||"#000";
  ctx.fillRect(0,0,W,H);
}
function drawEl(ctx,fr,e,W,H,t,o){
  const k=H/1080,x=e.x*W/100,y=e.y*H/100,w=e.w*W/100,h=e.h*H/100,F=fam(fr),ink=e.color||fr.text||"#fff",ac=fr.accent||"#f1cf7a",pad=Math.min(w,h)*.07;
  ctx.save();ctx.textBaseline="top";
  if(e.t==="win"){
    ctx.save();
    if(e.shape==="circle"){ctx.beginPath();ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,7);}else if(e.shape==="round")rr(ctx,x,y,w,h,Math.min(w,h)*.08);else{ctx.beginPath();ctx.rect(x,y,w,h);}
    ctx.clip();ctx.fillStyle="#000";ctx.fillRect(x,y,w,h);
    if(!o.noWin&&X.drawLive){ctx.translate(x,y);X.drawLive(ctx,w,h,t);}else{ctx.fillStyle="#111";ctx.fillRect(x,y,w,h);}
    ctx.restore();
    if(e.border){ctx.lineWidth=5*k;ctx.strokeStyle=ac;if(e.shape==="circle"){ctx.beginPath();ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,7);}else if(e.shape==="round")rr(ctx,x,y,w,h,Math.min(w,h)*.08);else{ctx.beginPath();ctx.rect(x,y,w,h);}ctx.stroke();}
  }else if(e.t==="text"){
    const a=e.align||"left",sz=(e.size||60)/100*h;const f=fit(ctx,e.text,w,h,sz,e.bold?800:500,F);
    ctx.font=`${e.bold?800:500} ${f.s}px ${F}`;ctx.fillStyle=ink;ctx.textAlign=a;const tx=a==="center"?x+w/2:a==="right"?x+w:x,th=f.L.length*f.s*1.2;
    f.L.forEach((l,i)=>ctx.fillText(l,tx,y+(h-th)/2+i*f.s*1.2));
  }else if(e.t==="img"){
    const im=getImg(e.img);if(im){const s=(e.fit==="cover"?Math.max:Math.min)(w/im.naturalWidth,h/im.naturalHeight),dw=im.naturalWidth*s,dh=im.naturalHeight*s;ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.drawImage(im,x+(w-dw)/2,y+(h-dh)/2,dw,dh);ctx.restore();}
    else if(o.edit){ctx.strokeStyle=X.hexA(ink,.5);ctx.setLineDash([8,8]);ctx.strokeRect(x,y,w,h);ctx.setLineDash([]);ctx.fillStyle=X.hexA(ink,.6);ctx.font=`600 ${20*k}px ${F}`;ctx.textAlign="center";ctx.fillText("Picture / logo",x+w/2,y+h/2-10*k);}
  }else if(e.t==="qr"){
    const m=qrOf(e.text),cap=e.caption?Math.min(h*.2,40*k):0,S=Math.min(w,h-cap);
    if(m){const n=m.length,q=2,u=S/(n+2*q),ox=x+(w-S)/2,oy=y;ctx.fillStyle="#fff";rr(ctx,ox,oy,S,S,6*k);ctx.fill();ctx.fillStyle="#000";for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(m[r][c])ctx.fillRect(ox+(c+q)*u,oy+(r+q)*u,Math.ceil(u),Math.ceil(u));}
    else{ctx.fillStyle="rgba(255,255,255,.12)";rr(ctx,x+(w-S)/2,y,S,S,6*k);ctx.fill();if(o.edit){ctx.fillStyle="#fff";ctx.font=`600 ${16*k}px ${F}`;ctx.textAlign="center";ctx.fillText(String(e.text||"").trim()?"Link too long":"Type a link",x+w/2,y+S/2-8*k);}}
    if(cap){ctx.fillStyle=ink;ctx.textAlign="center";const f=fit(ctx,e.caption,w,cap,cap*.8,700,F,1.1);ctx.font=`700 ${f.s}px ${F}`;ctx.fillText(f.L[0]||"",x+w/2,y+S+cap*.1);}
  }else if(e.t==="accts"){
    if(e.pan)panel(ctx,fr,x,y,w,h,k);
    const list=(e.list||[]).filter(a=>a&&(a.bank||a.name||a.num)),ix=x+pad,iy=y+pad,iw=w-2*pad,ih=h-2*pad;
    let ty=iy,th=0;if(e.title){th=ih*.16;const f=fit(ctx,e.title,iw,th,th*.8,800,F,1.1);ctx.font=`800 ${f.s}px ${F}`;ctx.fillStyle=ac;ctx.textAlign="left";ctx.fillText(f.L[0]||"",ix,iy);ty=iy+th*1.15;}
    const bh=iy+ih-ty;
    const card=(a,cx,cw,al)=>{
      ctx.globalAlpha*=al;ctx.textAlign="center";const mid=cx+cw/2;
      const rows=[[a.bank,.22,700,ac],[a.name,.28,600,ink],[a.num,.5,800,ink]];let yy=ty;
      rows.forEach(([txt,fr2,wt,col])=>{const rh=bh*fr2;if(txt){const f=fit(ctx,String(txt),cw,rh*.92,rh*.85,wt,F,1.05);ctx.font=`${wt} ${f.s}px ${F}`;ctx.fillStyle=col;ctx.fillText(f.L[0],mid,yy+(rh-f.s)/2);}yy+=rh;});
    };
    if(list.length){
      if(e.mode==="turn"&&list.length>1){const T=turn(list.length,e.sec||7,t);ctx.save();card(list[T.i],ix,iw,T.a);ctx.restore();}
      else{const n=list.length,gap=iw*.03,cw=(iw-gap*(n-1))/n;list.forEach((a,i)=>{ctx.save();card(a,ix+i*(cw+gap),cw,1);ctx.restore();});}
    }else if(o.edit){ctx.fillStyle=X.hexA(ink,.5);ctx.font=`600 ${20*k}px ${F}`;ctx.textAlign="center";ctx.fillText("Add an account",x+w/2,y+h/2-10*k);}
  }else if(e.t==="other"){
    if(e.pan)panel(ctx,fr,x,y,w,h,k);
    const ix=x+pad,iw=w-2*pad,ih=h-2*pad;let ty=y+pad;
    if(e.title){const th=ih*.2,f=fit(ctx,e.title,iw,th,th*.85,800,F,1.1);ctx.font=`800 ${f.s}px ${F}`;ctx.fillStyle=ac;ctx.textAlign="left";ctx.fillText(f.L[0]||"",ix,ty);ty+=th*1.1;}
    const bh=y+pad+ih-ty,f=fit(ctx,e.lines,iw,bh,bh*.5,600,F,1.3);ctx.font=`600 ${f.s}px ${F}`;ctx.fillStyle=ink;ctx.textAlign="left";f.L.forEach((l,i)=>ctx.fillText(l,ix,ty+i*f.s*1.3));
  }else if(e.t==="msg"){
    if(e.pan)panel(ctx,fr,x,y,w,h,k);
    const ix=x+pad,iw=w-2*pad,ih=h-2*pad;let ty=y+pad;ctx.textAlign="center";
    if(e.head){const th=ih*.5,f=fit(ctx,e.head,iw,th,th*.9,800,F,1.1);ctx.font=`800 ${f.s}px ${F}`;ctx.fillStyle=ac;ctx.fillText(f.L[0]||"",x+w/2,ty);ty+=f.s*1.15;}
    const bh=y+pad+ih-ty,f=fit(ctx,e.text,iw,bh,bh*.8,500,F,1.2);ctx.font=`500 ${f.s}px ${F}`;ctx.fillStyle=ink;f.L.forEach((l,i)=>ctx.fillText(l,x+w/2,ty+i*f.s*1.2));
  }else if(e.t==="ann"){
    if(e.pan)panel(ctx,fr,x,y,w,h,k);
    const it=(e.items||[]).filter(i=>i&&(i.title||i.text||i.img));
    if(it.length&&e.fly){   // flyer mode: each announcement is its picture, filling the panel; they take turns
      const T=turn(it.length,e.sec||12,t),a=it[T.i],im=a.img?getImg(a.img):null;
      if(im){const s=(e.fit==="cover"?Math.max:Math.min)(w/im.naturalWidth,h/im.naturalHeight),dw=im.naturalWidth*s,dh=im.naturalHeight*s;ctx.save();ctx.globalAlpha*=T.a;ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.drawImage(im,x+(w-dw)/2,y+(h-dh)/2,dw,dh);ctx.restore();}
      if(it.length>1){ctx.save();ctx.fillStyle=X.hexA(ac,.9);for(let i=0;i<it.length;i++){ctx.globalAlpha=i===T.i?1:.35;ctx.beginPath();ctx.arc(x+w/2+(i-(it.length-1)/2)*16*k,y+h-10*k,4*k,0,7);ctx.fill();}ctx.restore();}
    }else if(it.length){const T=turn(it.length,e.sec||8,t),a=it[T.i],ix=x+pad,iw=w-2*pad,ih=h-2*pad;ctx.save();ctx.globalAlpha*=T.a;ctx.textAlign="left";let ty=y+pad;
      const im=a.img?getImg(a.img):null;if(im){const ph=ih*.38,s=Math.min(iw/im.naturalWidth,ph/im.naturalHeight);const dw=im.naturalWidth*s,dh=im.naturalHeight*s;ctx.drawImage(im,ix+(iw-dw)/2,ty,dw,dh);ty+=ph*1.05;}
      if(a.title){const th=ih*.2,f=fit(ctx,a.title,iw,th,th*.9,800,F,1.1);ctx.font=`800 ${f.s}px ${F}`;ctx.fillStyle=ac;f.L.forEach((l,i)=>ctx.fillText(l,ix,ty+i*f.s*1.1));ty+=f.L.length*f.s*1.15;}
      const bh=y+pad+ih-ty,f=fit(ctx,a.text,iw,Math.max(10,bh),bh*.4,500,F,1.25);ctx.font=`500 ${f.s}px ${F}`;ctx.fillStyle=ink;f.L.forEach((l,i)=>ctx.fillText(l,ix,ty+i*f.s*1.25));ctx.restore();
      if(it.length>1){ctx.fillStyle=X.hexA(ac,.9);for(let i=0;i<it.length;i++){ctx.globalAlpha=i===T.i?1:.3;ctx.beginPath();ctx.arc(x+w/2+(i-(it.length-1)/2)*16*k,y+h-pad*.6,4*k,0,7);ctx.fill();}}
    }else if(o.edit){ctx.fillStyle=X.hexA(ink,.5);ctx.font=`600 ${20*k}px ${F}`;ctx.textAlign="center";ctx.fillText("Add an announcement",x+w/2,y+h/2-10*k);}
  }else if(e.t==="tick"){
    ctx.fillStyle=X.hexA(ac,.95);ctx.fillRect(x,y,w,h);ctx.fillStyle="rgba(0,0,0,.55)";ctx.fillRect(x,y+h*.0,w,h);
    const fs=h*.52;ctx.font=`700 ${fs}px ${F}`;ctx.textBaseline="middle";let lx=x;
    if(e.label){const lw=ctx.measureText(e.label).width+fs*1.2;ctx.fillStyle=ac;ctx.fillRect(x,y,lw,h);ctx.fillStyle="#000";ctx.textAlign="left";ctx.fillText(e.label,x+fs*.6,y+h/2);lx=x+lw;}
    const txt=(e.items||[]).filter(Boolean).join("      •      ")+"      •      ";
    if(txt.trim()){ctx.save();ctx.beginPath();ctx.rect(lx,y,x+w-lx,h);ctx.clip();const tw=Math.max(1,ctx.measureText(txt).width),sp=((e.speed||50)/50)*120*k,off=(t*sp)%tw;ctx.fillStyle="#fff";ctx.textAlign="left";for(let px=lx-off;px<x+w;px+=tw)ctx.fillText(txt,px,y+h/2);ctx.restore();}
  }
  ctx.restore();
}
function drawFrame(ctx,fr,W,H,t,o){
  o=o||{};if(!fr)return;
  bgDraw(ctx,fr,W,H);
  (fr.els||[]).forEach(e=>{try{drawEl(ctx,fr,e,W,H,t,o);}catch(er){}});
}
/* ---- the editor ---- */
let dlg=null,cur=null,selId=null,timer=0,drag=null;
const NUM=(label,obj,key,min,max,step,on)=>{const i=el("input",{type:"number",className:"inp",value:obj[key]==null?"":obj[key],min,max,step:step||1});i.style.cssText="width:68px;height:28px;padding:0 6px";i.oninput=()=>{const v=parseFloat(i.value);if(!isNaN(v)){obj[key]=v;on();}};return wrapL(label,i);};
function wrapL(label,inp){const l=el("label",{},[el("span",{textContent:label}),inp]);l.style.cssText="display:flex;flex-direction:column;gap:2px;font-size:11px;color:var(--mute,#8a93a3)";return l;}
const TXT=(label,obj,key,on,ph,rows)=>{const i=el(rows?"textarea":"input",{className:"inp",value:obj[key]||"",placeholder:ph||""});if(rows)i.rows=rows;i.style.cssText="width:100%;"+(rows?"":"height:28px;padding:0 6px");i.oninput=()=>{obj[key]=i.value;on();};return wrapL(label,i);};
const COL=(label,obj,key,on,dflt)=>{const i=el("input",{type:"color",value:obj[key]||dflt||"#ffffff"});i.style.cssText="width:44px;height:28px;padding:0;border:0;background:none";i.oninput=()=>{obj[key]=i.value;on();};return wrapL(label,i);};
const SEL=(label,obj,key,opts,on,dflt)=>{const s=el("select",{className:"inp"});s.style.cssText="height:28px;padding:0 6px";opts.forEach(([v,n])=>s.append(el("option",{value:v,textContent:n})));s.value=obj[key]==null?dflt:obj[key];s.onchange=()=>{obj[key]=s.value;on();};return wrapL(label,s);};
const CHK=(label,obj,key,on)=>{const i=el("input",{type:"checkbox",checked:!!obj[key]});i.onchange=()=>{obj[key]=i.checked;on();};const l=el("label",{},[i,el("span",{textContent:" "+label})]);l.style.cssText="display:flex;gap:6px;align-items:center;font-size:12px;margin-top:14px";return l;};
function fileBtn(label,onfile,clear){const f=el("input",{type:"file",accept:"image/*"});f.hidden=true;const b=el("button",{type:"button",className:"btn sm",textContent:label});b.onclick=()=>f.click();f.onchange=async()=>{if(f.files[0]){try{await onfile(f.files[0]);}catch(er){X.toast("Couldn't save that picture: "+(er.message||er),4000);}f.value="";}};const w=el("span",{},[b,f]);if(clear){const c=el("button",{type:"button",className:"btn sm",textContent:"Remove"});c.onclick=clear;w.append(" ",c);}w.style.cssText="display:inline-flex;gap:4px;align-items:center";return w;}
function build(){
  dlg=el("dialog",{id:"dlgFrame"});dlg.style.cssText="width:min(1060px,calc(100vw - 24px))";
  dlg.innerHTML=`<div class="ph"><span id="frTitle">Camera frame</span><span class="spacer"></span><button class="btn sm" type="button" id="frClose">Done</button></div>
  <div class="pb" style="display:grid;grid-template-columns:minmax(300px,1.25fr) minmax(280px,1fr);gap:14px;align-items:start">
    <div><canvas id="frPv" width="960" height="540" style="width:100%;aspect-ratio:16/9;background:#000;border-radius:8px;touch-action:none;display:block"></canvas>
      <div class="hint" style="margin-top:6px">Drag an item to move it. Drag the little square at its corner to resize it. The window shows whatever is on the program (the picture before this frame).</div>
      <div id="frBg" style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-top:10px"></div></div>
    <div><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:flex-end"><label style="display:flex;flex-direction:column;gap:2px;font-size:11px;flex:1;min-width:140px"><span>Name</span><input class="inp" id="frName" style="height:28px;padding:0 6px"></label>
        <select class="inp" id="frAdd" style="height:28px;padding:0 6px;width:auto"></select><button class="btn sm" type="button" id="frAddB">Add item</button></div>
      <div id="frList" style="display:flex;flex-direction:column;gap:3px;margin:10px 0;max-height:150px;overflow:auto"></div>
      <div id="frEdit" style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;border-top:1px solid var(--line,#2a303a);padding-top:10px"></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px"><select class="inp" id="frTpl" style="height:28px;padding:0 6px;width:auto"></select><button class="btn sm" type="button" id="frTplB">Start again from this template</button></div></div></div>`;
  document.body.append(dlg);
  const $=s=>dlg.querySelector(s);
  $("#frClose").onclick=()=>dlg.close();dlg.addEventListener("close",()=>{clearInterval(timer);timer=0;X.save();});
  $("#frAdd").innerHTML=Object.entries(TYPES).filter(([k])=>k!=="win").map(([k,n])=>`<option value="${k}">${n}</option>`).join("")+`<option value="win">${TYPES.win}</option>`;
  $("#frTpl").innerHTML=Object.entries(templates()).map(([k,v])=>`<option value="${k}">${v.n}</option>`).join("");
  $("#frName").oninput=e=>{cur.inp.name=e.target.value||"Camera frame";X.renamed();};
  $("#frAddB").onclick=()=>{const t=$("#frAdd").value,d={text:{text:"Your words",size:60,align:"left",bold:true},img:{fit:"contain"},qr:{text:"https://",caption:"Scan to give"},accts:{title:"Bank accounts",mode:"side",sec:7,pan:true,list:[{bank:"BANK NAME",name:"Account Name",num:"0123456789"}]},other:{title:"Other ways to give",lines:"Mobile money: 0800 000 0000",pan:true},msg:{head:"Thank you",text:"God loves a cheerful giver.",pan:true},ann:{sec:8,pan:true,items:[{title:"Announcement",text:"Details here."}]},tick:{items:["Welcome to church"],speed:50,label:""},win:{shape:"round",border:true}}[t]||{};
    const sz={tick:[0,88,100,12],qr:[40,40,12.6,22.4],win:[10,10,45,50]}[t]||[10,10,40,25];const e=E(t,sz[0],sz[1],sz[2],sz[3],JSON.parse(JSON.stringify(d)));cur.fr.els.push(e);selId=e.id;refresh();};
  $("#frTplB").onclick=()=>{if(!confirm("Replace this whole design with the template? Your changes to this frame will be lost."))return;const nf=newFrame($("#frTpl").value);dropFrame(cur.fr);Object.keys(cur.fr).forEach(k=>delete cur.fr[k]);Object.assign(cur.fr,nf);selId=null;refresh();};
  const cv=$("#frPv");
  const pt=ev=>{const r=cv.getBoundingClientRect();return [(ev.clientX-r.left)/r.width*100,(ev.clientY-r.top)/r.height*100,r];};
  cv.onpointerdown=ev=>{const [px,py,r]=pt(ev),els=cur.fr.els;let hit=null;
    const s=els.find(e=>e.id===selId);if(s&&Math.abs(px-(s.x+s.w))<=14/r.width*100&&Math.abs(py-(s.y+s.h))<=14/r.height*100){hit=s;drag={e:s,mode:"size"};}
    if(!hit)for(let i=els.length-1;i>=0;i--){const e=els[i];if(px>=e.x&&px<=e.x+e.w&&py>=e.y&&py<=e.y+e.h){hit=e;drag={e,mode:"move",dx:px-e.x,dy:py-e.y};break;}}
    if(hit){selId=hit.id;cv.setPointerCapture(ev.pointerId);refreshSel();}};
  cv.onpointermove=ev=>{if(!drag)return;const [px,py]=pt(ev),e=drag.e;
    if(drag.mode==="move"){e.x=clamp(Math.round((px-drag.dx)*2)/2,-20,100-5);e.y=clamp(Math.round((py-drag.dy)*2)/2,-20,100-5);}
    else{e.w=clamp(Math.round((px-e.x)*2)/2,3,150);e.h=clamp(Math.round((py-e.y)*2)/2,3,150);}
    fields();};
  cv.onpointerup=()=>{if(drag){drag=null;X.save();}};
}
function refresh(){bgUi();list();fields();X.save();}
function refreshSel(){list();fields();}
function bgUi(){
  const box=dlg.querySelector("#frBg"),fr=cur.fr,b=fr.bg||(fr.bg={type:"color",c1:"#000000"}),on=()=>X.save(),re=()=>{bgUi();X.save();};box.innerHTML="";
  box.append(SEL("Background",b,"type",[["color","One colour"],["grad","Two colours"],["image","Picture"]],()=>{b.c1=b.c1||"#000000";b.c2=b.c2||"#333333";re();},"color"));
  box.append(COL(b.type==="grad"?"From":"Colour",b,"c1",on,"#000000"));if(b.type==="grad")box.append(COL("To",b,"c2",on,"#333333"));
  if(b.type==="image")box.append(wrapL("Picture",fileBtn(b.img?"Change":"Choose",async f=>{if(b.img){try{X.idb().del(b.img);}catch{}IMG.delete(b.img);}b.img=await putImg(f);X.save();},b.img?()=>{try{X.idb().del(b.img);}catch{}IMG.delete(b.img);b.img="";X.save();}:null)));
  box.append(SEL("Lettering",fr,"font",Object.entries(FONTS).map(([k,v])=>[k,v[0]]),on,"clean"));
  box.append(COL("Text colour",fr,"text",on,"#ffffff"),COL("Accent colour",fr,"accent",on,"#f1cf7a"));
}
function list(){
  const box=dlg.querySelector("#frList");box.innerHTML="";
  cur.fr.els.forEach((e,i)=>{const b=el("button",{type:"button",className:"btn sm",textContent:TYPES[e.t]+(e.t==="text"&&e.text?": "+e.text.slice(0,18):"")});b.style.cssText="text-align:left;"+(e.id===selId?"outline:2px solid var(--accent,#27b9f0)":"");b.onclick=()=>{selId=e.id;refreshSel();};box.append(b);});
}
function fields(){
  const box=dlg.querySelector("#frEdit"),fr=cur.fr,e=fr.els.find(x=>x.id===selId);box.innerHTML="";
  if(!e){box.append(el("span",{className:"hint",textContent:"Click an item in the picture or in the list to change it."}));return;}
  const on=()=>X.save(),re=()=>{fields();X.save();};
  box.append(NUM("Left %",e,"x",-20,100,.5,on),NUM("Top %",e,"y",-20,100,.5,on),NUM("Width %",e,"w",3,150,.5,on),NUM("Height %",e,"h",3,150,.5,on));
  const br=el("div");br.style.cssText="flex-basis:100%;height:0";box.append(br);
  switch(e.t){
    case "win":box.append(SEL("Shape",e,"shape",[["rect","Rectangle"],["round","Rounded"],["circle","Circle / oval"]],on,"rect"),CHK("Border",e,"border",on));break;
    case "text":box.append(TXT("Words",e,"text",on,"",3),NUM("Size",e,"size",10,100,5,on),SEL("Align",e,"align",[["left","Left"],["center","Centre"],["right","Right"]],on,"left"),CHK("Bold",e,"bold",on),COL("Colour",e,"color",on,fr.text));break;
    case "img":box.append(wrapL("Picture",fileBtn(e.img?"Change":"Choose a picture",async f=>{if(e.img){try{X.idb().del(e.img);}catch{}IMG.delete(e.img);}e.img=await putImg(f);X.save();},e.img?()=>{try{X.idb().del(e.img);}catch{}IMG.delete(e.img);e.img="";re();}:null)),SEL("Fit",e,"fit",[["contain","Whole picture"],["cover","Fill the box"]],on,"contain"));break;
    case "qr":box.append(TXT("Link or text for the QR code",e,"text",on,"https://…"),TXT("Words under it",e,"caption",on,"Scan to give"));break;
    case "accts":{box.append(TXT("Heading",e,"title",on),SEL("Show",e,"mode",[["side","Side by side"],["turn","Taking turns"]],on,"side"),NUM("Seconds each",e,"sec",3,60,1,on),CHK("Box behind",e,"pan",on));
      e.list=e.list||[];
      e.list.forEach((a,i)=>{const row=el("div");row.style.cssText="flex-basis:100%;display:flex;gap:6px;align-items:flex-end";row.append(TXT("Bank "+(i+1),a,"bank",on),TXT("Account name",a,"name",on),TXT("Number",a,"num",on));const x=el("button",{type:"button",className:"btn sm",textContent:"✕",title:"Remove this account"});x.onclick=()=>{e.list.splice(i,1);re();};row.append(x);box.append(row);});
      if(e.list.length<3){const b=el("button",{type:"button",className:"btn sm",textContent:"Add an account"});b.onclick=()=>{e.list.push({bank:"",name:"",num:""});re();};box.append(b);}break;}
    case "other":box.append(TXT("Heading",e,"title",on),TXT("Lines, one per way to give",e,"lines",on,"Mobile money: 0800 000 0000",4),CHK("Box behind",e,"pan",on));break;
    case "msg":box.append(TXT("Heading",e,"head",on),TXT("Message",e,"text",on,"",3),CHK("Box behind",e,"pan",on));break;
    case "ann":{box.append(NUM("Seconds each",e,"sec",3,60,1,on),CHK("Box behind",e,"pan",on),CHK("Flyer mode (the picture fills the panel)",e,"fly",()=>{on();re();}));e.items=e.items||[];
      if(e.fly){box.append(SEL("Show the flyer",e,"fit",[["contain","Whole flyer"],["cover","Fill the panel"]],on,"contain"));
        const mf=el("input",{type:"file",accept:"image/*",multiple:true});mf.hidden=true;const mb=el("button",{type:"button",className:"btn sm",textContent:"Add flyers… (pick several)"});mb.onclick=()=>mf.click();
        mf.onchange=async()=>{for(const f of mf.files){try{e.items.push({title:"",text:"",img:await putImg(f)});}catch(er){X.toast("Couldn't save that flyer: "+(er&&er.message||"storage is full"),4500);}}mf.value="";re();};box.append(mb,mf);}
      e.items.forEach((a,i)=>{const row=el("div");row.style.cssText="flex-basis:100%;display:flex;gap:6px;align-items:flex-end;flex-wrap:wrap;border-top:1px dashed var(--line,#2a303a);padding-top:6px";row.append(TXT("Title",a,"title",on),TXT("Details",a,"text",on,"",2));
        row.append(fileBtn(a.img?"Photo ✓":"Photo",async f=>{if(a.img){try{X.idb().del(a.img);}catch{}IMG.delete(a.img);}a.img=await putImg(f);re();},a.img?()=>{try{X.idb().del(a.img);}catch{}IMG.delete(a.img);a.img="";re();}:null));
        const x=el("button",{type:"button",className:"btn sm",textContent:"✕",title:"Remove this announcement"});x.onclick=()=>{if(a.img){try{X.idb().del(a.img);}catch{}}e.items.splice(i,1);re();};row.append(x);box.append(row);});
      const b=el("button",{type:"button",className:"btn sm",textContent:"Add an announcement"});b.onclick=()=>{e.items.push({title:"",text:""});re();};box.append(b);break;}
    case "tick":{const i=el("textarea",{className:"inp",value:(e.items||[]).join("\n"),rows:4,placeholder:"One announcement per line"});i.style.width="100%";i.oninput=()=>{e.items=i.value.split("\n").map(s=>s.trim()).filter(Boolean);on();};box.append(wrapL("Ticker lines, one per line",i),TXT("Label at the left (optional)",e,"label",on,"NOTICE"),SEL("Speed",e,"speed",[["30","Slow"],["50","Medium"],["80","Fast"]],()=>{e.speed=+e.speed;on();},String(e.speed||50)));break;}
  }
  const row=el("div");row.style.cssText="flex-basis:100%;display:flex;gap:6px";
  const mk=(txt,fn)=>{const b=el("button",{type:"button",className:"btn sm",textContent:txt});b.onclick=fn;row.append(b);};
  mk("Bring forward",()=>{const a=fr.els,i=a.indexOf(e);if(i<a.length-1){a.splice(i,1);a.splice(i+1,0,e);list();X.save();}});
  mk("Send back",()=>{const a=fr.els,i=a.indexOf(e);if(i>0){a.splice(i,1);a.splice(i-1,0,e);list();X.save();}});
  mk("Remove this item",()=>{(e.img?[e.img]:[]).forEach(k=>{try{X.idb().del(k);}catch{}IMG.delete(k);});fr.els=fr.els.filter(x=>x!==e);selId=null;refresh();});
  box.append(row);
}
function openEditor(inp){
  if(!dlg)build();
  cur={inp,fr:inp.fr};selId=null;
  dlg.querySelector("#frName").value=inp.name;
  refresh();
  if(!dlg.open)dlg.showModal();
  const cv=dlg.querySelector("#frPv"),ctx=cv.getContext("2d");
  clearInterval(timer);
  timer=setInterval(()=>{try{drawFrame(ctx,cur.fr,cv.width,cv.height,X.now()/1000,{edit:true});
    const e=cur.fr.els.find(x=>x.id===selId);if(e){const x=e.x*cv.width/100,y=e.y*cv.height/100,w=e.w*cv.width/100,h=e.h*cv.height/100;ctx.save();ctx.strokeStyle="#27b9f0";ctx.lineWidth=3;ctx.setLineDash([10,6]);ctx.strokeRect(x,y,w,h);ctx.setLineDash([]);ctx.fillStyle="#27b9f0";ctx.fillRect(x+w-9,y+h-9,18,18);ctx.restore();}}catch{}},50);
}
return {drawFrame,newFrame,openEditor,dropFrame,KINDS,templates};
};
