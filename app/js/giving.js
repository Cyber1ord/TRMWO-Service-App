/* Revival Studio: the giving screen
 * Loaded before the app (see index.html). The app calls TRMWO_giving() once.
 * One key puts the church's giving details over the program: Q for a lower third (the picture stays visible), Shift+Q for a full screen.
 * Up to three bank accounts, a message, and a QR code made from a payment link (or any text). Uses the church colours and font from
 * Overlays → Style. The first time, the accounts are taken from the "Camera frame (giving)" preset if they were filled in there.
 * drawGive() is called by the program drawing (over the picture, under nothing else that matters). */
window.TRMWO_giving=function(X){
const $=X.$,store=X.store,now=(...a)=>X.now(...a),sty=()=>X.sty(),oFont=(...a)=>X.oFont(...a);
const DEF={title:"Tithes and offerings",msg:"“God loves a cheerful giver.” 2 Corinthians 9:7",accts:[{bank:"",num:"",name:""}],link:"",cap:"Scan to give",secs:6};
let C=Object.assign({},DEF,store.get("giveCfg",{}));
if(!store.get("giveCfg",null)){try{const g=X.giveDefaults();if(g.length)C.accts=g.map(a=>({bank:a.bank||"",num:a.num||"",name:a.name||""}));}catch{}}
const G={mode:null,at:0,out:0,qr:null,qrFor:""};
const save=()=>store.set("giveCfg",C);
const accts=()=>(C.accts||[]).filter(a=>a.bank||a.num||a.name).slice(0,3);
function qr(){const t=String(C.link||"").trim();if(t!==G.qrFor){G.qrFor=t;G.qr=t&&window.TRMWO_QR?window.TRMWO_QR(t):null;}return G.qr;}
const ease=x=>1-Math.pow(1-Math.max(0,Math.min(1,x)),3);
/* on / off: the same key again hides it; the other key swaps the look */
function toggle(mode){if(G.mode===mode&&!G.out){hide();return;}
  if(!accts().length&&!String(C.link||"").trim()){X.toast("Add the giving details first: Graphics → Giving screen.",5000);openUi();return;}
  if(window.TRMWO_PROOF&&window.TRMWO_PROOF.gate("give",()=>toggle(mode)))return;   // a last spelling check before it goes on air
  G.mode=mode;G.at=now();G.out=0;ui();}
function hide(){if(G.mode&&!G.out){G.out=now();setTimeout(()=>{if(G.out&&now()-G.out>=450){G.mode=null;G.out=0;ui();}},500);}ui();}
function drawQr(ctx,x,y,s,M){const n=M.length,q=s/(n+4);ctx.fillStyle="#ffffff";rr(ctx,x,y,s,s,s*.06);ctx.fill();ctx.fillStyle="#111111";
  for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(M[r][c])ctx.fillRect(x+(c+2)*q,y+(r+2)*q,Math.ceil(q),Math.ceil(q));}
function rr(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect?ctx.roundRect(x,y,w,h,r):ctx.rect(x,y,w,h);}
function fit(ctx,t,max,size,weight,fam){let s=size;ctx.font=oFont(weight,s,fam);while(s>10&&ctx.measureText(t).width>max){s-=1;ctx.font=oFont(weight,s,fam);}return s;}
/* the drawing: k = 0..1 for the slide in / out */
function drawGive(ctx,W,H){if(!G.mode||api.hold)return;   // api.hold: another overlay in the same spot is showing (the one-at-a-time rule in index.html)
  const t=now(),st=sty(),fam=st.fam,acc=st.acc||"#f2b134";
  const kIn=ease((t-G.at)/500),k=G.out?1-ease((t-G.out)/450):kIn;if(k<=0)return;
  const A=accts(),M=qr(),u=H/1080;
  ctx.save();
  if(G.mode==="lower"){
    const h=Math.round(H*.25),y=H-h-H*.035+(1-k)*(h+H*.05),x=W*.035,w=W*.93;ctx.globalAlpha=Math.min(1,k*1.4);
    ctx.fillStyle="#0a0d14";rr(ctx,x,y,w,h,22*u);ctx.fill();ctx.fillStyle=acc;rr(ctx,x,y,10*u,h,[22*u,0,0,22*u]);ctx.fill();
    const pad=34*u,qs=M?h-pad*1.3:0,qx=x+w-pad*.6-qs,left=x+pad+10*u;
    // title and message
    const tw=Math.min(w*.3,(qx-left)*.42);let s=fit(ctx,C.title,tw,54*u,800,fam);ctx.fillStyle=acc;ctx.textBaseline="top";ctx.fillText(C.title,left,y+pad*.9);
    if(C.msg){ctx.fillStyle="#e8ecf2";const ms=Math.min(28*u,s*.55);ctx.font=oFont(500,ms,fam);wrap(ctx,C.msg,left,y+pad*.9+s*1.25,tw,ms*1.3,3);}
    // accounts: side by side, or taking turns when they do not fit
    const ax=left+tw+pad,aw=(M?qx-pad:x+w-pad)-ax;
    if(A.length){const per=aw/A.length>360*u?A.length:1,list=per===A.length?A:[A[Math.floor((t/1000)/Math.max(3,C.secs||6))%A.length]],cw=aw/list.length;
      list.forEach((a,i)=>acct(ctx,a,ax+i*cw,y+pad*.8,cw-20*u,h-pad*1.6,u,fam,acc,false));
      if(per!==A.length){A.forEach((_,i)=>{ctx.fillStyle=A[i]===list[0]?acc:"rgba(255,255,255,.3)";ctx.beginPath();ctx.arc(ax+i*18*u+6*u,y+h-pad*.55,5*u,0,7);ctx.fill();});}}
    if(M){drawQr(ctx,qx,y+(h-qs)/2-10*u,qs,M);ctx.fillStyle="#e8ecf2";ctx.font=oFont(600,20*u,fam);ctx.textAlign="center";ctx.textBaseline="top";ctx.fillText(C.cap||"",qx+qs/2,y+(h-qs)/2-10*u+qs+4*u);ctx.textAlign="left";}
  }else{
    ctx.globalAlpha=k;const g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,"#0b0f18");g.addColorStop(1,shade(acc,-.72));ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
    ctx.globalAlpha=k;const dy=(1-k)*40*u,pad=110*u,qs=M?Math.min(H*.42,W*.26):0,qx=W-pad-qs;
    ctx.textBaseline="top";let s=fit(ctx,C.title,W-pad*2,104*u,800,fam);ctx.fillStyle=acc;ctx.fillText(C.title,pad,pad*.8+dy);
    let y=pad*.8+s*1.25+dy;if(C.msg){ctx.fillStyle="#e8ecf2";ctx.font=oFont(500,38*u,fam);y=wrap(ctx,C.msg,pad,y,(M?qx-pad*1.5:W-pad*2),50*u,2)+24*u;}
    const aw=(M?qx-pad*1.4:W-pad*2),ah=Math.min(214*u,(H-y-pad*.6)/Math.max(1,A.length)-18*u),sc=Math.min(1.25,1.25*ah/(214*u));
    A.forEach((a,i)=>{const cy=y+i*(ah+18*u);ctx.fillStyle="rgba(255,255,255,.07)";rr(ctx,pad,cy,aw,ah,18*u);ctx.fill();acct(ctx,a,pad+28*u,cy+18*u,aw-56*u,ah-36*u,u*sc,fam,acc,true);});
    if(M){const qy=Math.max(y,(H-qs)/2-20*u);drawQr(ctx,qx,qy,qs,M);ctx.fillStyle="#e8ecf2";ctx.font=oFont(700,32*u,fam);ctx.textAlign="center";ctx.fillText(C.cap||"",qx+qs/2,qy+qs+16*u);ctx.textAlign="left";}
  }
  ctx.restore();}
