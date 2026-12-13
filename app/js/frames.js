/* Revival Studio: Camera frame inputs.
 * A camera frame is an input that shows the live program picture inside a window of your own design, with offering details
 * (bank accounts, payment link and QR code, other ways to give, a message) and announcements (a panel that takes turns and a bottom ticker).
 * Loaded before the app. The app calls TRMWO_frames() once and hands over what the frames borrow from it (X). */
window.TRMWO_frames=function(X){
const FONTS={clean:["Clean",'system-ui,"Segoe UI",Roboto,Arial,sans-serif'],bold:["Bold",'"Arial Black","Segoe UI Black",Impact,sans-serif'],serif:["Serif",'Georgia,"Times New Roman",serif'],elegant:["Elegant",'"Palatino Linotype",Palatino,"Book Antiqua",serif'],mono:["Typewriter",'Consolas,"Courier New",monospace']};
FONTS.head=["Headline (tall, condensed)",'Anton,"Barlow Condensed","Arial Narrow",Impact,sans-serif'];FONTS.round=["Rounded",'Montserrat,"Segoe UI",system-ui,Arial,sans-serif'];
const TYPES={win:"Live picture window",pill:"Button / pill",text:"Text",img:"Picture / logo",qr:"QR code",accts:"Bank accounts",other:"Other ways to give",msg:"Offering message",ann:"Announcements panel",tick:"Bottom ticker"};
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
/* looping video backgrounds: one muted video element per file, played quietly and drawn like a picture */
const VID=new Map();
function getVid(key){
  if(!key)return null;let r=VID.get(key);
  if(r)return r.v.readyState>=2?r.v:null;
  const v=document.createElement("video");v.muted=true;v.loop=true;v.playsInline=true;v.preload="auto";v.setAttribute("muted","");
  r={v};VID.set(key,r);
  (async()=>{try{const x=await X.idb().get(key);if(!x||!x.blob)return;r.url=URL.createObjectURL(x.blob);v.src=r.url;v.play().catch(()=>{});}catch{}})();
  return null;
}
function dropVid(key){const r=VID.get(key);if(r){try{r.v.pause();r.v.removeAttribute("src");r.v.load();if(r.url)URL.revokeObjectURL(r.url);}catch{}VID.delete(key);}}
async function putImg(file){const key="file:fr_"+uid()+uid();await X.idb().put(key,{blob:file,type:file.type,name:file.name});IMG.delete(key);return key;}
function imgKeys(fr){const k=[];if(fr.bg&&fr.bg.img)k.push(fr.bg.img);(fr.els||[]).forEach(e=>{if(e.img)k.push(e.img);(e.items||[]).forEach(i=>{if(i&&i.img)k.push(i.img);});});(fr.styles||[]).forEach(st=>k.push(...imgKeys(st)));return k;}
function dropFrame(fr){imgKeys(fr).forEach(k=>{try{X.idb().del(k);}catch{}IMG.delete(k);dropVid(k);});}
/* QR codes are made once per text */
const QRC=new Map();
function qrOf(text){const k=String(text||"").trim();if(!k)return null;if(!QRC.has(k))QRC.set(k,window.TRMWO_QR?window.TRMWO_QR(k):null);return QRC.get(k);}
/* ---- templates ---- */
const E=(t,x,y,w,h,o)=>Object.assign({id:uid(),t,x,y,w,h},o||{});
function templates(){
  const g=X.giveDefaults?X.giveDefaults():[];
  const A=g.length?g:[{bank:"BANK NAME",name:"Account Name",num:"0123456789"}];
  return {
    styles:{n:"Animated styles (7 looks that take turns)",fr:animatedFrame()},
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

/* ---------- animated styles: a frame that cycles through several looks with a built-in transition ----------
 * One look (style) holds its own background and items. Between looks the frame plays: the words erase letter by letter, the items fade away,
 * the background changes through a soft glow, then the new words type in word by word and the pictures, QR code and buttons come in.
 * Every item has its own entrance (type, rise, slide, pop, fade), delay and duration, and every time can be changed. */
const ANIM_DEF={auto:true,hold:12,out:.6,swap:.55,build:1.3,glow:"#ffffff",amt:85};
const ENTR={type:"Type in (word by word)",rise:"Rise up",slideL:"Slide in from the left",slideR:"Slide in from the right",pop:"Pop in",fade:"Fade in",none:"Appear"};
const animOf=root=>Object.assign({},ANIM_DEF,root.anim||{});
const ez=p=>p<=0?0:p>=1?1:1-Math.pow(1-p,3);
const ezb=p=>{p=Math.max(0,Math.min(1,p));const c1=1.70158,c3=c1+1;return 1+c3*Math.pow(p-1,3)+c1*Math.pow(p-1,2);};
const sceneList=root=>{const L=[];(root.styles||[]).forEach((st,i)=>{if(st.on!==false)L.push(i);});return L.length?L:[0];};
const EL=(t,x,y,w,h,o)=>Object.assign({id:uid(),t,x,y,w,h},o||{});
const AN=(ty,delay,dur)=>({in:ty,delay,dur});
function animatedFrame(){
  const WIN=()=>EL("win",24,0,76,83,{shape:"rect",border:false,fit:"cover"});
  const H=(text,x,y,w,h,o)=>EL("text",x,y,w,h,Object.assign({text,size:100,align:"left",bold:true,f:"head",color:"#ffffff",an:AN("type",0,.8)},o||{}));
  const T=(text,x,y,w,h,o)=>EL("text",x,y,w,h,Object.assign({text,size:70,align:"left",bold:true,f:"clean",color:"#ffffff",an:AN("type",.7,.7)},o||{}));
  const G=(c1,c2,c3,seed)=>({type:"grad",c1,c2,c3,wave:true,seed});
  const dark="#5a1a00";
  const S=(name,bg,els)=>({id:uid(),name,on:true,bg,font:"clean",text:"#ffffff",accent:"#ffe9b0",els});
  return {anim:{...ANIM_DEF},sty:0,bg:G("#ff8a1f","#e63a8f"),font:"clean",text:"#ffffff",accent:"#ffe9b0",els:[],styles:[
    S("Revival is coming",G("#ff8a1f","#e63a8f","#7b2fd0",1),[WIN(),
      H("REVIVAL IS COMING TO A CITY CLOSE TO YOU.",2,3,21,31),
      EL("img",0,33,24,60,{fit:"cover",ph:"person",color:"#ffffff",an:AN("rise",.2,.7)}),
      T("JOIN OUR COMMUNITY TO STAY INFORMED",27,86,40,4.5,{size:80}),
      T("yourchurch.org/online-community",27,90.5,50,7.5,{size:90,an:AN("type",1,.7)})]),
    S("Keep the fire burning",G("#ff6a2a","#f0328a","#ffe0b0",2),[WIN(),
      H("KEEP THE FIRE BURNING",2,3,21,31),
      EL("img",1,36,21,56,{fit:"contain",ph:"phone",color:"#ffffff",an:AN("slideL",.25,.7)}),
      EL("pill",1.5,84,6.5,11,{text:"30 DAYS",bgc:"#ffc233",color:"#5a1a00",an:AN("pop",.6,.5)}),
      T("HACK DEVOTIONAL CONSISTENCY.",27,86,27,11,{color:dark,f:"head",size:85}),
      T("6AM, 12PM, 8PM (WAT) DAILY.",57,88,22,6,{color:dark,size:80,an:AN("type",1,.6)}),
      EL("qr",90.5,85,7.5,13,{text:"https://example.org/devotional",caption:"",an:AN("pop",1.1,.5)})]),
    S("Glad you made it back",G("#ff7a1c","#e8348e","#7b2fd0",3),[WIN(),
      H("Glad you made it back!",2,3,21,28,{f:"round",bold:true,size:80}),
      EL("qr",2,58,20,37,{text:"https://example.org/welcome-back",caption:"",an:AN("pop",.4,.55)}),
      T("SCAN THE CODE TO STAY IN THE LOOP",27,87,22,8,{size:75}),
      T("You are experiencing progress and joy in the faith",54,84,44,13,{size:75,f:"round",an:AN("type",1,.8)})]),
    S("We've got a global family",G("#ff8a1f","#ff4d8a","#fff0e8",4),[WIN(),
      H("WE'VE GOT A GLOBAL FAMILY.",2,3,21,32),
      EL("qr",2,58,20,37,{text:"https://example.org/cell-church",caption:"",an:AN("pop",.4,.55)}),
      T("WE'RE BIG ENOUGH TO KNOW YOU, SMALL ENOUGH TO MISS YOU.",27,86,28,11,{color:"#8a1a4a",size:70}),
      EL("pill",72,86,26,10,{text:"yourchurch.org/cell",bgc:"#ffffff",color:"#d1306a",an:AN("slideR",.9,.55)})]),
    S("Welcome home",G("#ff9a1f","#ee3b8a","#a02fd0",5),[WIN(),
      H("WELCOME HOME!",2,2,21,14),
      EL("img",0,15,24,60,{fit:"cover",ph:"person",color:"#ffffff",an:AN("rise",.25,.7)}),
      EL("qr",2,64,12,22,{text:"https://example.org/connect",caption:"",an:AN("pop",.7,.5)}),
      T("SCAN THE CODE TO CONNECT",28,87,28,5,{size:80}),
      T("WE MADE ROOM FOR YOU",62,87,34,8,{size:80,f:"head",an:AN("type",1,.7)})]),
    S("Join the celebration",G("#ff8a1f","#f0328a","#ffd9ec",6),[WIN(),
      H("JOIN THE CELEBRATION",2,2,21,15),
      EL("img",0,17,24,83,{fit:"cover",ph:"person",color:"#ffffff",an:AN("rise",.2,.8)}),
      T("WANT TO STAY UP TO DATE ON EVERYTHING?",28,85,40,4,{size:80}),
      T("Follow @yourchurch on all socials",28,89.5,60,8,{size:90,f:"round",an:AN("type",.9,.8)})]),
    S("Praise the Lord",G("#ff6a2a","#f0328a","#fff0f4",7),[WIN(),
      H("PRAISE THE LORD!",2,2,21,15),
      EL("text",2,17.5,21,3.5,{text:"HALLELUJAH!",size:90,align:"left",bold:true,f:"clean",color:"#ffe9b0",an:AN("type",.5,.6)}),
      EL("img",3,36,18,32,{fit:"contain",ph:"mega",color:"#ffffff",an:AN("pop",.3,.6)}),
      T("TESTIMONIES ARE REPLICABLE",2,74,21,14,{f:"head",size:80,an:AN("type",.8,.7)}),
      T("PLEASE SHARE YOUR TESTIMONY USING THE LINK",28,86,45,4,{size:80,color:"#6b1038"}),
      T("yourchurch.org/testimony",28,90,66,8,{size:90,f:"round",color:"#6b1038",an:AN("type",1,.7)})])
  ]};
}
const BGC=new Map();
/* the background of a look, drawn once per size (a pink and orange sweep with soft ribbons) and reused */
function bgCanvas(sf,W,H){
  const b=sf.bg||{},key=(sf.id||"")+"|"+W+"x"+H+"|"+JSON.stringify(b);let c=BGC.get(key);if(c)return c;
  if(BGC.size>40)BGC.clear();
  c=document.createElement("canvas");c.width=W;c.height=H;const g=c.getContext("2d");bgDraw(g,sf,W,H);
  if(b.wave){const sd=(b.seed||1)*1.7;for(let r=0;r<4;r++){g.beginPath();g.moveTo(0,H);
    for(let x=0;x<=W;x+=W/40){const y=H*(.55+.12*r)+Math.sin(x/W*5+sd+r*1.3)*H*.07+Math.sin(x/W*11+sd*2+r)*H*.02;g.lineTo(x,y);}
    g.lineTo(W,H);g.closePath();g.fillStyle=r%2?"rgba(255,255,255,.07)":"rgba(90,0,90,.10)";g.fill();}
    const rg=g.createRadialGradient(W*.1,H*.2,0,W*.1,H*.2,W*.35);rg.addColorStop(0,"rgba(255,255,255,.22)");rg.addColorStop(1,"rgba(255,255,255,0)");g.fillStyle=rg;g.fillRect(0,0,W,H);}
  if(b.type!=="video"&&!(b.type==="image"&&b.img&&!getImg(b.img)))BGC.set(key,c);   // a picture that is still loading is not kept, so it shows as soon as it is ready
  return c;
}
/* where the animation is: which look, which step, how far into it */
function clockOf(root,t,force){
  const A=animOf(root),L=sceneList(root),n=L.length;if(force&&force.hold!=null)A.hold=force.hold;if(root._base==null)root._base=Math.max(0,L.indexOf(root.sty));const per=A.swap+A.build+A.hold+A.out;
  let i,prev,tl,hold=A.hold;
  if(force){i=force.i;prev=force.prev;tl=force.tl;}
  else if(A.auto){
    if(root._t0==null)root._t0=t;const T=Math.max(0,t-root._t0),k=Math.floor(T/per),pos=root._base+k;
    i=L[((pos%n)+n)%n];prev=L[(((pos-1)%n)+n)%n];tl=T-k*per;
  }else{
    if(root._t0==null){root._t0=t-1e6;root._cur=L.includes(root.sty)?root.sty:L[0];root._prev=root._cur;}
    const T=t-root._t0;i=root._cur;prev=root._prev;
    if(T<A.out&&prev!==i)return {A,i:prev,prev:prev,ph:"out",p:T/A.out,tin:0,tout:T,sf:root.styles[prev]};
    tl=Math.max(0,T-(prev!==i?A.out:0));hold=1e9;
  }
  let ph,p=0,tin=0,tout=0;
  if(tl<A.swap){ph="swap";p=tl/A.swap;}
  else if(tl<A.swap+A.build){ph="in";tin=tl-A.swap;p=tin/A.build;}
  else if(tl<A.swap+A.build+hold){ph="hold";}
  else{ph="out";tout=tl-(A.swap+A.build+hold);p=tout/A.out;}
  return {A,i,prev,ph,p,tin,tout,sf:root.styles[i]};
}
/* step to the next or the previous look by hand (also used by the Next / Previous buttons) */
function step(root,dir,t){
  const L=sceneList(root),n=L.length,A=animOf(root);let cur=L.includes(root._cur)?root._cur:(L.includes(root.sty)?root.sty:L[0]);
  if(A.auto){const T=root._t0==null?0:Math.max(0,t-root._t0),per=A.swap+A.build+A.hold+A.out,k=Math.floor(T/per);root._base=(root._base==null?0:root._base)+k+dir;root._t0=t;return;}
  const j=((L.indexOf(cur)+dir)%n+n)%n;root._prev=cur;root._cur=L[j];root._t0=t;root.sty=L[j];
}
function entranceDraw(ctx,sf,e,W,H,t,o,p){
  const a=e.an||{},ty=a.in||"fade",x=e.x*W/100,y=e.y*H/100,w=e.w*W/100,h=e.h*H/100;
  const oo=Object.assign({},o);let al=1;
  if(p<=0)return;
  switch(ty){
    case "type":if(e.t==="text"||e.t==="pill"){oo.rev=p;oo.revw=true;}else al=ez(p);break;
    case "rise":ctx.translate(0,(1-ez(p))*h*.7);al=ez(p*1.5);break;
    case "slideL":ctx.translate(-(1-ez(p))*(x+w+20),0);break;
    case "slideR":ctx.translate((1-ez(p))*(W-x+20),0);break;
    case "pop":{const s=ezb(p),cx=x+w/2,cy=y+h/2;ctx.translate(cx,cy);ctx.scale(s,s);ctx.translate(-cx,-cy);al=Math.min(1,p*3);break;}
    case "none":break;
    default:al=ez(p);
  }
  ctx.globalAlpha*=al;drawEl(ctx,sf,e,W,H,t,oo);
}
function glowDraw(ctx,A,sf,W,H,p){
  const a=Math.sin(Math.PI*Math.min(1,Math.max(0,p)))*A.amt/100;if(a<=.01)return;
  const w=(sf.els||[]).find(e=>e.t==="win"),wx=w?w.x*W/100:W*.24,wy=w?w.y*H/100:0,ww=w?w.w*W/100:W*.76,wh=w?w.h*H/100:H*.83;
  ctx.save();ctx.beginPath();ctx.rect(0,0,W,H);ctx.rect(wx,wy,ww,wh);ctx.clip("evenodd");   // only the frame, never the live picture
  const col=A.glow||"#ffffff",c=X.hexA;
  const g1=ctx.createLinearGradient(0,0,W*.32,0);g1.addColorStop(0,c(col,a));g1.addColorStop(1,c(col,0));ctx.fillStyle=g1;ctx.fillRect(0,0,W*.32,H);
  const g2=ctx.createLinearGradient(0,H*.8,0,H);g2.addColorStop(0,c(col,0));g2.addColorStop(.55,c(col,a*.9));g2.addColorStop(1,c(col,a*.4));ctx.fillStyle=g2;ctx.fillRect(0,H*.8,W,H*.2);
  const sx=W*(-.1+1.2*p);const g3=ctx.createLinearGradient(sx-W*.12,0,sx+W*.12,0);g3.addColorStop(0,c(col,0));g3.addColorStop(.5,c(col,a*.85));g3.addColorStop(1,c(col,0));ctx.fillStyle=g3;ctx.fillRect(sx-W*.12,0,W*.24,H);
  ctx.restore();
}
function drawAnimated(ctx,root,W,H,t,o,force){
  const c=clockOf(root,t,force),A=c.A,sf=c.sf;if(!sf)return;
  const prevSf=root.styles[c.prev]||sf;
  const paint=st=>{if(st.bg&&st.bg.type==="video")bgDraw(ctx,st,W,H);else ctx.drawImage(bgCanvas(st,W,H),0,0);};   // a video is drawn straight in (no copy per picture)
  paint(c.ph==="swap"?prevSf:sf);
  if(c.ph==="swap"){ctx.save();ctx.globalAlpha=ez(c.p);paint(sf);ctx.restore();}
  (sf.els||[]).forEach(e=>{
    try{
      ctx.save();
      if(e.t==="win")drawEl(ctx,sf,e,W,H,t,o);
      else if(c.ph==="swap"){/* nothing on the frame while the background changes */}
      else if(c.ph==="in"){const a=e.an||{},d=a.delay==null?0:a.delay,du=Math.max(.05,a.dur==null?.6:a.dur);entranceDraw(ctx,sf,e,W,H,t,o,Math.min(1,(c.tin-d)/du));}
      else if(c.ph==="out"){
        const po=Math.min(1,c.tout/Math.max(.05,A.out));
        if(e.t==="text"||e.t==="pill"){const oo=Object.assign({},o,{rev:1-ez(po),revw:false});if(oo.rev>0)drawEl(ctx,sf,e,W,H,t,oo);}
        else{ctx.globalAlpha*=1-ez(Math.min(1,po*1.6));drawEl(ctx,sf,e,W,H,t,o);}
      }else drawEl(ctx,sf,e,W,H,t,o);
      ctx.restore();
    }catch(er){try{ctx.restore();}catch{}}
  });
  if(c.ph==="swap")glowDraw(ctx,A,sf,W,H,c.p);
}
function newFrame(kind){const T=templates()[kind]||templates().blank;return JSON.parse(JSON.stringify(T.fr));}
const KINDS={styles:"Animated frame",offer:"Offering frame",announce:"Announcement frame",flyers:"Flyer frame",blank:"Blank frame"};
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
  if(b.type==="video"){ctx.fillStyle=b.c1||"#000";ctx.fillRect(0,0,W,H);const v=getVid(b.img);
    if(v&&v.videoWidth){if(v.paused)v.play().catch(()=>{});const s=Math.max(W/v.videoWidth,H/v.videoHeight),w=v.videoWidth*s,h=v.videoHeight*s;ctx.drawImage(v,(W-w)/2,(H-h)/2,w,h);}
    if(b.dim>0){ctx.fillStyle="rgba(0,0,0,"+Math.min(.85,b.dim/100)+")";ctx.fillRect(0,0,W,H);}return;}
  if(b.type==="image"){const im=getImg(b.img);ctx.fillStyle=b.c1||"#000";ctx.fillRect(0,0,W,H);if(im){const s=Math.max(W/im.naturalWidth,H/im.naturalHeight),w=im.naturalWidth*s,h=im.naturalHeight*s;ctx.drawImage(im,(W-w)/2,(H-h)/2,w,h);}return;}
  if(b.type==="grad"){const g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,b.c1||"#000");if(b.c3)g.addColorStop(.55,b.c3);g.addColorStop(1,b.c2||"#333");ctx.fillStyle=g;}else ctx.fillStyle=b.c1||"#000";
  ctx.fillRect(0,0,W,H);
}
/* text typed in word by word (rev 0..1) or erased letter by letter; the layout is fixed so nothing jumps */
function drawRev(ctx,L,tx,ty,lh,a,rev,words){
  let total=0;L.forEach(l=>{total+=words?l.split(/\s+/).filter(Boolean).length:l.length;});
  let left=Math.max(0,Math.ceil(rev*total-(rev>0?0:0)));if(rev<=0)left=0;
  ctx.save();ctx.textAlign="left";
  L.forEach((l,i)=>{if(left<=0)return;const fw=ctx.measureText(l).width,x0=a==="center"?tx-fw/2:a==="right"?tx-fw:tx;let part;
    if(words){const ws=l.split(/\s+/).filter(Boolean),n=Math.min(left,ws.length);part=ws.slice(0,n).join(" ");left-=n;}else{part=l.slice(0,left);left-=part.length;}
    ctx.fillText(part,x0,ty+i*lh);});
  ctx.restore();
}
/* a stand-in for a picture that has not been chosen yet: a person, a phone or a megaphone, drawn in the item's own colour */
function placeholder(ctx,kind,x,y,w,h,ink){
  ctx.save();ctx.globalAlpha*=.55;ctx.fillStyle=ink||"#fff";
  if(kind==="person"){const cx=x+w/2,hr=Math.min(w*.2,h*.14);ctx.beginPath();ctx.arc(cx,y+h*.3,hr,0,7);ctx.fill();ctx.beginPath();ctx.moveTo(x+w*.08,y+h);ctx.quadraticCurveTo(x+w*.1,y+h*.52,cx,y+h*.5);ctx.quadraticCurveTo(x+w*.9,y+h*.52,x+w*.92,y+h);ctx.closePath();ctx.fill();}
  else if(kind==="phone"){const pw=Math.min(w*.62,h*.4),ph=pw*2,px=x+(w-pw)/2,py=y+(h-ph)/2;rr(ctx,px,py,pw,ph,pw*.14);ctx.fill();ctx.globalAlpha*=.5;ctx.fillStyle="#000";rr(ctx,px+pw*.07,py+ph*.05,pw*.86,ph*.9,pw*.09);ctx.fill();}
  else if(kind==="mega"){const cx=x+w/2,cy=y+h/2,s=Math.min(w,h)*.42;ctx.beginPath();ctx.moveTo(cx-s,cy-s*.35);ctx.lineTo(cx-s*.1,cy-s*.35);ctx.lineTo(cx+s*.9,cy-s*.95);ctx.lineTo(cx+s*.9,cy+s*.95);ctx.lineTo(cx-s*.1,cy+s*.35);ctx.lineTo(cx-s,cy+s*.35);ctx.closePath();ctx.fill();ctx.fillRect(cx-s*.7,cy+s*.35,s*.35,s*.7);}
  ctx.restore();
}
function drawEl(ctx,fr,e,W,H,t,o){
  const k=H/1080,x=e.x*W/100,y=e.y*H/100,w=e.w*W/100,h=e.h*H/100,F=(e.f&&FONTS[e.f])?FONTS[e.f][1]:fam(fr),ink=e.color||fr.text||"#fff",ac=fr.accent||"#f1cf7a",pad=Math.min(w,h)*.07;
  ctx.save();ctx.textBaseline="top";
  if(e.t==="win"){
    ctx.save();
    if(e.shape==="circle"){ctx.beginPath();ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,7);}else if(e.shape==="round")rr(ctx,x,y,w,h,Math.min(w,h)*.08);else{ctx.beginPath();ctx.rect(x,y,w,h);}
    ctx.clip();ctx.fillStyle="#000";ctx.fillRect(x,y,w,h);
    if(!o.noWin&&X.drawLive){ctx.translate(x,y);X.drawLive(ctx,w,h,t,e.fit==="contain");}else{const lg=ctx.createLinearGradient(x,y,x+w,y+h);lg.addColorStop(0,"#1b2433");lg.addColorStop(1,"#05070b");ctx.fillStyle=lg;ctx.fillRect(x,y,w,h);ctx.fillStyle="rgba(255,255,255,.28)";ctx.font=`700 ${Math.max(10,h*.06)}px ${F}`;ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("LIVE PICTURE",x+w/2,y+h/2);}
    ctx.restore();
    if(e.border){ctx.lineWidth=5*k;ctx.strokeStyle=ac;if(e.shape==="circle"){ctx.beginPath();ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,7);}else if(e.shape==="round")rr(ctx,x,y,w,h,Math.min(w,h)*.08);else{ctx.beginPath();ctx.rect(x,y,w,h);}ctx.stroke();}
  }else if(e.t==="text"){
    const a=e.align||"left",sz=(e.size||60)/100*h;const f=fit(ctx,e.text,w,h,sz,e.bold?800:500,F);
    ctx.font=`${e.bold?800:500} ${f.s}px ${F}`;ctx.fillStyle=ink;ctx.textAlign=a;const tx=a==="center"?x+w/2:a==="right"?x+w:x,th=f.L.length*f.s*1.2;
    if(o.rev!=null&&o.rev<1)drawRev(ctx,f.L,tx,y+(h-th)/2,f.s*1.2,a,o.rev,o.revw);   // typed in word by word, or erased letter by letter (animated styles)
    else f.L.forEach((l,i)=>ctx.fillText(l,tx,y+(h-th)/2+i*f.s*1.2));
  }else if(e.t==="pill"){
    const bgc=e.bgc||"#ffffff",rad=Math.min(h/2,w/2);ctx.fillStyle=bgc;rr(ctx,x,y,w,h,rad);ctx.fill();
    const f=fit(ctx,e.text||"",w-h*.7,h*.62,h*.62,e.bold===false?600:800,F,1.1);let tt=f.L.join(" ");ctx.font=`${e.bold===false?600:800} ${f.s}px ${F}`;ctx.fillStyle=e.color||"#d1306a";ctx.textAlign="center";ctx.textBaseline="middle";
    if(o.rev!=null&&o.rev<1){const n=Math.ceil(tt.length*o.rev);tt=tt.slice(0,n);}
    ctx.fillText(tt,x+w/2,y+h/2+f.s*.04);
  }else if(e.t==="img"){
    const im=getImg(e.img);if(!im&&e.ph)placeholder(ctx,e.ph,x,y,w,h,ink);if(im){const s=(e.fit==="cover"?Math.max:Math.min)(w/im.naturalWidth,h/im.naturalHeight),dw=im.naturalWidth*s,dh=im.naturalHeight*s;ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.drawImage(im,x+(w-dw)/2,y+(h-dh)/2,dw,dh);ctx.restore();}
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
  if(fr.styles&&fr.styles.length&&!o.still){drawAnimated(ctx,fr,W,H,t,o,o.force);return;}
  if(fr.styles&&fr.styles.length)fr=fr.styles[Math.min(fr.sty||0,fr.styles.length-1)];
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
function fileBtn(label,onfile,clear,accept){const f=el("input",{type:"file",accept:accept||"image/*"});f.hidden=true;const b=el("button",{type:"button",className:"btn sm",textContent:label});b.onclick=()=>f.click();f.onchange=async()=>{if(f.files[0]){try{await onfile(f.files[0]);}catch(er){X.toast("Couldn't save that picture: "+(er.message||er),4000);}f.value="";}};const w=el("span",{},[b,f]);if(clear){const c=el("button",{type:"button",className:"btn sm",textContent:"Remove"});c.onclick=clear;w.append(" ",c);}w.style.cssText="display:inline-flex;gap:4px;align-items:center";return w;}
function build(){
  dlg=el("dialog",{id:"dlgFrame"});dlg.style.cssText="width:min(1060px,calc(100vw - 24px))";
  dlg.innerHTML=`<div class="ph"><span id="frTitle">Camera frame</span><span class="spacer"></span><button class="btn sm" type="button" id="frClose">Done</button></div>
  <div class="pb" style="display:grid;grid-template-columns:minmax(300px,1.25fr) minmax(280px,1fr);gap:14px;align-items:start">
    <div><canvas id="frPv" width="960" height="540" style="width:100%;aspect-ratio:16/9;background:#000;border-radius:8px;touch-action:none;display:block"></canvas>
      <div class="hint" style="margin-top:6px">Drag an item to move it. Drag the little square at its corner to resize it. The window shows whatever is on the program (the picture before this frame).</div>
      <div id="frBg" style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-top:10px"></div><div id="frAnim" style="margin-top:12px;border-top:1px solid var(--line,#2a303a);padding-top:10px"></div></div>
    <div><div id="frStyleBar" style="display:flex;gap:6px;flex-wrap:wrap;align-items:flex-end;margin-bottom:10px"></div><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:flex-end"><label style="display:flex;flex-direction:column;gap:2px;font-size:11px;flex:1;min-width:140px"><span>Name</span><input class="inp" id="frName" style="height:28px;padding:0 6px"></label>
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
  $("#frTplB").onclick=()=>{if(!confirm("Replace this whole design with the template? Your changes to this frame will be lost."))return;const nf=newFrame($("#frTpl").value);dropFrame(cur.root);Object.keys(cur.root).forEach(k=>delete cur.root[k]);Object.assign(cur.root,nf);delete cur.root._t0;delete cur.root._base;pickStyle(0);};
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
  box.append(SEL("Background",b,"type",[["color","One colour"],["grad","Two colours"],["image","Picture"],["video","Video (loops, no sound)"]],()=>{b.c1=b.c1||"#000000";b.c2=b.c2||"#333333";if(b.type==="video"&&b.dim==null)b.dim=0;re();},"color"));
  box.append(COL(b.type==="grad"?"From":"Colour",b,"c1",on,"#000000"));if(b.type==="grad"){box.append(COL("To",b,"c2",on,"#333333"));if(b.c3||b.wave)box.append(COL("Middle",b,"c3",on,"#ff8a1f"),CHK("Soft ribbons",b,"wave",on));}
  if(b.type==="video"){
    const clr=()=>{if(b.img){try{X.idb().del(b.img);}catch{}dropVid(b.img);b.img="";}};
    box.append(wrapL("Video",fileBtn(b.img?"Change video":"Choose a video",async f=>{clr();b.img=await putImg(f);X.save();re();},b.img?()=>{clr();re();}:null,"video/*")),NUM("Darken %",b,"dim",0,85,5,on));
    box.append(el("span",{className:"hint",textContent:b.img?"The video plays quietly on a loop behind the words and pictures. Darken it if the words are hard to read.":"Choose a video file (MP4 or WebM). Keep it short; it loops."}));}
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
  if(e.t==="text"||e.t==="pill")box.append(SEL("Lettering",e,"f",[["","Same as the frame"],...Object.entries(FONTS).map(([k,v])=>[k,v[0]])],on,""));
  if(e.t==="pill")box.append(TXT("Words",e,"text",on),COL("Button colour",e,"bgc",on,"#ffffff"),COL("Text colour",e,"color",on,"#d1306a"));
  if(e.t==="img")box.append(SEL("Stand-in until you choose a picture",e,"ph",[["","Nothing"],["person","Person"],["phone","Phone"],["mega","Megaphone"]],on,""));
  if(e.t==="win")box.append(SEL("Picture in the window",e,"fit",[["cover","Fill the window (trims the edges a little)"],["contain","Show all of it (may leave bars)"]],on,"cover"));
  if(cur.root.styles){
    const a=e.an||(e.an={in:"fade",delay:0,dur:.6}),br2=el("div");br2.style.cssText="flex-basis:100%;height:0";box.append(br2);
    if(e.t!=="win")box.append(SEL("Comes in by",a,"in",Object.entries(ENTR),on,"fade"),NUM("Wait (s)",a,"delay",0,10,.1,on),NUM("Takes (s)",a,"dur",.1,10,.1,on));
  }
  const row=el("div");row.style.cssText="flex-basis:100%;display:flex;gap:6px";
  const mk=(txt,fn)=>{const b=el("button",{type:"button",className:"btn sm",textContent:txt});b.onclick=fn;row.append(b);};
  mk("Bring forward",()=>{const a=fr.els,i=a.indexOf(e);if(i<a.length-1){a.splice(i,1);a.splice(i+1,0,e);list();X.save();}});
  mk("Send back",()=>{const a=fr.els,i=a.indexOf(e);if(i>0){a.splice(i,1);a.splice(i-1,0,e);list();X.save();}});
  mk("Remove this item",()=>{(e.img?[e.img]:[]).forEach(k=>{try{X.idb().del(k);}catch{}IMG.delete(k);});fr.els=fr.els.filter(x=>x!==e);selId=null;refresh();});
  box.append(row);
}
let play=null;
function pickStyle(i){
  const r=cur.root;if(r.styles){i=Math.max(0,Math.min(r.styles.length-1,i));r.sty=i;cur.fr=r.styles[i];}else cur.fr=r;
  selId=null;play=null;refresh();styleUi();
}
function styleUi(){
  const bar=dlg.querySelector("#frStyleBar"),an=dlg.querySelector("#frAnim"),r=cur.root;bar.innerHTML="";an.innerHTML="";
  if(!r.styles){bar.hidden=true;an.hidden=true;return;}bar.hidden=false;an.hidden=false;
  const tabs=el("div");tabs.style.cssText="display:flex;gap:4px;flex-wrap:wrap;flex-basis:100%";
  r.styles.forEach((st,i)=>{const b=el("button",{type:"button",className:"btn sm",textContent:(i+1)+(st.on===false?" (off)":"")});b.title=st.name;b.style.cssText=i===(r.sty||0)?"outline:2px solid var(--accent,#27b9f0)":"";b.onclick=()=>pickStyle(i);tabs.append(b);});
  const sf=cur.fr,nm=el("input",{className:"inp",value:sf.name||""});nm.style.cssText="height:28px;padding:0 6px;flex:1;min-width:150px";nm.oninput=()=>{sf.name=nm.value;X.save();};
  const on=el("input",{type:"checkbox",checked:sf.on!==false});on.onchange=()=>{sf.on=on.checked;X.save();styleUi();};
  bar.append(tabs,wrapL("Name of this style",nm),el("label",{style:"display:flex;gap:6px;align-items:center;font-size:12px"},[on,el("span",{textContent:"Include in the loop"})]));
  const A=r.anim||(r.anim={...ANIM_DEF}),sv=()=>X.save();
  const h=el("div",{textContent:"Animation (the same for every style)"});h.style.cssText="font-weight:700;font-size:12px;margin-bottom:6px";
  const row=el("div");row.style.cssText="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end";
  row.append(CHK("Change styles by itself",A,"auto",()=>{sv();delete r._t0;}),NUM("Stay on each (s)",A,"hold",1,600,1,sv),NUM("Erase takes (s)",A,"out",.2,5,.1,sv),NUM("Glow change takes (s)",A,"swap",.2,5,.1,sv),NUM("Build-in takes (s)",A,"build",.4,8,.1,sv),NUM("Glow strength %",A,"amt",0,100,5,sv),COL("Glow colour",A,"glow",sv,"#ffffff"));
  const row2=el("div");row2.style.cssText="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px";
  const mk=(txt,fn,tt)=>{const b=el("button",{type:"button",className:"btn sm",textContent:txt});if(tt)b.title=tt;b.onclick=fn;row2.append(b);};
  mk("▶ Play this style's transition",()=>{const L=sceneList(r),i=r.sty||0,pi=L[(L.indexOf(i)-1+L.length)%L.length];play={t0:X.now()/1000,i,prev:pi==null?i:pi};},"Shows the erase, the glow and the build-in of the style you are editing");
  mk("◀ Previous style (live)",()=>{step(r,-1,X.now()/1000);},"Changes the style on the air");
  mk("Next style (live) ▶",()=>{step(r,1,X.now()/1000);},"Changes the style on the air");
  an.append(h,row,row2);
}
function openEditor(inp){
  if(!dlg)build();
  cur={inp,root:inp.fr,fr:inp.fr};selId=null;play=null;
  dlg.querySelector("#frName").value=inp.name;
  pickStyle(inp.fr.styles?(inp.fr.sty||0):0);
  if(!dlg.open)dlg.showModal();
  const cv=dlg.querySelector("#frPv"),ctx=cv.getContext("2d");
  clearInterval(timer);
  timer=setInterval(()=>{try{
    if(play){const A=animOf(cur.root),el2=X.now()/1000-play.t0,tot=A.swap+A.build+1.2+A.out;
      if(el2>tot)play=null;else{drawFrame(ctx,cur.root,cv.width,cv.height,X.now()/1000,{edit:true,force:{i:play.i,prev:play.prev,tl:el2,hold:1.2}});return;}}
    drawFrame(ctx,cur.fr,cv.width,cv.height,X.now()/1000,{edit:true});
    const e=cur.fr.els.find(x=>x.id===selId);if(e){const x=e.x*cv.width/100,y=e.y*cv.height/100,w=e.w*cv.width/100,h=e.h*cv.height/100;ctx.save();ctx.strokeStyle="#27b9f0";ctx.lineWidth=3;ctx.setLineDash([10,6]);ctx.strokeRect(x,y,w,h);ctx.setLineDash([]);ctx.fillStyle="#27b9f0";ctx.fillRect(x+w-9,y+h-9,18,18);ctx.restore();}}catch{}},50);
}

/* ---------- the Frame styles menu: every frame design in one place (the 7 animated styles and the classic frames) ---------- */
let mdlg=null,mtimer=0,demo=null;
function thumb(fr,label,sub,onadd,btn){
  const card=el("div");card.style.cssText="display:flex;flex-direction:column;gap:5px;min-width:0";
  const cv=el("canvas",{width:480,height:270});cv.style.cssText="width:100%;aspect-ratio:16/9;border-radius:8px;background:#000;cursor:pointer;border:1px solid var(--line,#2a303a)";
  try{drawFrame(cv.getContext("2d"),fr,480,270,0,{noWin:true,still:true});}catch{}
  const t=el("div",{textContent:label});t.style.cssText="font-weight:700;font-size:12px";
  const b=el("button",{type:"button",className:"btn sm",textContent:btn||"Add to Inputs"});b.onclick=onadd;cv.onclick=onadd;
  card.append(cv,t);if(sub){const d=el("div",{className:"hint",textContent:sub});card.append(d);}card.append(b);return card;
}
function openMenu(){
  if(!mdlg){
    mdlg=el("dialog",{id:"dlgFrameStyles"});mdlg.style.cssText="width:min(1100px,calc(100vw - 24px))";
    mdlg.innerHTML=`<div class="ph"><span>Frame styles</span><span class="spacer"></span><button class="btn sm" type="button" id="fsClose">Done</button></div><div class="pb" id="fsBody"></div>`;
    document.body.append(mdlg);mdlg.querySelector("#fsClose").onclick=()=>mdlg.close();
    mdlg.addEventListener("close",()=>{clearInterval(mtimer);mtimer=0;});
  }
  const body=mdlg.querySelector("#fsBody");body.innerHTML="";
  const sec=(t,sub)=>{const h=el("div",{textContent:t});h.style.cssText="font-weight:800;font-size:14px;margin:16px 0 4px";const d=el("div",{className:"hint",textContent:sub||""});d.style.marginBottom="8px";body.append(h);if(sub)body.append(d);};
  const grid=cols=>{const g=el("div");g.style.cssText=`display:grid;grid-template-columns:repeat(auto-fill,minmax(${cols}px,1fr));gap:12px`;body.append(g);return g;};
  const add=(kind,sty)=>{const inp=X.addFrame(kind,sty);if(inp){mdlg.close();openEditor(inp);}};
  // the animated frame, shown moving
  demo=animatedFrame();demo.anim.hold=2.4;
  const top=el("div");top.style.cssText="display:grid;grid-template-columns:minmax(300px,1.4fr) minmax(240px,1fr);gap:14px;align-items:start";
  const pv=el("canvas",{width:960,height:540});pv.style.cssText="width:100%;aspect-ratio:16/9;border-radius:10px;background:#000;border:1px solid var(--line,#2a303a)";
  const info=el("div");info.style.cssText="display:flex;flex-direction:column;gap:8px";
  const h=el("div",{textContent:"Animated frame: 7 styles"});h.style.cssText="font-weight:800;font-size:15px";
  const d=el("div",{className:"hint",innerHTML:"The live picture sits in the window. Around it the frame changes style by itself: the words erase letter by letter, the background changes through a soft glow, then the new words type in and the pictures, QR code and buttons come in. Every word, picture, QR code, colour and timing can be changed. This preview runs faster than the real thing."});
  const ab=el("button",{type:"button",className:"btn",textContent:"Add the animated frame (all 7 styles)"});ab.onclick=()=>add("styles",0);
  info.append(h,d,ab);top.append(pv,info);body.append(top);
  const pctx=pv.getContext("2d");clearInterval(mtimer);mtimer=setInterval(()=>{try{drawFrame(pctx,demo,960,540,X.now()/1000,{noWin:true});}catch{}},50);
  sec("The 7 styles","Press one to add the animated frame starting on that style. You can edit all seven afterwards.");
  const g1=grid(220);animatedFrame().styles.forEach((st,i)=>g1.append(thumb(st,(i+1)+". "+st.name,"",()=>add("styles",i),"Add, start here")));
  sec("Classic camera frames","The frames that were in the Add menu: the live picture with your own design around it.");
  const g2=grid(220);const T=templates();Object.entries(T).filter(([k])=>k!=="styles").forEach(([k,v])=>g2.append(thumb(v.fr,v.n,"",()=>add(k))));
  const mine=X.frameInputs?X.frameInputs():[];
  if(mine.length){sec("Your frames","Already in Inputs. Press Edit to change the words, pictures, colours and timings.");
    const g3=grid(220);mine.forEach(inp=>{const fr=inp.fr.styles?inp.fr.styles[inp.fr.sty||0]:inp.fr;const c=thumb(fr,inp.name,inp.fr.styles?"Animated, "+inp.fr.styles.length+" styles":"",()=>{mdlg.close();openEditor(inp);},"Edit");g3.append(c);});}
  if(!mdlg.open)mdlg.showModal();
}
return {drawFrame,newFrame,openEditor,openMenu,dropFrame,KINDS,templates,step};
};
