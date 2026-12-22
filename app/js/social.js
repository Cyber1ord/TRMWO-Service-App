/* Revival Studio: Social media and Offering lower thirds
 * Loaded before the app (see index.html). The app calls TRMWO_social() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_social=function(X){
const store=X.store;
const toast=(...a)=>X.toast(...a),now=(...a)=>X.now(...a),fxNewBefore=(...a)=>X.fxNewBefore(...a),fxNewAfter=(...a)=>X.fxNewAfter(...a),$=X.$,openDrawer=(...a)=>X.openDrawer(...a),$$=(...a)=>X.$$(...a),writeField=(...a)=>X.writeField(...a);
/* ---------- Social media and Offering lower thirds (v1.29) ---------- */

(function(){
const PLAT={youtube:{n:"YouTube",c:"#ff0000"},facebook:{n:"Facebook",c:"#1877f2"},instagram:{n:"Instagram",c:"#d62976"},tiktok:{n:"TikTok",c:"#111111"},x:{n:"X (Twitter)",c:"#000000"},whatsapp:{n:"WhatsApp",c:"#25d366"},telegram:{n:"Telegram",c:"#27a7e7"},zoom:{n:"Zoom",c:"#2d8cff"},website:{n:"Website",c:"#f2b134"}};
const CTAS=["Follow us","Like this video","Share this link","Subscribe to our channel","Turn on notifications","Join us on","Comment below","Visit our website","Watch us on","Invite a friend"];
const ANIMS=[["slide","Slide in from the side"],["rise","Rise up"],["drop","Drop down"],["wipe","Wipe across"],["pop","Pop (zoom bounce)"],["bounce","Bounce up"],["flip","Flip up"],["fade","Fade"],["lightleak","Light leak"],["glass","Glass"],["puzzle","Puzzle"],["thunder","Thunder"],["auto","A different one each time"]];
const THEMES=[["dark","Dark and gold"],["gold","Gold"],["light","White"],["brand","Platform colour / green"],["glass","Glass"]];
const POS=[["bl","Bottom left"],["bc","Bottom centre"],["br","Bottom right"],["tl","Top left"],["tr","Top right"]];
const BANKS=["Access Bank","Citibank","Ecobank","Fidelity Bank","First Bank","FCMB","GTBank","Heritage Bank","Keystone Bank","Opay","Palmpay","Polaris Bank","Stanbic IBTC","Sterling Bank","UBA","Union Bank","Unity Bank","Wema Bank","Zenith Bank"];
const PURPOSES=["Offering","Tithe","Thanksgiving","First fruit","Seed","Building project","Welfare","Missions","Special offering"];
const DIN=750,DOUT=550,AUTO=["slide","rise","wipe","pop","bounce","flip","lightleak","glass","puzzle","thunder"];
const esc=s=>String(s==null?"":s).replace(/[<&>"]/g,c=>({"<":"&lt;","&":"&amp;",">":"&gt;",'"':"&quot;"}[c]));
const uid=()=>Math.random().toString(36).slice(2,9);
function mkR(key,cfg){return {key,on:false,phase:"idle",pt:0,idx:0,pend:null,seq:0,items:store.get(key+"Items",[]),cfg:{...cfg,...store.get(key+"Cfg",{})}};}
const SO=mkR("so",{mode:"cycle",hold:7,gap:1.5,anim:"slide",pos:"bl",theme:"dark",size:100,autohide:false});
const OF=mkR("of",{mode:"single",hold:12,gap:1.2,anim:"rise",pos:"bl",theme:"dark",size:100,autohide:false});
const BK=mkR("bk",{mode:"cycle",hold:9,gap:1.2,anim:"slide",pos:"bl",theme:"dark",size:100,autohide:false});
const CAP={on:false,a:0,touch:0,lt:0,cfg:{lines:2,size:100,pos:"bottom",bg:"band",hold:6,interim:true,...store.get("capCfg",{})}};
const BKTAGS=["New book","Now available","Best seller","Recommended","Free download","Order now"];
const save=R=>{try{store.set(R.key+"Items",R.items);store.set(R.key+"Cfg",R.cfg);}catch(e){toast("Couldn't save: the browser storage is full. Use smaller logos.",5000);}};

/* ---- timing: in, hold, out, gap (then the next one) ---- */
function adv(R){
  const n=R.items.length,t=now(),c=R.cfg;if(!n&&R.on)R.on=false;
  if(R.phase==="idle"){if(R.on&&n){R.idx=Math.min(R.idx,n-1);R.phase="in";R.pt=t;R.seq++;}return;}
  const d=t-R.pt;
  if(R.phase==="in"){if(!R.on){R.phase="out";R.pt=t-Math.max(0,DOUT*(1-Math.min(1,d/DIN)));R.pt=t;}else if(d>=DIN){R.phase="hold";R.pt=t;}}
  else if(R.phase==="hold"){const timeUp=d>=c.hold*1000;
    if(R.on&&c.mode==="single"&&c.autohide&&timeUp&&R.pend==null){R.on=false;}
    if(!R.on||R.pend!=null||(c.mode==="cycle"&&timeUp)){R.phase="out";R.pt=t;}}
  else if(R.phase==="out"){if(d>=DOUT){if(R.on){R.idx=R.pend!=null?Math.min(R.pend,n-1):(R.idx+1)%n;R.pend=null;R.phase="gap";R.pt=t;}else{R.phase="idle";R.pend=null;}}}
  else if(R.phase==="gap"){if(!R.on)R.phase="idle";else if(d>=c.gap*1000){R.phase="in";R.pt=t;R.seq++;}}
  if(R.was!==R.on){R.was=R.on;sync();}
}
const vis=R=>{const d=now()-R.pt;return R.phase==="in"?Math.min(1,d/DIN):R.phase==="hold"?1:R.phase==="out"?1-Math.min(1,d/DOUT):0;};
const eo=u=>1-Math.pow(1-u,3),ei=u=>u*u*u,ob=u=>{const c=1.70158;return 1+(c+1)*Math.pow(u-1,3)+c*Math.pow(u-1,2);};
const bo=u=>{const n=7.5625,d=2.75;if(u<1/d)return n*u*u;if(u<2/d)return n*(u-=1.5/d)*u+.75;if(u<2.5/d)return n*(u-=2.25/d)*u+.9375;return n*(u-=2.625/d)*u+.984375;};
function animate(ctx,a,u,out,x,y,w,h,W,right){
  const v=out?1-ei(1-u):eo(u);ctx.globalAlpha=1;
  switch(a){
    case "slide":ctx.translate((right?(W-x+20):-(x+w+60))*(1-v),0);break;
    case "rise":ctx.translate(0,h*2.4*(1-v));ctx.globalAlpha=v;break;
    case "drop":ctx.translate(0,-h*3*(1-v));ctx.globalAlpha=v;break;
    case "wipe":ctx.beginPath();ctx.rect(right?x+w*(1-v)-6:x-6,y-h,w*v+12,h*3);ctx.clip();break;
    case "pop":{const s=.5+.5*(out?v:ob(u));ctx.translate(x+w/2,y+h/2);ctx.scale(s,s);ctx.translate(-(x+w/2),-(y+h/2));ctx.globalAlpha=Math.min(1,v*1.5);break;}
    case "bounce":ctx.translate(0,h*3*(1-(out?v:bo(u))));ctx.globalAlpha=Math.min(1,v*4);break;
    case "flip":ctx.translate(x,y+h);ctx.scale(1,Math.max(.001,v));ctx.translate(-x,-(y+h));ctx.globalAlpha=v;break;
    case "lightleak":case "glass":case "puzzle":case "thunder":ctx.globalAlpha=Math.max(0,Math.min(1,fxNewBefore(ctx,a,u,out,x,y,w,h)));break;
    default:ctx.globalAlpha=v;}
}

/* ---- drawing helpers ---- */
function rr(c,x,y,w,h,r){r=Math.min(r,w/2,h/2);c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();}
const FONT="Barlow, 'Segoe UI', Arial, sans-serif";
function spaced(c,px){try{c.letterSpacing=px+"px";}catch{}}
function theme(name,it){const P=PLAT[it&&it.plat];
  switch(name){
    case "gold":return {bg:"#f2b134",txt:"#1a1200",acc:"#5a3c00",sub:"#3a2a00",bd:"#00000030"};
    case "light":return {bg:"#ffffff",txt:"#0b1220",acc:"#c8102e",sub:"#4a5568",bd:"#00000030"};
    case "brand":return P?{bg:P.c,txt:"#ffffff",acc:"#ffffffd0",sub:"#ffffffd0",bd:"#ffffff55",onBrand:true}:{bg:"#0b3d2e",txt:"#ffffff",acc:"#f2d27a",sub:"#cfe8dc",bd:"#ffffff40"};
    case "glass":return {bg:"rgba(10,14,20,.62)",txt:"#ffffff",acc:"#f2b134",sub:"#e2e8f0",bd:"#ffffff66"};
    default:return {bg:"#0a0e14",txt:"#ffffff",acc:"#f2b134",sub:"#c8d0dc",bd:"#f2b13499"};}}
function icon(c,plat,cx,cy,r,onBrand){
  const P=PLAT[plat]||PLAT.website,bgc=onBrand?"#ffffff":P.c,fg=onBrand?P.c:"#ffffff";
  c.save();c.beginPath();c.arc(cx,cy,r,0,7);c.fillStyle=bgc;c.fill();if(!onBrand&&(plat==="tiktok"||plat==="x")){c.lineWidth=r*.07;c.strokeStyle="#ffffffaa";c.stroke();}
  c.fillStyle=fg;c.strokeStyle=fg;c.lineCap="round";c.lineJoin="round";c.textAlign="center";c.textBaseline="middle";
  const txt=(s,sz,dx,dy)=>{c.font=`800 ${r*sz}px ${FONT}`;c.fillText(s,cx+r*(dx||0),cy+r*(dy||0));};
  switch(plat){
    case "youtube":c.beginPath();c.moveTo(cx-.26*r,cy-.42*r);c.lineTo(cx+.48*r,cy);c.lineTo(cx-.26*r,cy+.42*r);c.closePath();c.fill();break;
    case "facebook":txt("f",1.6,.06,.1);break;
    case "instagram":c.lineWidth=r*.15;rr(c,cx-.5*r,cy-.5*r,r,r,r*.3);c.stroke();c.beginPath();c.arc(cx,cy,.23*r,0,7);c.stroke();c.beginPath();c.arc(cx+.3*r,cy-.3*r,.06*r,0,7);c.fill();break;
    case "tiktok":txt("♪",1.5,0,.05);break;
    case "x":txt("X",1.25,0,.04);break;
    case "whatsapp":c.lineWidth=r*.15;c.beginPath();c.arc(cx,cy-.02*r,.5*r,0,7);c.stroke();c.beginPath();c.moveTo(cx-.5*r,cy+.62*r);c.lineTo(cx-.46*r,cy+.2*r);c.lineTo(cx-.12*r,cy+.46*r);c.closePath();c.fill();c.beginPath();c.arc(cx,cy-.02*r,.16*r,0,7);c.fill();break;
    case "telegram":c.beginPath();c.moveTo(cx-.62*r,cy-.04*r);c.lineTo(cx+.6*r,cy-.46*r);c.lineTo(cx+.22*r,cy+.5*r);c.lineTo(cx-.04*r,cy+.12*r);c.closePath();c.fill();break;
    case "zoom":rr(c,cx-.62*r,cy-.34*r,.84*r,.68*r,r*.14);c.fill();c.beginPath();c.moveTo(cx+.3*r,cy);c.lineTo(cx+.68*r,cy-.3*r);c.lineTo(cx+.68*r,cy+.3*r);c.closePath();c.fill();break;
    default:c.lineWidth=r*.13;c.beginPath();c.arc(cx,cy,.56*r,0,7);c.stroke();c.beginPath();c.ellipse(cx,cy,.24*r,.56*r,0,0,7);c.stroke();c.beginPath();c.moveTo(cx-.56*r,cy);c.lineTo(cx+.56*r,cy);c.stroke();}
  c.restore();
}
const IMG=new Map();
function logoImg(it){if(!it.logo)return null;let m=IMG.get(it.id);if(!m||m.s!==it.logo){const im=new Image();im.src=it.logo;m={im,s:it.logo};IMG.set(it.id,m);}return m.im.complete&&m.im.naturalWidth?m.im:null;}

/* ---- the two designs ---- */
function bodySocial(c,k,it,cfg){
  const th=theme(cfg.theme,it),h=88*k,pad=h*.2,r=h*.34,cta=(it.cta||"").toUpperCase(),hd=it.handle||"";
  c.save();c.font=`700 ${h*.19}px ${FONT}`;spaced(c,h*.03);const w1=c.measureText(cta).width;spaced(c,0);c.font=`800 ${h*.38}px ${FONT}`;const w2=c.measureText(hd).width;c.restore();
  const w=pad+r*2+pad*.9+Math.max(w1,w2)+pad*1.4;
  return {w,h,draw(c,x,y){
    c.save();c.shadowColor="#0008";c.shadowBlur=h*.25;c.shadowOffsetY=h*.06;rr(c,x,y,w,h,h*.2);c.fillStyle=th.bg;c.fill();c.restore();
    c.lineWidth=Math.max(1,h*.025);c.strokeStyle=th.bd;rr(c,x,y,w,h,h*.2);c.stroke();
    icon(c,it.plat,x+pad+r,y+h/2,r,th.onBrand);
    const tx=x+pad+r*2+pad*.9;c.textAlign="left";c.textBaseline="alphabetic";
    c.fillStyle=th.acc;c.font=`700 ${h*.19}px ${FONT}`;spaced(c,h*.03);c.fillText(cta,tx,y+h*.36);spaced(c,0);
    c.fillStyle=th.txt;c.font=`800 ${h*.38}px ${FONT}`;c.fillText(hd,tx,y+h*.76);
  }};
}
function bodyOffering(c,k,it,cfg){
  const th=theme(cfg.theme,it),h=170*k,pad=h*.1,box=h-pad*2,purpose=(it.purpose||"Offering").toUpperCase(),bank=it.bank||"",no=it.acctNo||"",nm=it.acctName||"";
  c.save();spaced(c,h*.02);c.font=`700 ${h*.115}px ${FONT}`;let tw=c.measureText(purpose).width;spaced(c,0);
  c.font=`700 ${h*.17}px ${FONT}`;tw=Math.max(tw,c.measureText(bank).width);
  spaced(c,h*.03);c.font=`800 ${h*.3}px ${FONT}`;tw=Math.max(tw,c.measureText(no).width);spaced(c,0);
  c.font=`600 ${h*.15}px ${FONT}`;tw=Math.max(tw,c.measureText(nm).width);c.restore();
  const w=Math.max(520*k,pad+box+pad*1.1+tw+pad*1.6);
  return {w,h,draw(c,x,y){
    c.save();c.shadowColor="#0009";c.shadowBlur=h*.16;c.shadowOffsetY=h*.04;rr(c,x,y,w,h,h*.12);c.fillStyle=th.bg;c.fill();c.restore();
    c.lineWidth=Math.max(1,h*.015);c.strokeStyle=th.bd;rr(c,x,y,w,h,h*.12);c.stroke();
    c.save();rr(c,x,y,w,h,h*.12);c.clip();c.fillStyle=th.acc;c.fillRect(x,y,h*.045,h);c.restore();
    const bx=x+pad+h*.03,by=y+pad;rr(c,bx,by,box,box,h*.08);c.fillStyle="#ffffff";c.fill();
    const im=logoImg(it);
    if(im){const s=Math.min((box*.84)/im.naturalWidth,(box*.84)/im.naturalHeight);c.drawImage(im,bx+(box-im.naturalWidth*s)/2,by+(box-im.naturalHeight*s)/2,im.naturalWidth*s,im.naturalHeight*s);}
    else{c.fillStyle="#0b1220";c.font=`800 ${box*.34}px ${FONT}`;c.textAlign="center";c.textBaseline="middle";c.fillText((bank.match(/\b\w/g)||["₦"]).slice(0,3).join("").toUpperCase(),bx+box/2,by+box/2);}
    const tx=bx+box+pad*1.2;c.textAlign="left";c.textBaseline="alphabetic";
    c.fillStyle=th.acc;c.font=`700 ${h*.115}px ${FONT}`;spaced(c,h*.02);c.fillText(purpose,tx,y+h*.22);spaced(c,0);
    c.fillStyle=th.sub;c.font=`700 ${h*.17}px ${FONT}`;c.fillText(bank,tx,y+h*.43);
    c.fillStyle=th.txt;c.font=`800 ${h*.3}px ${FONT}`;spaced(c,h*.03);c.fillText(no,tx,y+h*.73);spaced(c,0);
    c.fillStyle=th.sub;c.font=`600 ${h*.15}px ${FONT}`;c.fillText(nm,tx,y+h*.92);
  }};
}

function wrapText(c,text,maxW,maxLines){const words=String(text).split(/\s+/).filter(Boolean),out=[];let cur="";
  for(const w of words){const t=cur?cur+" "+w:w;if(cur&&c.measureText(t).width>maxW){out.push(cur);cur=w;}else cur=t;}
  if(cur)out.push(cur);if(out.length>maxLines){const keep=out.slice(0,maxLines);keep[maxLines-1]=keep[maxLines-1].replace(/\s*\S*$/,"")+"…";return keep;}return out;}
function bodyBook(c,k,it,cfg){
  const th=theme(cfg.theme,{}),h0=190*k,pad=h0*.09,tag=(it.tag||"New book").toUpperCase(),au=it.author?"by "+it.author:"",pr=it.price||"",nt=it.note||"",mw=560*k;
  c.save();c.font=`800 ${h0*.2}px ${FONT}`;const tl=wrapText(c,it.title||"",mw,2);c.restore();
  const rows=[{t:tag,f:`700 ${h0*.11}px ${FONT}`,col:th.acc,ls:h0*.02,lh:h0*.17}];
  for(const l of tl)rows.push({t:l,f:`800 ${h0*.2}px ${FONT}`,col:th.txt,lh:h0*.235});
  if(au)rows.push({t:au,f:`600 ${h0*.14}px ${FONT}`,col:th.sub,lh:h0*.19});
  if(pr)rows.push({t:pr,f:`800 ${h0*.22}px ${FONT}`,col:th.acc,lh:h0*.26,gap:h0*.03});
  if(nt)rows.push({t:nt,f:`600 ${h0*.12}px ${FONT}`,col:th.sub,lh:h0*.17});
  const total=rows.reduce((a,r)=>a+r.lh+(r.gap||0),0),h=Math.max(h0,total+pad*2.2),ch=h-pad*2,cw=ch*.72;
  c.save();let tw=0;for(const r of rows){c.font=r.f;spaced(c,r.ls||0);tw=Math.max(tw,c.measureText(r.t).width);}spaced(c,0);c.restore();
  const w=Math.max(460*k,pad+cw+pad*1.2+tw+pad*1.6);
  return {w,h,draw(c,x,y){
    c.save();c.shadowColor="#0009";c.shadowBlur=h*.14;c.shadowOffsetY=h*.04;rr(c,x,y,w,h,h*.1);c.fillStyle=th.bg;c.fill();c.restore();
    c.lineWidth=Math.max(1,h*.014);c.strokeStyle=th.bd;rr(c,x,y,w,h,h*.1);c.stroke();
    c.save();rr(c,x,y,w,h,h*.1);c.clip();c.fillStyle=th.acc;c.fillRect(x,y,h*.04,h);c.restore();
    const bx=x+pad+h*.03,by=y+pad;
    c.save();c.shadowColor="#0008";c.shadowBlur=h*.05;c.shadowOffsetX=h*.015;c.shadowOffsetY=h*.02;rr(c,bx,by,cw,ch,h*.025);c.fillStyle="#f4f1ea";c.fill();c.restore();
    const im=logoImg(it);
    if(im){c.save();rr(c,bx,by,cw,ch,h*.025);c.clip();const s=Math.max(cw/im.naturalWidth,ch/im.naturalHeight);c.drawImage(im,bx+(cw-im.naturalWidth*s)/2,by+(ch-im.naturalHeight*s)/2,im.naturalWidth*s,im.naturalHeight*s);c.restore();}
    else{c.fillStyle=th.acc;c.font=`800 ${cw*.5}px ${FONT}`;c.textAlign="center";c.textBaseline="middle";c.fillText((it.title||"B")[0].toUpperCase(),bx+cw/2,by+ch/2);}
    c.lineWidth=Math.max(1,h*.01);c.strokeStyle="#0003";rr(c,bx,by,cw,ch,h*.025);c.stroke();
    let ty=y+(h-total)/2;const tx=bx+cw+pad*1.2;c.textAlign="left";c.textBaseline="alphabetic";
    for(const r of rows){ty+=(r.gap||0);ty+=r.lh;c.fillStyle=r.col;c.font=r.f;spaced(c,r.ls||0);c.fillText(r.t,tx,ty-r.lh*.22);spaced(c,0);}
  }};
}
/* ---- live captions: what is being said, on the screen ---- */
function capText(){let fin="",it="";try{fin=X.listen().finals.slice(-4).join(" ");if(CAP.cfg.interim)it=X.listen().interim||"";}catch{}return (fin+" "+it).replace(/\s+/g," ").trim();}
function drawCaps(c,W,H,k,reserve){
  const cfg=CAP.cfg,t=now(),dt=Math.min(120,t-(CAP.lt||t));CAP.lt=t;
  if(HID.cap)return 0;
  const want=CAP.on&&(!cfg.hold||t-CAP.touch<cfg.hold*1000);CAP.a=Math.max(0,Math.min(1,CAP.a+(want?1:-1)*dt/350));
  if(CAP.a<=0.01)return 0;const txt=capText();if(!txt)return 0;
  const fs=34*k*(cfg.size/100),lh=fs*1.28,maxW=W*.74,padX=fs*.9,padY=fs*.5;
  c.save();c.font=`700 ${fs}px ${FONT}`;const lines=wrapText(c,txt,maxW,999).slice(-cfg.lines);c.restore();
  if(!lines.length)return 0;
  let tw=0;c.save();c.font=`700 ${fs}px ${FONT}`;for(const l of lines)tw=Math.max(tw,c.measureText(l).width);c.restore();
  const w=tw+padX*2,h=lines.length*lh+padY*2,m=36*k,x=(W-w)/2,y=cfg.pos==="top"?m:H-m-reserve-h,e=eo(CAP.a);
  c.save();c.globalAlpha=e;c.translate(0,(cfg.pos==="top"?-1:1)*(1-e)*h*.5);
  if(cfg.bg==="band"){rr(c,x,y,w,h,fs*.35);c.fillStyle="rgba(0,0,0,.74)";c.fill();}
  else if(cfg.bg==="glass"){rr(c,x,y,w,h,fs*.35);c.fillStyle="rgba(10,14,20,.5)";c.fill();c.lineWidth=Math.max(1,fs*.04);c.strokeStyle="#ffffff44";c.stroke();}
  c.textAlign="center";c.textBaseline="alphabetic";c.font=`700 ${fs}px ${FONT}`;
  lines.forEach((l,i)=>{const ty=y+padY+lh*(i+1)-lh*.26;if(cfg.bg==="none"){c.lineWidth=fs*.14;c.lineJoin="round";c.strokeStyle="rgba(0,0,0,.9)";c.strokeText(l,W/2,ty);}else{c.shadowColor="#000a";c.shadowBlur=fs*.12;}c.fillStyle="#fff";c.fillText(l,W/2,ty);c.shadowBlur=0;});
  c.restore();
  return cfg.pos==="top"?0:(h+m*.35)*e;
}
/* the one-overlay-per-spot rule (index.html, ovRule) sets these while another overlay in the same spot is showing: the item keeps its place in its cycle but is not drawn */
const HID={so:false,of:false,bk:false,cap:false};
function drawOne(c,W,H,k,R,kind,reserve){
  adv(R);if(HID[kind])return;if(R.phase==="idle"||R.phase==="gap")return;const it=R.items[R.idx];if(!it)return;
  const cfg=R.cfg,sz=(cfg.size||100)/100,u=vis(R),out=R.phase==="out";
  const b=(kind==="so"?bodySocial:kind==="bk"?bodyBook:bodyOffering)(c,k*sz,it,cfg),m=44*k,right=cfg.pos==="br"||cfg.pos==="tr",ctr=cfg.pos==="bc";
  const x=ctr?(W-b.w)/2:right?W-m-b.w:m,y=cfg.pos[0]==="t"?m:H-m-reserve-b.h;
  let a=cfg.anim;if(a==="auto")a=AUTO[R.seq%AUTO.length];
  c.save();animate(c,a,u,out,x,y,b.w,b.h,W,right);b.draw(c,x,y);c.restore();if(X.NEWFX()[a]&&u<1)fxNewAfter(c,a,u,out,x,y,b.w,b.h);
}
function draw(c,W,H,k,reserve){const r=(reserve||0)+drawCaps(c,W,H,k,reserve||0);drawOne(c,W,H,k,SO,"so",r);drawOne(c,W,H,k,OF,"of",r);drawOne(c,W,H,k,BK,"bk",r);}

/* ---- panels ---- */
const opts=(a,sel)=>a.map(([v,t])=>`<option value="${v}"${v===sel?" selected":""}>${t}</option>`).join("");
const ctl=()=>`<div class="ltctl"><div class="line"><label class="field"><span>Show</span><select class="inp" data-k="mode"><option value="cycle">Cycle through all, again and again</option><option value="single">One at a time</option></select></label><label class="field" style="width:100px"><span>Stay (sec)</span><input class="inp" type="number" min="2" max="300" data-k="hold"></label><label class="field" style="width:100px"><span>Pause (sec)</span><input class="inp" type="number" min="0" max="60" step="0.5" data-k="gap"></label></div>
<div class="line"><label class="field grow"><span>Animation in and out</span><select class="inp" data-k="anim">${opts(ANIMS)}</select></label><label class="field grow"><span>Position</span><select class="inp" data-k="pos">${opts(POS)}</select></label><label class="field grow"><span>Style</span><select class="inp" data-k="theme">${opts(THEMES)}</select></label></div>
<label class="field"><span>Size <output data-o="size"></output></span><input type="range" min="60" max="160" step="5" data-k="size"></label>
<label class="check"><input type="checkbox" data-k="autohide"> In “one at a time”, hide it after the stay time</label>
<div class="line"><button class="btn" type="button" data-a="prev">◀ Previous</button><button class="btn primary" type="button" data-a="go">Show</button><button class="btn" type="button" data-a="next">Next ▶</button></div></div>`;
const PANELS=`<div class="pb" data-ovp="social" hidden>
<div class="hint">Follow, like, share and subscribe messages with the platform icon and your handle, in the lower third. Add as many as you like.</div>
<div class="line"><label class="field"><span>Platform</span><select class="inp" id="soPlat">${opts(Object.entries(PLAT).map(([k,v])=>[k,v.n]))}</select></label><label class="field grow"><span>Handle or link</span><input class="inp" id="soHandle" placeholder="@therevivalistministries" spellcheck="false"></label></div>
<div class="line"><label class="field grow"><span>Message</span><select class="inp" id="soCta">${CTAS.map(x=>`<option>${x}</option>`).join("")}<option value="">Write my own…</option></select></label><label class="field grow"><span>My own message</span><input class="inp" id="soOwn" placeholder="Join our prayer line"></label></div>
<div class="line"><button class="btn primary" type="button" id="soAdd">Add</button><button class="btn" type="button" id="soCancel" hidden>Cancel</button></div>
<div class="ltlist" id="soList"></div>${ctl()}</div>
<div class="pb" data-ovp="offering" hidden>
<div class="hint">Account details for offerings, tithes and projects, in the lower third. Add as many accounts as you need, each with its own bank logo.</div>
<div class="line"><label class="field grow"><span>Bank name</span><input class="inp" id="ofBank" list="ofBanks" placeholder="e.g. GTBank" spellcheck="false"></label><label class="field grow"><span>Offering purpose</span><input class="inp" id="ofPurpose" list="ofPurposes" placeholder="e.g. Tithe"></label></div>
<div class="line"><label class="field grow"><span>Account number</span><input class="inp" id="ofNo" inputmode="numeric" placeholder="0123456789"></label><label class="field grow"><span>Account name</span><input class="inp" id="ofName" placeholder="The Revivalist Ministries"></label></div>
<div class="line"><label class="field grow"><span>Bank logo</span><span class="lgrow"><img id="ofLogoPv" alt="" hidden><button class="btn sm" type="button" id="ofLogoBtn">Choose logo…</button><button class="btn sm" type="button" id="ofLogoClr" hidden>Remove</button></span></label><input type="file" id="ofLogoF" accept="image/*" hidden></div>
<datalist id="ofBanks">${BANKS.map(x=>`<option value="${x}">`).join("")}</datalist><datalist id="ofPurposes">${PURPOSES.map(x=>`<option value="${x}">`).join("")}</datalist>
<div class="line"><button class="btn primary" type="button" id="ofAdd">Add account</button><button class="btn" type="button" id="ofCancel" hidden>Cancel</button></div>
<div class="ltlist" id="ofList"></div>${ctl()}</div>
<div class="pb" data-ovp="books" hidden>
<div class="hint">Show books (yours, or ones you recommend) with the cover, title, author and price, sliding in on the lower third. Add as many as you like.</div>
<div class="line"><label class="field grow"><span>Book title</span><input class="inp" id="bkTitle" placeholder="e.g. The Power of Prayer"></label><label class="field grow"><span>Author</span><input class="inp" id="bkAuthor" placeholder="e.g. Pastor John Adeyemi"></label></div>
<div class="line"><label class="field" style="width:130px"><span>Price (optional)</span><input class="inp" id="bkPrice" placeholder="₦3,500"></label><label class="field grow"><span>Label</span><input class="inp" id="bkTag" list="bkTags" placeholder="New book"></label><label class="field grow"><span>Short note (optional)</span><input class="inp" id="bkNote" placeholder="Available at the bookshop"></label></div>
<div class="line"><label class="field grow"><span>Cover picture</span><span class="lgrow"><img id="bkCoverPv" alt="" hidden><button class="btn sm" type="button" id="bkCoverBtn">Choose cover…</button><button class="btn sm" type="button" id="bkCoverClr" hidden>Remove</button></span></label><input type="file" id="bkCoverF" accept="image/*" hidden></div>
<datalist id="bkTags">${BKTAGS.map(x=>`<option value="${x}">`).join("")}</datalist>
<div class="line"><button class="btn primary" type="button" id="bkAdd">Add book</button><button class="btn" type="button" id="bkCancel" hidden>Cancel</button></div>
<div class="ltlist" id="bkList"></div>${ctl()}</div>
<div class="pb" data-ovp="captions" hidden>
<div class="hint">Shows what is being said, live, on the screen. Start listening first (Listen tab). Turn captions on or off here or with the <b>Captions</b> button on the dashboard.</div>
<div class="line"><label class="field grow"><span>Lines</span><select class="inp" data-c="lines"><option value="1">1 line</option><option value="2">2 lines</option><option value="3">3 lines</option></select></label><label class="field grow"><span>Position</span><select class="inp" data-c="pos"><option value="bottom">Bottom</option><option value="top">Top</option></select></label><label class="field grow"><span>Background</span><select class="inp" data-c="bg"><option value="band">Dark band</option><option value="glass">Glass</option><option value="none">None (outlined text)</option></select></label></div>
<label class="field"><span>Text size <output data-co="size"></output></span><input type="range" min="60" max="180" step="5" data-c="size"></label>
<label class="field" style="width:260px"><span>Hide after silence (seconds, 0 = stay on)</span><input class="inp" type="number" min="0" max="60" data-c="hold"></label>
<label class="check"><input type="checkbox" data-c="interim"> Show the words as they are spoken (before the sentence ends)</label>
<div class="line"><button class="btn primary" type="button" data-ca="go">Show captions</button></div></div>`;
const tabs=`<button role="tab" aria-selected="false" data-ov="social">Social</button><button role="tab" aria-selected="false" data-ov="books">Books</button><button role="tab" aria-selected="false" data-ov="captions">Captions</button>`;
document.querySelector('.subtabs[aria-label="Overlay type"] [data-ov="style"]').insertAdjacentHTML("beforebegin",tabs);
document.querySelector('[data-ovp="ticker"]').insertAdjacentHTML("afterend",PANELS);
document.body.insertAdjacentHTML("beforeend",'<div id="ltBtns" hidden><button class="btn" id="btnSO" type="button" aria-pressed="false" title="Social media lower third">Social</button><button class="btn" id="btnOF" type="button" aria-pressed="false" title="Offering account lower third">Offering</button><button class="btn" id="btnBK" type="button" aria-pressed="false" title="Books lower third">Books</button><button class="btn" id="btnCAP" type="button" aria-pressed="false" title="Live captions on the screen">Captions</button></div>');

function sync(){
  for(const [R,btn,tab] of [[SO,"#btnSO","social"],[OF,"#btnOF","offering"],[BK,"#btnBK","books"]]){
    const b=$(btn);b.classList.toggle("onair",R.on);b.setAttribute("aria-pressed",String(R.on));
    const t=$(`.subtabs [data-ov="${tab}"]`);if(t){t.querySelector(".dot")?.remove();if(R.on)t.insertAdjacentHTML("beforeend",'<span class="dot" aria-label="on air"></span>');}
    const p=$(`[data-ovp="${tab}"]`);const g=p.querySelector('[data-a="go"]');g.textContent=R.on?"■ Hide":(R.cfg.mode==="cycle"?"▶ Start":"▶ Show");g.classList.toggle("primary",!R.on);
  }
  {const b=$("#btnCAP");b.classList.toggle("onair",CAP.on);b.setAttribute("aria-pressed",String(CAP.on));const t=$('.subtabs [data-ov="captions"]');t.querySelector(".dot")?.remove();if(CAP.on)t.insertAdjacentHTML("beforeend",'<span class="dot" aria-label="on air"></span>');
    const g=$('[data-ovp="captions"] [data-ca="go"]');g.textContent=CAP.on?"■ Hide captions":"▶ Show captions";g.classList.toggle("primary",!CAP.on);}
  const rb=$('.rail [data-open="overlays"]');if(rb&&!rb.querySelector(".dot")&&(SO.on||OF.on||BK.on||CAP.on))rb.insertAdjacentHTML("beforeend",'<span class="dot" aria-label="on air"></span>');
}
function toggle(R,label,tab){
  if(R.on){if(X.pvGate(R.key,true))return;R.on=false;sync();return;}
  if(!R.items.length){toast("Add the first "+label+" details first.");const tb=$(`.subtabs [data-ov="${tab}"]`);if(tb){openDrawer("overlays");tb.click();}else if(window.TRMWO_GIVE)window.TRMWO_GIVE.openUi();return;}   // (offering details now live in Giving)
  if(X.pvGate(R.key,false))return;
  R.on=true;sync();
}
function step(R,d){const n=R.items.length;if(!n)return;if(!R.on){R.idx=((R.phase==="idle"?R.idx+d:R.idx)+n)%n;if(X.pvPut(R.key))return;R.on=true;}else R.pend=(R.idx+d+n)%n;sync();}
function showIdx(R,i){if(!R.on){R.idx=i;if(X.pvPut(R.key))return;R.on=true;}else R.pend=i;sync();}

function bind(R,tab,listSel,rowText,swatch,onEdit,onDel){
  const P=$(`[data-ovp="${tab}"]`);
  P.querySelectorAll("[data-k]").forEach(e=>{const k=e.dataset.k;if(e.type==="checkbox")e.checked=!!R.cfg[k];else e.value=R.cfg[k];
    const upd=()=>{R.cfg[k]=e.type==="checkbox"?e.checked:(e.type==="number"||e.type==="range")?(+e.value||0):e.value;const o=P.querySelector(`[data-o="${k}"]`);if(o)o.textContent=R.cfg[k]+"%";save(R);sync();};
    e.addEventListener("input",upd);e.addEventListener("change",upd);const o=P.querySelector(`[data-o="${k}"]`);if(o)o.textContent=R.cfg[k]+"%";});
  P.querySelector('[data-a="go"]').onclick=()=>toggle(R,tab==="social"?"social media":"offering account",tab);
  P.querySelector('[data-a="prev"]').onclick=()=>step(R,-1);P.querySelector('[data-a="next"]').onclick=()=>step(R,1);
  const render=()=>{const L=$(listSel);L.innerHTML="";
    if(!R.items.length){L.innerHTML='<div class="hint">Nothing added yet.</div>';return;}
    R.items.forEach((it,i)=>{const row=document.createElement("div");row.className="ltrow";
      row.innerHTML=`<span class="lts" aria-hidden="true"></span><span class="ltt"></span><span class="ltb"><button class="btn sm" type="button" data-b="up" title="Move up">▲</button><button class="btn sm" type="button" data-b="dn" title="Move down">▼</button><button class="btn sm primary" type="button" data-b="show">Show</button><button class="btn sm" type="button" data-b="edit">Edit</button><button class="btn sm" type="button" data-b="del" title="Delete">✕</button></span>`;
      swatch(row.querySelector(".lts"),it);row.querySelector(".ltt").innerHTML=rowText(it);row.classList.toggle("on",R.on&&R.idx===i);
      row.querySelector('[data-b="show"]').onclick=()=>showIdx(R,i);
      row.querySelector('[data-b="edit"]').onclick=()=>onEdit(it);
      row.querySelector('[data-b="up"]').onclick=()=>{if(i>0){[R.items[i-1],R.items[i]]=[R.items[i],R.items[i-1]];save(R);render();}};
      row.querySelector('[data-b="dn"]').onclick=()=>{if(i<R.items.length-1){[R.items[i+1],R.items[i]]=[R.items[i],R.items[i+1]];save(R);render();}};
      row.querySelector('[data-b="del"]').onclick=e=>{const b=e.currentTarget;if(!b.dataset.armed){b.dataset.armed="1";b.textContent="Sure?";setTimeout(()=>{delete b.dataset.armed;b.textContent="✕";},2500);return;}onDel(it);R.items=R.items.filter(x=>x!==it);if(!R.items.length)R.on=false;save(R);render();sync();};
      L.appendChild(row);});};
  render();return render;
}
/* social form */
let soEdit=null;
const soRender=bind(SO,"social","#soList",it=>`<b>${esc((PLAT[it.plat]||PLAT.website).n)}</b> · ${esc(it.handle)}<br><small>${esc(it.cta)}</small>`,(el,it)=>{el.style.background=(PLAT[it.plat]||PLAT.website).c;},
  it=>{soEdit=it;$("#soPlat").value=it.plat;$("#soHandle").value=it.handle;const known=CTAS.includes(it.cta);$("#soCta").value=known?it.cta:"";$("#soOwn").value=known?"":it.cta;$("#soAdd").textContent="Save";$("#soCancel").hidden=false;},()=>{});
const soReset=()=>{soEdit=null;$("#soHandle").value="";$("#soOwn").value="";$("#soAdd").textContent="Add";$("#soCancel").hidden=true;};
$("#soAdd").onclick=()=>{const handle=$("#soHandle").value.trim(),cta=($("#soCta").value||$("#soOwn").value).trim();if(!handle){toast("Type the handle or link.");return;}if(!cta){toast("Choose or write the message.");return;}
  const d={plat:$("#soPlat").value,handle,cta};if(soEdit)Object.assign(soEdit,d);else SO.items.push({id:uid(),...d});save(SO);soReset();soRender();};
$("#soCancel").onclick=soReset;
$("#soPlat").onchange=()=>{const p=$("#soPlat").value;if(p==="youtube"&&$("#soCta").value==="Follow us")$("#soCta").value="Subscribe to our channel";};
/* offering form */
let ofEdit=null,ofLogo="";
const ofLogoUi=()=>{const im=$("#ofLogoPv");im.hidden=!ofLogo;if(ofLogo)im.src=ofLogo;$("#ofLogoClr").hidden=!ofLogo;$("#ofLogoBtn").textContent=ofLogo?"Change logo…":"Choose logo…";};
const ofRender=bind(OF,"offering","#ofList",it=>`<b>${esc(it.purpose||"Offering")}</b> · ${esc(it.bank)}<br><small>${esc(it.acctNo)} · ${esc(it.acctName)}</small>`,(el,it)=>{el.style.background=it.logo?`#fff url(${it.logo}) center/80% no-repeat`:"#f2b134";},
  it=>{ofEdit=it;$("#ofBank").value=it.bank||"";$("#ofPurpose").value=it.purpose||"";$("#ofNo").value=it.acctNo||"";$("#ofName").value=it.acctName||"";ofLogo=it.logo||"";ofLogoUi();$("#ofAdd").textContent="Save";$("#ofCancel").hidden=false;},it=>{IMG.delete(it.id);});
const ofReset=()=>{ofEdit=null;ofLogo="";for(const i of ["#ofBank","#ofPurpose","#ofNo","#ofName"])$(i).value="";ofLogoUi();$("#ofAdd").textContent="Add account";$("#ofCancel").hidden=true;};
$("#ofLogoBtn").onclick=()=>$("#ofLogoF").click();$("#ofLogoClr").onclick=()=>{ofLogo="";ofLogoUi();};
$("#ofLogoF").onchange=e=>{const f=e.target.files[0];if(!f)return;const fr=new FileReader();fr.onload=()=>{const im=new Image();im.onload=()=>{const s=Math.min(1,256/Math.max(im.width,im.height)),c=document.createElement("canvas");c.width=Math.max(1,Math.round(im.width*s));c.height=Math.max(1,Math.round(im.height*s));c.getContext("2d").drawImage(im,0,0,c.width,c.height);ofLogo=c.toDataURL("image/png");ofLogoUi();};im.onerror=()=>toast("That picture couldn't be read.");im.src=fr.result;};fr.readAsDataURL(f);e.target.value="";};
$("#ofAdd").onclick=()=>{const bank=$("#ofBank").value.trim(),acctNo=$("#ofNo").value.trim(),acctName=$("#ofName").value.trim(),purpose=$("#ofPurpose").value.trim();
  if(!bank||!acctNo){toast("Type at least the bank name and the account number.");return;}
  const d={bank,acctNo,acctName,purpose,logo:ofLogo};if(ofEdit)Object.assign(ofEdit,d);else OF.items.push({id:uid(),...d});save(OF);ofReset();ofRender();};
$("#ofCancel").onclick=ofReset;ofLogoUi();
/* books form */
let bkEdit=null,bkCover="";
const bkCoverUi=()=>{const im=$("#bkCoverPv");im.hidden=!bkCover;if(bkCover)im.src=bkCover;$("#bkCoverClr").hidden=!bkCover;$("#bkCoverBtn").textContent=bkCover?"Change cover…":"Choose cover…";};
const bkRender=bind(BK,"books","#bkList",it=>`<b>${esc(it.title)}</b>${it.author?" · "+esc(it.author):""}<br><small>${esc([it.tag,it.price].filter(Boolean).join(" · "))}</small>`,(el,it)=>{el.style.borderRadius="6px";el.style.background=it.logo?`#fff url(${it.logo}) center/cover no-repeat`:"#f2b134";},
  it=>{bkEdit=it;$("#bkTitle").value=it.title||"";$("#bkAuthor").value=it.author||"";$("#bkPrice").value=it.price||"";$("#bkTag").value=it.tag||"";$("#bkNote").value=it.note||"";bkCover=it.logo||"";bkCoverUi();$("#bkAdd").textContent="Save";$("#bkCancel").hidden=false;},it=>{IMG.delete(it.id);});
const bkReset=()=>{bkEdit=null;bkCover="";for(const i of ["#bkTitle","#bkAuthor","#bkPrice","#bkTag","#bkNote"])$(i).value="";bkCoverUi();$("#bkAdd").textContent="Add book";$("#bkCancel").hidden=true;};
$("#bkCoverBtn").onclick=()=>$("#bkCoverF").click();$("#bkCoverClr").onclick=()=>{bkCover="";bkCoverUi();};
$("#bkCoverF").onchange=e=>{const f=e.target.files[0];if(!f)return;const fr=new FileReader();fr.onload=()=>{const im=new Image();im.onload=()=>{const s=Math.min(1,420/Math.max(im.width,im.height)),c=document.createElement("canvas");c.width=Math.max(1,Math.round(im.width*s));c.height=Math.max(1,Math.round(im.height*s));c.getContext("2d").drawImage(im,0,0,c.width,c.height);bkCover=c.toDataURL("image/jpeg",.88);bkCoverUi();};im.onerror=()=>toast("That picture couldn't be read.");im.src=fr.result;};fr.readAsDataURL(f);e.target.value="";};
$("#bkAdd").onclick=()=>{const title=$("#bkTitle").value.trim();if(!title){toast("Type the book title.");return;}
  const d={title,author:$("#bkAuthor").value.trim(),price:$("#bkPrice").value.trim(),tag:$("#bkTag").value.trim(),note:$("#bkNote").value.trim(),logo:bkCover};
  if(bkEdit)Object.assign(bkEdit,d);else BK.items.push({id:uid(),...d});save(BK);bkReset();bkRender();};
$("#bkCancel").onclick=bkReset;bkCoverUi();
$("#btnBK").onclick=()=>toggle(BK,"book","books");
/* captions */
{const P=$('[data-ovp="captions"]');
  P.querySelectorAll("[data-c]").forEach(e=>{const k=e.dataset.c;if(e.type==="checkbox")e.checked=!!CAP.cfg[k];else e.value=CAP.cfg[k];
    const upd=()=>{CAP.cfg[k]=e.type==="checkbox"?e.checked:(e.type==="number"||e.type==="range"||k==="lines")?(+e.value||0):e.value;const o=P.querySelector(`[data-co="${k}"]`);if(o)o.textContent=CAP.cfg[k]+"%";store.set("capCfg",CAP.cfg);};
    e.addEventListener("input",upd);e.addEventListener("change",upd);const o=P.querySelector(`[data-co="${k}"]`);if(o)o.textContent=CAP.cfg[k]+"%";});
  const capToggle=()=>{if(X.pvGate("cap",CAP.on))return;CAP.on=!CAP.on;if(CAP.on)CAP.touch=now();sync();if(CAP.on&&!(typeof X.listen()!=="undefined"&&X.listen().on))toast("Captions are on. Start listening (Listen tab) so there are words to show.",4500);};
  P.querySelector('[data-ca="go"]').onclick=capToggle;$("#btnCAP").onclick=capToggle;}

$("#btnSO").onclick=()=>toggle(SO,"social media","social");$("#btnOF").onclick=()=>toggle(OF,"offering account","offering");
$("#btnFadeAll").addEventListener("click",()=>{SO.on=false;OF.on=false;BK.on=false;CAP.on=false;sync();});
X.set_LTX({hide:HID,draw,sync,anyOn:()=>SO.on||OF.on||BK.on||CAP.on,hideAll(){SO.on=false;OF.on=false;BK.on=false;CAP.on=false;sync();},capTouch(){CAP.touch=now();},SO,OF,BK,CAP});
sync();
setInterval(()=>{for(const [R,l,r] of [[SO,"#soList",soRender],[OF,"#ofList",ofRender],[BK,"#bkList",bkRender]]){const rows=$$(l+" .ltrow");rows.forEach((row,i)=>row.classList.toggle("on",R.on&&R.idx===i));}},500);
})();
$$(".subtabs button").forEach(b=>b.onclick=()=>{
  const sec=b.closest("section")||document;   // each panel's tabs only switch that panel
  sec.querySelectorAll(".subtabs button").forEach(x=>x.setAttribute("aria-selected",x===b));
  sec.querySelectorAll("[data-ovp]").forEach(p=>p.hidden=p.dataset.ovp!==b.dataset.ov);
});
const STYLE_DEFAULTS={stBg:"#0a0e14",stFg:"#ffffff",stAccent:"#f2b134",stAccFg:"#1a1200",stOpacity:"90",stFont:"Barlow",sbCustom:false,sbBg:"#08142b",sbFg:"#ffffff",sbRef:"#f2c45a",sbOpacity:"88"};
const opOut=()=>{$("#stOpOut").textContent=$("#stOpacity").value+"%";$("#sbOpOut").textContent=$("#sbOpacity").value+"%";};
["stOpacity","sbOpacity"].forEach(id=>$("#"+id).addEventListener("input",opOut));
for(const [id,o] of [["vzSize","vzOut"],["lzSize","lzOut"]]){const e=$("#"+id);e.addEventListener("input",()=>{$("#"+o).textContent=e.value+"%";X.fitCache().clear();});e.addEventListener("dblclick",()=>{e.value=100;e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));});}
$("#btnStyleReset").onclick=()=>{Object.entries(STYLE_DEFAULTS).forEach(([id,v])=>writeField($("#"+id),v));X.fitCache().clear();toast("Colours reset.",1600);};
$("#stFont").addEventListener("change",()=>X.fitCache().clear());
return {opOut};
};