function acct(ctx,a,x,y,w,h,u,fam,acc,big){ctx.textBaseline="top";
  const b=String(a.bank||"").toUpperCase(),n=String(a.num||""),nm=String(a.name||"");
  ctx.fillStyle=acc;let s=fit(ctx,b,w,(big?30:24)*u,700,fam);ctx.fillText(b,x,y);
  ctx.fillStyle="#ffffff";const ns=fit(ctx,n,w,(big?64:52)*u,800,fam);ctx.fillText(n,x,y+s*1.3);
  ctx.fillStyle="#cfd6e0";fit(ctx,nm,w,(big?30:24)*u,500,fam);ctx.fillText(nm,x,y+s*1.3+ns*1.15);}
function wrap(ctx,t,x,y,w,lh,max){const words=String(t).split(/\s+/);let line="",n=0;
  for(const wd of words){const tt=line?line+" "+wd:wd;if(ctx.measureText(tt).width>w&&line){ctx.fillText(line,x,y);y+=lh;line=wd;if(++n>=max-1){break;}}else line=tt;}
  if(line){ctx.fillText(line,x,y);y+=lh;}return y;}
function shade(hex,p){const m=/^#?([0-9a-f]{6})$/i.exec(hex||"");if(!m)return "#20140a";const v=parseInt(m[1],16);let r=v>>16,g=v>>8&255,b=v&255;
  const f=c=>Math.round(p<0?c*(1+p):c+(255-c)*p);return `rgb(${f(r)},${f(g)},${f(b)})`;}
/* the settings box in Overlays */
function ui(){const L=$("#gvLower"),F=$("#gvFull");if(!L)return;L.classList.toggle("on",G.mode==="lower"&&!G.out);F.classList.toggle("on",G.mode==="full"&&!G.out);L.setAttribute("aria-pressed",String(G.mode==="lower"&&!G.out));F.setAttribute("aria-pressed",String(G.mode==="full"&&!G.out));}
function fill(){$("#gvTitle").value=C.title||"";$("#gvMsg").value=C.msg||"";$("#gvLink").value=C.link||"";$("#gvCap").value=C.cap||"";
  for(let i=0;i<3;i++){const a=(C.accts||[])[i]||{};$("#gvB"+i).value=a.bank||"";$("#gvN"+i).value=a.num||"";$("#gvA"+i).value=a.name||"";}}
function read(){C.title=$("#gvTitle").value.trim();C.msg=$("#gvMsg").value.trim();C.link=$("#gvLink").value.trim();C.cap=$("#gvCap").value.trim();
  C.accts=[0,1,2].map(i=>({bank:$("#gvB"+i).value.trim(),num:$("#gvN"+i).value.trim(),name:$("#gvA"+i).value.trim()}));save();
  $("#gvQrWarn").hidden=!(C.link&&!qr());}
let prevT=0;function preview(){const c=$("#gvPrev");if(!c||!c.offsetParent){prevT=0;return;}const g=c.getContext("2d"),W=c.width,H=c.height;
  g.fillStyle="#2a3140";g.fillRect(0,0,W,H);g.fillStyle="#3a4456";g.fillRect(W*.3,H*.12,W*.4,H*.6);
  const keep={...G};G.mode=$("#gvPrevFull").checked?"full":"lower";G.at=now()-2000;G.out=0;drawGive(g,W,H);Object.assign(G,keep);prevT=requestAnimationFrame(preview);}
function openUi(){try{X.openDrawer("graphics");}catch{}setTimeout(()=>{const b=$("#giveBox");if(b)b.scrollIntoView({block:"start",behavior:"smooth"});},250);}
function wire(){if(!$("#giveBox"))return;fill();ui();
  $("#giveBox").addEventListener("input",read);$("#gvLower").onclick=()=>toggle("lower");$("#gvFull").onclick=()=>toggle("full");$("#gvHide").onclick=hide;
  $("#gvPrevFull").onchange=()=>{};
  new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)&&!prevT)preview();}).observe($("#gvPrev"));}
wire();
const api={drawGive,toggle,hide,openUi,G,cfg:()=>C,hold:false};window.TRMWO_GIVE=api;return api;
};
