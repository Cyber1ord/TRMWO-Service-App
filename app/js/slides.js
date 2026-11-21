/* Revival Studio: slide designs (palettes, fonts, the 16 slide layouts and how they are drawn).
 * Loaded before the app. The app calls TRMWO_slides() once and hands over the few things the slides share with it. */
window.TRMWO_slides=function(X){
const clamp01=(...a)=>X.clamp01(...a),eo=(...a)=>X.eo(...a),hexA=(...a)=>X.hexA(...a),idb={get:(...a)=>X.idb().get(...a)},
  prHex=(...a)=>X.prHex(...a),prMix=(...a)=>X.prMix(...a),prRand=(...a)=>X.prRand(...a),prShade=(...a)=>X.prShade(...a),prUi=(...a)=>X.prUi(...a),
  SDTH=X.SDTH,PR_FLOADED=X.PR_FLOADED;
const SD_PAL={
  blue:{n:"Bold blue",bg:"#1db4ec",bg2:"#1597c9",ink:"#0a0a0a",ac:"#ffffff"},
  blueDark:{n:"Blue on black",bg:"#0f1114",bg2:"#1b2026",ink:"#ffffff",ac:"#27b9f0"},
  blueLight:{n:"Blue on white",bg:"#f2f3f5",bg2:"#ffffff",ink:"#0a0a0a",ac:"#1db4ec"},
  orange:{n:"Orange glow",bg:"#1c0c04",bg2:"#ea7a1c",ink:"#ffffff",ac:"#ffc14a"},
  redSolid:{n:"Red",bg:"#e11d1d",bg2:"#b01212",ink:"#ffffff",ac:"#ffffff"},
  redDark:{n:"Red on black",bg:"#120d0d",bg2:"#3d0c0c",ink:"#ffffff",ac:"#e8261f"},
  redLight:{n:"Red on white",bg:"#f4f4f4",bg2:"#ffffff",ink:"#e11d1d",ac:"#e11d1d"},
  navy:{n:"Deep blue",bg:"#030b2e",bg2:"#2f55d4",ink:"#ffffff",ac:"#9db9ff"},
  teal:{n:"Teal dusk",bg:"#0c2230",bg2:"#22645f",ink:"#ffffff",ac:"#c4f6df"},
  gold:{n:"Black and gold",bg:"#0b0906",bg2:"#4a3410",ink:"#f6e7bd",ac:"#d9b45a"},
  royal:{n:"Royal purple",bg:"#10061f",bg2:"#5a2bb0",ink:"#ffffff",ac:"#f1cf7a"},
  emerald:{n:"Emerald",bg:"#03130f",bg2:"#0f7a5a",ink:"#ffffff",ac:"#e3d28a"},
  rose:{n:"Rose dusk",bg:"#1a0a14",bg2:"#d0526f",ink:"#fff4ee",ac:"#ffd2a8"},
  midnight:{n:"Midnight",bg:"#05070f",bg2:"#1a2a55",ink:"#ffffff",ac:"#7fd1ff"},
  sunset:{n:"Sunset",bg:"#1a0720",bg2:"#ff6a3d",ink:"#ffffff",ac:"#ffd166"},
  dusk:{n:"Dusk blue and orange",bg:"#0d1030",bg2:"#3a4fc4",ink:"#ffffff",ac:"#ff9a2e"},
  ember:{n:"Ember",bg:"#150a06",bg2:"#c4531a",ink:"#ffffff",ac:"#ffc457"},
  pearl:{n:"Pearl and gold",bg:"#f7f3ec",bg2:"#ffffff",ink:"#1b1710",ac:"#b8913a"}};
const SD_FONTS=[["Anton","Anton (tall and bold)"],["Bebas Neue","Bebas Neue"],["Barlow Condensed","Barlow Condensed"],["Oswald","Oswald"],["Montserrat","Montserrat"],["Poppins","Poppins"],["Playfair Display","Playfair Display (serif)"],["Cormorant Garamond","Cormorant Garamond (fine serif)"],["Great Vibes","Great Vibes (script)"],["Dancing Script","Dancing Script"]];
const sdWt=f=>({"Anton":400,"Bebas Neue":400,"Great Vibes":400,"Dancing Script":700,"Playfair Display":700,"Cormorant Garamond":600,"Barlow Condensed":700,"Oswald":600,"Poppins":700,"Montserrat":800})[f]||700;
// [id, name, layout, pal, title font, fields]
const SD_LIST=[
  ["welcome-home","Welcome home","stripe","blue","Anton",{eyebrow:"",title:"WELCOME\nHOME!",sub:"A place to find Christ, community and calling.",extra:""}],
  ["new-here","New here?","stripe","blueDark","Anton",{eyebrow:"NEW HERE? NO PROBLEM!",title:"NEW HERE?",sub:"Click the link to find out more about us.",extra:"WE'VE BEEN EXPECTING YOU"}],
  ["prayer-night","Prayer night","glow","orange","Montserrat",{eyebrow:"",script:"Prayer",title:"NIGHT",sub:"Share your prayer request online",extra:"FRIDAY 7 PM"}],
  ["sunday-worship","Sunday worship","glow","navy","Montserrat",{eyebrow:"PREPARE YOUR HEART",script:"",title:"Sunday\nWorship",sub:"All welcome",extra:"SUNDAY 9 AM"}],
  ["midweek-study","Midweek Bible study","glow","orange","Montserrat",{eyebrow:"WEEKLY GATHERING",script:"",title:"MIDWEEK\nBIBLE STUDY",sub:"Diving deeper into God's truth",extra:"WEDNESDAY 6 PM"}],
  ["holy-communion","Holy Communion","glow","orange","Montserrat",{eyebrow:"",script:"Holy",title:"COMMUNION",sub:"Come, take, remember.",extra:"FIRST SUNDAY"}],
  ["baptism-sunday","Baptism Sunday","glow","orange","Montserrat",{eyebrow:"",script:"Baptism",title:"SUNDAY",sub:"Join us as they go public with their faith.",extra:"23 FEBRUARY"}],
  ["turn-off","Turn off devices","phone","redDark","Anton",{eyebrow:"",script:"",title:"KINDLY TURN\nOFF",sub:"YOUR MOBILE DEVICES",extra:""}],
  ["our-vision","Our vision","stripe","blueLight","Anton",{eyebrow:"",title:"OUR VISION",sub:"LOVE GOD\nLOVE PEOPLE\nMAKE AN IMPACT",extra:""}],
  ["join-live","Join us live","block","redSolid","Anton",{eyebrow:"",title:"JOIN US\nLIVE",sub:"Live on-site and online\nSundays at 9 and 11 AM",extra:"yourchurch.org/live"}],
  ["got-questions","Got questions?","block","redSolid","Anton",{eyebrow:"",title:"GOT\nQUESTIONS?",sub:"Connect with your web host using the comments section!",extra:""}],
  ["ministry-team","Ministry team","block","redDark","Anton",{eyebrow:"SERVE WITH US",title:"MINISTRY\nTEAM",sub:"WORSHIP LEADER • SINGERS • MUSIC • CHOIR • USHERS • MULTIMEDIA",extra:""}],
  ["we-are-social","We are social","social","teal","Montserrat",{eyebrow:"",script:"We are",title:"SOCIAL",sub:"ig | @yourchurch\nfb | Your Church Name\nyt | Your Church Name",extra:"",sstyle:"rows"}],
  ["follow-us","Follow us","social","blueLight","Anton",{eyebrow:"STAY UP TO DATE ON ALL THINGS",script:"",title:"SOCIAL MEDIA",sub:"ig | @yourchurch\nyt | Your Church\nfb | Your Church",extra:"FOLLOW US ON",sstyle:"icons"}],
  ["scan-qr","Scan the QR code","qr","orange","Montserrat",{eyebrow:"CONNECT WITH OUR COMMUNITY",script:"",title:"YOU BELONG\nHERE!",sub:"Scan to begin your journey",extra:"LIVE · 7 PM"}],
  ["good-bye","Good bye","block","redLight","Anton",{eyebrow:"",title:"GOOD BYE",sub:"HAVE A GREAT WEEK!",extra:""}],
  // photo slides: a picture on one side fading into the colour, a big headline, a lighter line under it and a small detail line
  ["welcome-wash","Welcome (photo or colour)","split","dusk","Anton",{title:"WELCOME",sub:"We're glad you're here.",extra:"SERVICE BEGINS SHORTLY",side:"center"}],
  ["first-time","First time with us?","split","dusk","Anton",{title:"FIRST TIME\nWITH US?",sub:"We'd love to meet you. Stop by the welcome desk.",extra:"WELCOME DESK · AFTER SERVICE",side:"right"}],
  ["small-groups","Join a small group","split","dusk","Anton",{title:"JOIN OUR\nSMALL GROUPS",sub:"Find a group near you and grow together.",extra:"SIGN UP AT THE WELCOME DESK",side:"left"}],
  ["bible-study","Bible study","split","dusk","Anton",{title:"BIBLE\nSTUDY",sub:"Digging deeper into God's word.",extra:"MONDAYS & FRIDAYS · 5 PM",side:"right"}],
  ["baptism-photo","Baptism Sunday (photo)","split","ember","Anton",{title:"BAPTISM\nSUNDAY",sub:"Ready to take the next step? Sign up at the welcome desk.",extra:"BAPTISM SUNDAY",side:"left"}],
  ["watch-online","Worshipping online","split","dusk","Anton",{eyebrow:"FOR ONLINE VIEWERS",title:"WORSHIPPING\nWITH US ONLINE",sub:"Thanks for tuning in. We'll be live shortly.",extra:"",side:"center"}],
  ["catch-up","Catch up on what you missed","split","dusk","Anton",{title:"MISSED\nA SUNDAY?",sub:"Catch up on past sermons on our podcast and YouTube.",extra:"YOURCHURCH.ORG/WATCH",side:"right"}],
  ["ways-to-give","Ways to give","split","ember","Anton",{title:"WAYS\nTO GIVE",sub:"Online · Text · In person",extra:"YOURCHURCH.ORG/GIVE",side:"left"}],
  ["midweek-service","Midweek service","split","ember","Anton",{title:"MIDWEEK\nSERVICE",sub:"Bible study, prayer and community.",extra:"WEDNESDAYS · 7 PM",side:"right"}]];
const SDT={};for(const t of SD_LIST)SDT[t[0]]={id:t[0],n:t[1],lay:t[2]};
const SD_DEF={};for(const [id,n,lay,pal,tf,f] of SD_LIST)SD_DEF[id]=Object.assign({pal,tfont:tf,tsz:100,dur:0,eyebrow:"",script:"",title:"",sub:"",extra:"",sstyle:"rows",ptreat:"dark",fx:true,side:"right"},f);
const PR_KINDS=[...SD_LIST.map(t=>[t[0],t[1]]),["frame","Camera frame (giving)"]];
const SDPH={};
const sdImg=k=>{const it=SDPH[k],im=it&&it.el;return im&&im.complete&&im.naturalWidth?im:null;};
async function sdLoad(){for(const t of SD_LIST){try{const r=await idb.get("file:sd_"+t[0]);if(r&&r.blob){const url=URL.createObjectURL(r.blob),im=new Image();im.src=url;SDPH[t[0]]={el:im,url,name:r.name||""};}}catch{}}try{prUi();}catch{}}
function sdCover(ctx,im,x,y,w,h,z){const s=Math.max(w/im.naturalWidth,h/im.naturalHeight)*(z||1),dw=im.naturalWidth*s,dh=im.naturalHeight*s;ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.drawImage(im,x+(w-dw)/2,y+(h-dh)/2,dw,dh);ctx.restore();}
const sdRR=(ctx,x,y,w,h,r)=>{ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);};
const sdP=(e,t0,d)=>eo((e-t0)/(d||.7));
const P_dark=c=>{const [r,g,b]=prHex(c);return (r*299+g*587+b*114)/1000<150;};
// a photo with a slow drift, and the treatment you chose: darkened, tinted to the colour style (duotone) or untouched
function sdPhoto(ctx,im,x,y,w,h,C,P,e,dim){
  const z=1.05+.05*clamp01(e/16),dx=Math.sin(e*.15)*14;
  ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();sdCover(ctx,im,x-24+dx,y,w+48,h,z);
  const t=P.ptreat||"dark";
  if(t==="duotone"){ctx.globalCompositeOperation="color";const g=ctx.createLinearGradient(x,y,x+w,y+h);g.addColorStop(0,C.bg2);g.addColorStop(1,C.ac);ctx.fillStyle=g;ctx.fillRect(x,y,w,h);ctx.globalCompositeOperation="multiply";ctx.fillStyle=hexA(C.bg,.3);ctx.fillRect(x,y,w,h);}
  else if(t==="dark"){ctx.fillStyle=hexA(C.bg,dim==null?.45:dim);ctx.fillRect(x,y,w,h);}
  ctx.restore();
}
function sdWrap(ctx,para,maxW){const out=[];let line="";for(const w of para.split(/\s+/).filter(Boolean)){const t=line?line+" "+w:w;if(line&&ctx.measureText(t).width>maxW){out.push(line);line=w;}else line=t;}if(line)out.push(line);return out.length?out:[""];}
// draws (or only measures, with o.dry) a block of lines. Titles use a mask reveal (each line rises out of a slot), an optional metal-like gradient, depth shadow and one light sweep
function sdText(ctx,s,x,y,size,font,wt,col,al,e,t0,o){
  o=o||{};s=String(s==null?"":s);if(!s.trim())return 0;
  const maxW=o.maxW||1600,lh=o.lh||1.1,ls=o.ls||0;let sz=size;
  const set=()=>{ctx.font=wt+" "+sz+'px "'+font+'", sans-serif';try{ctx.letterSpacing=(ls*sz).toFixed(1)+"px";}catch{}};
  let lines=[];
  if(o.wrap){set();for(const para of s.split("\n"))lines.push(...sdWrap(ctx,para,maxW));}
  else{lines=s.split("\n");for(let i=0;i<24;i++){set();if(Math.max(...lines.map(l=>ctx.measureText(l).width))<=maxW)break;sz*=.94;}}
  set();const h=lines.length*sz*lh;if(o.dry){try{ctx.letterSpacing="0px";}catch{}return h;}
  const ga=ctx.globalAlpha;ctx.textAlign=al;ctx.textBaseline="middle";
  lines.forEach((l,i)=>{const p=sdP(e,t0+i*.12,o.mask?.9:.7);if(p<=0)return;const cy=y+(i+.5)*sz*lh;
    ctx.save();
    if(o.mask){ctx.beginPath();ctx.rect(0,cy-sz*lh*.62-sz*.15,1920,sz*lh*1.24+sz*.3);ctx.clip();}
    ctx.globalAlpha=ga*(o.mask?clamp01(p*2):p);const ty=cy+(1-p)*(o.mask?sz*.95:(o.rise==null?38:o.rise));
    if(o.glow){ctx.shadowColor=o.glow;ctx.shadowBlur=40;}else if(o.drop){ctx.shadowColor="rgba(0,0,0,.45)";ctx.shadowBlur=26;ctx.shadowOffsetY=9;}
    if(o.outline){ctx.strokeStyle=o.outline;ctx.lineWidth=o.ow||3;ctx.lineJoin="round";ctx.strokeText(l,x,ty);}
    if(!o.noFill){let f=col;if(o.grad){const g=ctx.createLinearGradient(0,ty-sz*.5,0,ty+sz*.5);g.addColorStop(0,o.grad[0]);g.addColorStop(1,o.grad[1]);f=g;}ctx.fillStyle=f;ctx.fillText(l,x,ty);}
    if(o.shine&&p>=1){const q=(e-(t0+i*.12)-.9)/1.5;if(q>0&&q<1){ctx.shadowColor="transparent";const wd=ctx.measureText(l).width,x0=al==="center"?x-wd/2:al==="right"?x-wd:x,sx=x0-160+(wd+320)*q;const g=ctx.createLinearGradient(sx-110,ty-sz*.5,sx+110,ty+sz*.5);g.addColorStop(0,"rgba(255,255,255,0)");g.addColorStop(.5,"rgba(255,255,255,.85)");g.addColorStop(1,"rgba(255,255,255,0)");ctx.fillStyle=g;ctx.fillText(l,x,ty);}}
    ctx.restore();});
  ctx.globalAlpha=ga;try{ctx.letterSpacing="0px";}catch{}return h;
}
// small heading with thin rules that draw themselves
function sdEyebrow(ctx,txt,x,y,al,col,e,t0,size,maxW){
  txt=String(txt||"").toUpperCase();if(!txt.trim())return;const p=sdP(e,t0,.8);if(p<=0)return;size=size||32;
  ctx.save();ctx.globalAlpha*=p;ctx.font="700 "+size+'px "Montserrat",sans-serif';try{ctx.letterSpacing=(size*.3).toFixed(1)+"px";}catch{}
  const w=Math.min(ctx.measureText(txt).width,maxW||1500),ry=y+size*.5;ctx.textBaseline="middle";ctx.fillStyle=col;ctx.strokeStyle=col;ctx.lineWidth=3;
  if(al==="center"){ctx.textAlign="center";ctx.fillText(txt,x,ry,maxW||1500);const L=90*p;ctx.globalAlpha*=.7;ctx.beginPath();ctx.moveTo(x-w/2-30,ry);ctx.lineTo(x-w/2-30-L,ry);ctx.moveTo(x+w/2+30,ry);ctx.lineTo(x+w/2+30+L,ry);ctx.stroke();}
  else{ctx.textAlign="left";ctx.fillText(txt,x+90,ry,maxW||1500);ctx.globalAlpha*=.7;ctx.beginPath();ctx.moveTo(x,ry);ctx.lineTo(x+70*p,ry);ctx.stroke();}
  try{ctx.letterSpacing="0px";}catch{}ctx.restore();
}
function sdPill(ctx,txt,x,y,h,size,col,fill,al,e,t0,font){
  if(!String(txt||"").trim())return;const p=sdP(e,t0,.6);if(p<=0)return;ctx.save();ctx.globalAlpha*=p;ctx.translate(0,(1-p)*24);
  ctx.font="700 "+size+'px "'+(font||"Montserrat")+'", sans-serif';try{ctx.letterSpacing=(size*.12).toFixed(1)+"px";}catch{}
  const tw=ctx.measureText(txt).width,w=tw+h*1.3,x0=al==="center"?x-w/2:x;
  sdRR(ctx,x0,y,w,h,h/2);
  if(fill){const g=ctx.createLinearGradient(0,y,0,y+h);g.addColorStop(0,prShade(fill,.18));g.addColorStop(1,fill);ctx.shadowColor=hexA(fill,.55);ctx.shadowBlur=30;ctx.fillStyle=g;ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle="rgba(255,255,255,.35)";ctx.lineWidth=2;ctx.stroke();}
  else{ctx.strokeStyle=col;ctx.lineWidth=4;ctx.stroke();}
  ctx.fillStyle=fill?(P_dark(fill)?"#fff":"#111"):col;ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(txt,x0+w/2,y+h/2+2);
  try{ctx.letterSpacing="0px";}catch{}ctx.restore();
}
function sdHatch(ctx,x,y,w,h,col,a,sp,p){ctx.save();ctx.beginPath();ctx.rect(x,y,w*p,h);ctx.clip();ctx.strokeStyle=col;ctx.globalAlpha*=a;ctx.lineWidth=6;ctx.beginPath();for(let i=-h;i<w;i+=sp){ctx.moveTo(x+i,y+h);ctx.lineTo(x+i+h,y);}ctx.stroke();ctx.restore();}
let SD_NOISE=null;
function sdGrain(ctx,e,a){
  try{if(!SD_NOISE){const c=document.createElement("canvas");c.width=c.height=256;const x=c.getContext("2d"),d=x.createImageData(256,256);for(let i=0;i<d.data.length;i+=4){const v=Math.random()*255;d.data[i]=d.data[i+1]=d.data[i+2]=v;d.data[i+3]=255;}x.putImageData(d,0,0);SD_NOISE=ctx.createPattern(c,"repeat");}
    const k=Math.floor(e*18);ctx.save();ctx.globalAlpha*=a;ctx.globalCompositeOperation="overlay";ctx.translate((k*97)%256,(k*61)%256);ctx.fillStyle=SD_NOISE;ctx.fillRect(-256,-256,1920+512,1080+512);ctx.restore();}catch{}
}
// the last layer on every slide: soft vignette, one light sweep, and fine film grain
function sdFinish(ctx,C,P,e){
  if(P.fx===false)return;const dark=P_dark(C.bg);
  const v=ctx.createRadialGradient(960,540,540,960,540,1320);v.addColorStop(0,"rgba(0,0,0,0)");v.addColorStop(1,dark?"rgba(0,0,0,.5)":"rgba(0,0,0,.14)");ctx.fillStyle=v;ctx.fillRect(0,0,1920,1080);
  if(dark){const q=(e*.11)%1.6,sx=-600+q*(1920+1200);ctx.save();ctx.globalCompositeOperation="lighter";ctx.translate(sx,0);ctx.transform(1,0,-.45,1,0,0);const g=ctx.createLinearGradient(-220,0,220,0);g.addColorStop(0,"rgba(255,255,255,0)");g.addColorStop(.5,"rgba(255,255,255,.07)");g.addColorStop(1,"rgba(255,255,255,0)");ctx.fillStyle=g;ctx.fillRect(-220,0,440,1200);ctx.restore();}
  sdGrain(ctx,e,dark?.075:.05);
}
function sdGlowBg(ctx,C,e,cx,cy){
  cx=cx||1450;cy=cy||260;ctx.fillStyle=C.bg;ctx.fillRect(0,0,1920,1080);
  const g=ctx.createRadialGradient(cx,cy,40,cx-200,cy+160,1500);g.addColorStop(0,C.bg2);g.addColorStop(.5,prMix(C.bg2,C.bg,.6));g.addColorStop(1,C.bg);ctx.fillStyle=g;ctx.fillRect(0,0,1920,1080);
  // a second, slowly moving glow for depth
  const mx=cx-Math.cos(e*.18)*260,my=cy+420+Math.sin(e*.22)*120,g2=ctx.createRadialGradient(mx,my,10,mx,my,620);g2.addColorStop(0,hexA(C.ac,.16));g2.addColorStop(1,hexA(C.ac,0));ctx.fillStyle=g2;ctx.fillRect(0,0,1920,1080);
  for(let i=0;i<4;i++){ctx.save();ctx.translate(260+i*480+Math.sin(e*.22+i*1.7)*70,-60);ctx.transform(1,0,-.5,1,0,0);const lg=ctx.createLinearGradient(-60,0,60,0);lg.addColorStop(0,"rgba(255,255,255,0)");lg.addColorStop(.5,"rgba(255,255,255,"+(.06+.04*Math.sin(e*.5+i))+")");lg.addColorStop(1,"rgba(255,255,255,0)");ctx.fillStyle=lg;ctx.fillRect(-60,0,120,1300);ctx.restore();}
  // bokeh discs, some as rings, drifting upward
  for(let i=0;i<16;i++){const r=prRand(i+7),x=(r*1920+e*(6+i))%1920,y=((prRand(i+31)*1080)-e*(10+i%5)+2160)%1080,s=14+prRand(i+55)*50;
    if(i%3===0){ctx.strokeStyle=hexA(C.ac,.14);ctx.lineWidth=3;ctx.beginPath();ctx.arc(x,y,s,0,7);ctx.stroke();}else{ctx.fillStyle=hexA(C.ac,.05+.07*prRand(i+90));ctx.beginPath();ctx.arc(x,y,s,0,7);ctx.fill();}}
  // a thin horizontal flare
  const fy=cy+130,fg=ctx.createLinearGradient(0,0,1920,0);fg.addColorStop(0,hexA(C.ac,0));fg.addColorStop(.5,hexA(C.ac,.16+.05*Math.sin(e*.7)));fg.addColorStop(1,hexA(C.ac,0));ctx.fillStyle=fg;ctx.fillRect(0,fy,1920,2);
}
function sdStack(items,mid){const tot=items.reduce((n,i)=>n+i.h+(i.gap||0),0)-(items.length?(items[items.length-1].gap||0):0);let y=mid-tot/2;for(const it of items){it.draw(y);y+=it.h+(it.gap||0);}}
const sdF=(P,mult)=>Math.round(1*mult*(+P.tsz||100)/100);
const sdGrad=(C)=>P_dark(C.bg)?[C.ink,prMix(C.ink,C.ac,.4)]:null;
function sdTitleO(C,extra){return Object.assign({mask:true,shine:true,drop:P_dark(C.bg),grad:sdGrad(C)},extra||{});}
/* layouts, drawn on a 1920 x 1080 sheet */
function sdStripe(ctx,P,C,e,k,im){
  ctx.fillStyle=C.bg;ctx.fillRect(0,0,1920,1080);
  const dark=P_dark(C.bg);
  if(im){sdPhoto(ctx,im,0,0,1920,1080,C,P,e,dark?.55:.18);}
  else{const g=ctx.createLinearGradient(0,0,1920,1080);g.addColorStop(0,prShade(C.bg,dark?.06:.0));g.addColorStop(1,dark?C.bg2:prShade(C.bg,-.05));ctx.fillStyle=g;ctx.fillRect(0,0,1920,1080);
    // soft rings and a diagonal block drift behind the words
    ctx.save();ctx.globalAlpha*=dark?.10:.07;ctx.strokeStyle=C.ac;ctx.lineWidth=3;for(let i=0;i<3;i++){ctx.beginPath();ctx.arc(1500+Math.sin(e*.2+i)*30,300+i*40,260+i*150,0,7);ctx.stroke();}ctx.restore();
    ctx.save();ctx.globalAlpha*=dark?.05:.06;ctx.fillStyle=C.ac;ctx.beginPath();ctx.moveTo(1180+Math.sin(e*.25)*30,0);ctx.lineTo(1920,0);ctx.lineTo(1920,1080);ctx.lineTo(1500+Math.sin(e*.25)*30,1080);ctx.closePath();ctx.fill();ctx.restore();}
  const hp=sdP(e,.1,.9);sdHatch(ctx,0,0,560,170,C.ac,.9,26,hp);sdHatch(ctx,1360,910,560,170,C.ac,.9,26,hp);
  const tf=P.tfont||"Anton",big=sdF(P,280),W=1560,it=[],tw=sdWt(tf);
  if(P.eyebrow)it.push({h:44,gap:30,draw:y=>sdEyebrow(ctx,P.eyebrow,960,y,"center",C.ac,e,.3,32,1300)});
  const th=sdText(ctx,P.title,960,0,big,tf,tw,C.ink,"center",e,.5,{maxW:W,lh:1.02,dry:true});
  if(th)it.push({h:th,gap:36,draw:y=>sdText(ctx,P.title,960,y,big,tf,tw,C.ink,"center",e,.5,sdTitleO(C,{maxW:W,lh:1.02}))});
  const sh=sdText(ctx,P.sub,960,0,46,"Montserrat",600,C.ink,"center",e,0,{maxW:1250,wrap:true,lh:1.3,dry:true});
  if(sh)it.push({h:sh,gap:42,draw:y=>sdText(ctx,P.sub,960,y,46,"Montserrat",600,C.ink,"center",e,1.0,{maxW:1250,wrap:true,lh:1.3})});
  if(P.extra)it.push({h:82,gap:0,draw:y=>sdPill(ctx,P.extra.toUpperCase(),960,y,82,32,C.ac,null,"center",e,1.3)});
  sdStack(it,540);
}
function sdGlow(ctx,P,C,e,k,im){
  sdGlowBg(ctx,C,e);
  const left=!!im,x=left?130:960,al=left?"left":"center",maxW=left?900:1500;
  if(im){const p=sdP(e,.2,1);ctx.save();ctx.globalAlpha*=p;ctx.translate((1-p)*60,0);sdPhoto(ctx,im,1000,0,920,1080,C,P,e,.3);const g=ctx.createLinearGradient(1000,0,1480,0);g.addColorStop(0,C.bg);g.addColorStop(1,hexA(C.bg,0));ctx.fillStyle=g;ctx.fillRect(1000,0,480,1080);ctx.restore();}
  const sf=sdF(P,200),tf=P.tfont||"Montserrat",bf=sdF(P,P.script?150:190),it=[],bold=sdWt(tf);
  if(P.eyebrow)it.push({h:44,gap:26,draw:y=>sdEyebrow(ctx,P.eyebrow,x,y,left?"left":"center",C.ac,e,.3,30,maxW)});
  const sh=P.script?sdText(ctx,P.script,x,0,sf,"Great Vibes",400,C.ink,al,e,0,{maxW,lh:.95,dry:true}):0;
  if(sh)it.push({h:sh,gap:-sh*.22,draw:y=>sdText(ctx,P.script,x,y,sf,"Great Vibes",400,C.ink,al,e,.4,{maxW,lh:.95,glow:hexA(C.ac,.5),mask:true})});
  const th=sdText(ctx,P.title,x,0,bf,tf,bold,C.ink,al,e,0,{maxW,lh:1.02,dry:true});
  if(th)it.push({h:th,gap:36,draw:y=>sdText(ctx,P.title,x,y,bf,tf,bold,C.ink,al,e,.6,sdTitleO(C,{maxW,lh:1.02,drop:false,glow:hexA(C.ac,.3)}))});
  const sb=sdText(ctx,P.sub,x,0,44,"Montserrat",500,C.ink,al,e,0,{maxW:left?820:1200,wrap:true,lh:1.3,dry:true});
  if(sb)it.push({h:sb,gap:42,draw:y=>sdText(ctx,P.sub,x,y,44,"Montserrat",500,C.ink,al,e,1.1,{maxW:left?820:1200,wrap:true,lh:1.3})});
  if(P.extra)it.push({h:80,draw:y=>sdPill(ctx,P.extra.toUpperCase(),x,y,80,30,C.bg,C.ac,al,e,1.4)});
  sdStack(it,540);
}
function sdBlock(ctx,P,C,e,k,im){
  const dark=P_dark(C.bg);ctx.fillStyle=C.bg;ctx.fillRect(0,0,1920,1080);
  if(im){sdPhoto(ctx,im,0,0,1920,1080,C,P,e,0);const g=ctx.createLinearGradient(0,0,1920,0);g.addColorStop(0,hexA(C.bg,.93));g.addColorStop(.65,hexA(C.bg,.58));g.addColorStop(1,hexA(C.bg,.2));ctx.fillStyle=g;ctx.fillRect(0,0,1920,1080);}
  else{const g=ctx.createLinearGradient(0,0,1920,1080);g.addColorStop(0,dark?C.bg:prShade(C.bg,.0));g.addColorStop(1,dark?C.bg2:prShade(C.bg,-.04));ctx.fillStyle=g;ctx.fillRect(0,0,1920,1080);
    // two slanted panels that drift slowly, and a bar of light at the edge
    ctx.save();ctx.fillStyle=dark?"rgba(255,255,255,.05)":hexA(C.ac,.06);ctx.beginPath();ctx.moveTo(1180+Math.sin(e*.22)*40,0);ctx.lineTo(1920,0);ctx.lineTo(1920,1080);ctx.lineTo(1480+Math.sin(e*.22)*40,1080);ctx.closePath();ctx.fill();
    ctx.fillStyle=dark?"rgba(255,255,255,.04)":hexA(C.ac,.04);ctx.beginPath();ctx.moveTo(1560-Math.sin(e*.2)*40,0);ctx.lineTo(1920,0);ctx.lineTo(1920,1080);ctx.lineTo(1760-Math.sin(e*.2)*40,1080);ctx.closePath();ctx.fill();ctx.restore();}
  const tf=P.tfont||"Anton",big=sdF(P,250),maxW=1500,x=150,it=[],tw=sdWt(tf);
  if(P.eyebrow)it.push({h:44,gap:24,draw:y=>sdEyebrow(ctx,P.eyebrow,x,y,"left",C.ac,e,.3,32,maxW)});
  const th=sdText(ctx,P.title,x,0,big,tf,tw,C.ink,"left",e,0,{maxW,lh:1.0,dry:true});
  if(th)it.push({h:th,gap:32,draw:y=>sdText(ctx,P.title,x,y,big,tf,tw,C.ink,"left",e,.5,sdTitleO(C,{maxW,lh:1.0}))});
  it.push({h:24,gap:38,draw:y=>{const p=sdP(e,.9,.7);ctx.save();ctx.fillStyle=dark&&P.pal!=="redSolid"?C.ac:C.ink;ctx.fillRect(x,y,980*p,22);ctx.fillStyle=hexA(C.ink,.35);ctx.fillRect(x+980*p+14,y,150*p,22);ctx.restore();}});
  const sh=sdText(ctx,P.sub,x,0,46,"Montserrat",600,C.ink,"left",e,0,{maxW:1150,wrap:true,lh:1.3,dry:true});
  if(sh)it.push({h:sh,gap:42,draw:y=>sdText(ctx,P.sub,x,y,46,"Montserrat",600,C.ink,"left",e,1.1,{maxW:1150,wrap:true,lh:1.3})});
  if(P.extra)it.push({h:78,draw:y=>sdPill(ctx,P.extra,x,y,78,30,C.ink,null,"left",e,1.4)});
  sdStack(it,540);
}
function sdIcon(ctx,kind,cx,cy,s){
  ctx.save();ctx.translate(cx,cy);ctx.lineWidth=s*.09;ctx.lineJoin="round";
  if(kind==="ig"){ctx.strokeStyle="#e1306c";sdRR(ctx,-s/2,-s/2,s,s,s*.28);ctx.stroke();ctx.beginPath();ctx.arc(0,0,s*.22,0,7);ctx.stroke();ctx.fillStyle="#e1306c";ctx.beginPath();ctx.arc(s*.28,-s*.28,s*.05,0,7);ctx.fill();}
  else if(kind==="fb"){ctx.fillStyle="#1877f2";ctx.beginPath();ctx.arc(0,0,s/2,0,7);ctx.fill();ctx.fillStyle="#fff";ctx.font="700 "+s*.82+'px "Montserrat",sans-serif';ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("f",s*.06,s*.1);}
  else if(kind==="yt"){ctx.fillStyle="#ff0000";sdRR(ctx,-s/2,-s*.35,s,s*.7,s*.2);ctx.fill();ctx.fillStyle="#fff";ctx.beginPath();ctx.moveTo(-s*.12,-s*.17);ctx.lineTo(s*.2,0);ctx.lineTo(-s*.12,s*.17);ctx.closePath();ctx.fill();}
  else if(kind==="x"||kind==="tt"||kind==="wa"){ctx.fillStyle=kind==="wa"?"#25d366":"#111";ctx.beginPath();ctx.arc(0,0,s/2,0,7);ctx.fill();ctx.fillStyle="#fff";ctx.font="700 "+s*.5+'px "Montserrat",sans-serif';ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(kind==="x"?"X":kind==="tt"?"♪":"✆",0,s*.03);}
  ctx.restore();
}
const SD_IC=/^(ig|instagram|fb|facebook|yt|youtube|x|twitter|tt|tiktok|wa|whatsapp)$/i;
function sdIcKind(t){t=String(t).toLowerCase();return t==="instagram"?"ig":t==="facebook"?"fb":t==="youtube"?"yt":t==="twitter"?"x":t==="tiktok"?"tt":t==="whatsapp"?"wa":t;}
function sdSocial(ctx,P,C,e,k,im){
  const rows=String(P.sub||"").split("\n").map(s=>s.trim()).filter(Boolean).slice(0,5).map(s=>{const i=s.indexOf("|");const a=i<0?"":s.slice(0,i).trim();return SD_IC.test(a)||i<0?{ic:i<0?"":sdIcKind(a),t:i<0?s:s.slice(i+1).trim()}:{ic:"",t:s};});
  const light=!P_dark(C.bg),icons=P.sstyle==="icons";
  if(light){ctx.fillStyle=C.bg;ctx.fillRect(0,0,1920,1080);sdHatch(ctx,0,0,560,150,C.ac,.9,26,sdP(e,.1,.9));sdHatch(ctx,1360,930,560,150,C.ac,.9,26,sdP(e,.1,.9));}
  else{sdGlowBg(ctx,C,e,1200,200);}
  const tf=P.tfont||"Montserrat",wt=sdWt(tf);let y0=icons?170:150;
  if(P.eyebrow){sdEyebrow(ctx,P.eyebrow,960,y0,"center",C.ac,e,.3,30,1300);y0+=64;}
  const tsz=sdF(P,icons?230:170);let tw=tsz;
  if(P.script){const sz=Math.round(tsz*.95);ctx.save();ctx.font="400 "+sz+'px "Great Vibes",cursive';const ws=ctx.measureText(P.script).width;ctx.font=wt+" "+tsz+'px "'+tf+'",sans-serif';const wtt=ctx.measureText(P.title).width;ctx.restore();
    const tot=ws+80+wtt,x0=960-tot/2,cyT=y0+tsz*.55;
    sdText(ctx,P.script,x0,cyT-sz*.55,sz,"Great Vibes",400,C.ink,"left",e,.3,{maxW:ws+40,lh:1,rise:20,glow:hexA(C.ac,.3)});
    sdText(ctx,P.title,x0+ws+80,cyT-tsz*.55,tsz,tf,wt,C.ac,"left",e,.5,{maxW:wtt+40,lh:1,mask:true,shine:true});
    const p=sdP(e,1.0,1.1);ctx.save();ctx.strokeStyle=C.ink;ctx.lineWidth=5;ctx.lineCap="round";ctx.setLineDash([3200]);ctx.lineDashOffset=3200*(1-p);ctx.beginPath();ctx.ellipse(x0+ws+80+wtt/2,cyT,wtt/2+70,tsz*.72,-.04,0,Math.PI*2);ctx.stroke();ctx.restore();tw=tsz*1.1;}
  else{tw=sdText(ctx,P.title,960,y0,tsz,tf,wt,C.ink,"center",e,.5,{maxW:1500,lh:1,dry:true});sdText(ctx,P.title,960,y0,tsz,tf,wt,C.ink,"center",e,.5,{maxW:1500,lh:1});}
  let ry=y0+tw+(P.script?90:60);
  if(!icons){const rh=100,gap=24;rows.forEach((r,i)=>{const p=sdP(e,1.0+i*.18,.6);if(p<=0)return;ctx.save();ctx.globalAlpha*=p;ctx.translate((1-p)*-80,0);
      sdRR(ctx,430,ry+i*(rh+gap),1060,rh,18);ctx.fillStyle="rgba(255,248,236,.96)";ctx.shadowColor="rgba(0,0,0,.3)";ctx.shadowBlur=24;ctx.fill();ctx.shadowBlur=0;
      if(r.ic)sdIcon(ctx,r.ic,500,ry+i*(rh+gap)+rh/2,52);
      ctx.fillStyle="#17120e";ctx.font='600 44px "Montserrat",sans-serif';ctx.textAlign="left";ctx.textBaseline="middle";const tt=r.t;let f=44;while(ctx.measureText(tt).width>900&&f>22){f-=2;ctx.font='600 '+f+'px "Montserrat",sans-serif';}ctx.fillText(tt,r.ic?560:470,ry+i*(rh+gap)+rh/2+2);ctx.restore();});}
  else{const n=Math.max(1,rows.length),span=1500,cw=span/n;if(P.extra)sdText(ctx,P.extra.toUpperCase(),960,ry-30,32,"Montserrat",700,C.ink,"center",e,.9,{ls:.25,maxW:1200});ry+=130;
    rows.forEach((r,i)=>{const p=sdP(e,1.0+i*.2,.6);if(p<=0)return;ctx.save();ctx.globalAlpha*=p;const cx=960-span/2+cw*(i+.5);if(r.ic)sdIcon(ctx,r.ic,cx,ry+(1-p)*40,170);
      ctx.fillStyle=C.ink;ctx.font='700 38px "Montserrat",sans-serif';ctx.textAlign="center";ctx.textBaseline="middle";let f=38;while(ctx.measureText(r.t).width>cw-30&&f>20){f-=2;ctx.font='700 '+f+'px "Montserrat",sans-serif';}ctx.fillText(r.t,cx,ry+150+(1-p)*40);ctx.restore();});}
}
function sdQr(ctx,P,C,e,k,im){
  sdGlowBg(ctx,C,e,1300,300);
  const x=130,it=[];
  if(P.eyebrow)it.push({h:40,gap:28,draw:y=>sdEyebrow(ctx,P.eyebrow,x,y,"left",C.ac,e,.3,28,900)});
  const bf=sdF(P,150),tf=P.tfont||"Montserrat",bold=sdWt(tf);
  const th=sdText(ctx,P.title,x,0,bf,tf,bold,C.ink,"left",e,0,{maxW:900,lh:1.02,dry:true});
  if(th)it.push({h:th,gap:34,draw:y=>sdText(ctx,P.title,x,y,bf,tf,bold,C.ink,"left",e,.5,sdTitleO(C,{maxW:900,lh:1.02,drop:false,glow:hexA(C.ac,.35)}))});
  const sb=sdText(ctx,P.sub,x,0,44,"Montserrat",500,C.ink,"left",e,0,{maxW:820,wrap:true,lh:1.3,dry:true});
  if(sb)it.push({h:sb,gap:40,draw:y=>sdText(ctx,P.sub,x,y,44,"Montserrat",500,C.ink,"left",e,1.0,{maxW:820,wrap:true,lh:1.3})});
  if(P.extra)it.push({h:80,draw:y=>sdPill(ctx,P.extra.toUpperCase(),x,y,80,30,C.bg,C.ac,"left",e,1.3)});
  sdStack(it,540);
  const p=sdP(e,.5,.9);ctx.save();ctx.globalAlpha*=p;ctx.translate(0,(1-p)*50);
  sdRR(ctx,1170,250,560,640,34);ctx.fillStyle="#fff";ctx.shadowColor="rgba(0,0,0,.4)";ctx.shadowBlur=40;ctx.fill();ctx.shadowBlur=0;
  ctx.fillStyle="#111";ctx.font='800 40px "Montserrat",sans-serif';ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("SCAN ME",1450,312);
  if(im){const s=Math.min(440/im.naturalWidth,440/im.naturalHeight),dw=im.naturalWidth*s,dh=im.naturalHeight*s;ctx.drawImage(im,1450-dw/2,600-dh/2,dw,dh);}
  else{const n=21,cs=20,ox=1450-n*cs/2,oy=400;ctx.fillStyle="#111";for(let r=0;r<n;r++)for(let c=0;c<n;c++){const fin=(r<7&&c<7)||(r<7&&c>=n-7)||(r>=n-7&&c<7);let on;if(fin){const rr=r<7?r:r-(n-7),cc=c<7?c:c-(n-7);on=rr===0||rr===6||cc===0||cc===6||(rr>=2&&rr<=4&&cc>=2&&cc<=4);}else on=prRand(r*31+c)>.52;if(on)ctx.fillRect(ox+c*cs,oy+r*cs,cs-1,cs-1);}
    ctx.fillStyle="rgba(0,0,0,.45)";ctx.font='600 24px "Montserrat",sans-serif';ctx.fillText("Add your QR picture",1450,850);}
  ctx.restore();
}
function sdPhone(ctx,P,C,e,k,im){
  sdGlowBg(ctx,{bg:C.bg,bg2:C.bg2,ac:C.ac},e,1400,540);
  const g=ctx.createRadialGradient(1300,540,40,1300,540,700);g.addColorStop(0,hexA(C.ac,.55));g.addColorStop(1,hexA(C.ac,0));ctx.fillStyle=g;ctx.fillRect(0,0,1920,1080);
  const tf=P.tfont||"Anton",x=140,it=[];
  if(P.eyebrow)it.push({h:40,gap:22,draw:y=>sdEyebrow(ctx,P.eyebrow,x,y,"left",C.ac,e,.3,28,900)});
  const bf=sdF(P,230),th=sdText(ctx,P.title,x,0,bf,tf,sdWt(tf),C.ink,"left",e,0,{maxW:980,lh:1,dry:true});
  if(th)it.push({h:th,gap:26,draw:y=>sdText(ctx,P.title,x,y,bf,tf,sdWt(tf),C.ink,"left",e,.4,sdTitleO(C,{maxW:980,lh:1}))});
  const sh=sdText(ctx,P.sub,x,0,56,"Montserrat",700,C.ink,"left",e,0,{maxW:980,wrap:true,lh:1.2,dry:true});
  if(sh)it.push({h:sh,gap:28,draw:y=>sdText(ctx,P.sub,x,y,56,"Montserrat",700,C.ink,"left",e,1.0,{maxW:980,wrap:true,lh:1.2,ls:.05})});
  if(P.extra)it.push({h:50,draw:y=>sdText(ctx,P.extra,x,y,34,"Montserrat",600,C.ink,"left",e,1.3,{maxW:900,wrap:true})});
  sdStack(it,540);
  const p=sdP(e,.4,1);ctx.save();ctx.translate(1380,560+Math.sin(e*1.2)*10+(1-p)*80);ctx.rotate(-.1);ctx.globalAlpha*=p;
  sdRR(ctx,-200,-390,400,780,56);ctx.fillStyle="#0a0a0c";ctx.shadowColor="rgba(0,0,0,.6)";ctx.shadowBlur=50;ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle="#3a3a40";ctx.lineWidth=6;ctx.stroke();
  sdRR(ctx,-186,-376,372,752,46);const sg=ctx.createLinearGradient(0,-376,0,376);sg.addColorStop(0,"#3b1a1a");sg.addColorStop(1,"#120a0a");ctx.fillStyle=sg;ctx.fill();
  sdRR(ctx,-150,-290,300,84,42);ctx.fillStyle="rgba(255,255,255,.18)";ctx.fill();ctx.fillStyle="#e8261f";ctx.beginPath();ctx.arc(-108,-248,34,0,7);ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=5;ctx.beginPath();ctx.arc(-108,-246,14,-1.1,Math.PI*1.1+.0,true);ctx.stroke();ctx.beginPath();ctx.moveTo(-108,-266);ctx.lineTo(-108,-248);ctx.stroke();
  ctx.fillStyle="#fff";ctx.font='600 26px "Montserrat",sans-serif';ctx.textAlign="left";ctx.textBaseline="middle";ctx.fillText("slide to power off",-60,-248);
  for(const [i,lab] of [[0,"Medical ID"],[1,"Emergency SOS"]]){const yy=-120+i*130;sdRR(ctx,-150,yy,300,100,50);ctx.fillStyle="rgba(255,255,255,.12)";ctx.fill();ctx.fillStyle=i?"#e8261f":"#fff";ctx.beginPath();ctx.arc(-100,yy+50,28,0,7);ctx.fill();ctx.fillStyle="#fff";ctx.font='600 24px "Montserrat",sans-serif';ctx.textBaseline="middle";ctx.fillText(lab,-58,yy+52);}
  ctx.restore();
}
/* photo slide: the picture on one side fades into the colour, words on the other side; "center" puts the words in the middle over a full picture or a colour wash */
function sdSplit(ctx,P,C,e,k,im){
  const side=P.side==="left"||P.side==="center"?P.side:"right",mid=side==="center";
  sdGlowBg(ctx,C,e,mid?960:(side==="right"?1500:420),420);
  const PW=1120;
  if(im&&mid)sdPhoto(ctx,im,0,0,1920,1080,C,P,e,.5);
  else if(im){   // the picture is drawn on a spare sheet and faded out towards the words (a see-through edge, so the colour behind shows through)
    const x=side==="right"?1920-PW:0,c=sdSplit.c||(sdSplit.c=document.createElement("canvas"));
    if(c.width!==PW||c.height!==1080){c.width=PW;c.height=1080;}
    const g=c.getContext("2d");g.globalCompositeOperation="source-over";g.globalAlpha=1;g.clearRect(0,0,PW,1080);
    sdPhoto(g,im,0,0,PW,1080,C,P,e,.12);
    g.globalCompositeOperation="destination-in";const lg=side==="right"?g.createLinearGradient(0,0,560,0):g.createLinearGradient(PW,0,PW-560,0);
    lg.addColorStop(0,"rgba(0,0,0,0)");lg.addColorStop(1,"rgba(0,0,0,1)");g.fillStyle=lg;g.fillRect(0,0,PW,1080);g.globalCompositeOperation="source-over";
    ctx.drawImage(c,x,0);}
  const al=mid?"center":"left",mw=mid?1500:760,tf=P.tfont||"Anton",tw=sdWt(tf),big=sdF(P,mid?230:210),it=[];
  const X0=mid?960:side==="right"?130:1030;
  if(P.eyebrow)it.push({h:44,gap:28,draw:y=>sdEyebrow(ctx,P.eyebrow,X0,y,al,C.ac,e,.3,30,mw)});
  const th=sdText(ctx,P.title,X0,0,big,tf,tw,C.ink,al,e,.5,{maxW:mw,lh:1.0,dry:true});
  if(th)it.push({h:th,gap:30,draw:y=>sdText(ctx,P.title,X0,y,big,tf,tw,C.ink,al,e,.5,sdTitleO(C,{maxW:mw,lh:1.0}))});
  const sh=sdText(ctx,P.sub,X0,0,50,"Montserrat",500,C.ink,al,e,0,{maxW:mw,wrap:true,lh:1.25,dry:true});
  if(sh)it.push({h:sh,gap:34,draw:y=>sdText(ctx,P.sub,X0,y,50,"Montserrat",500,C.ink,al,e,.9,{maxW:mw,wrap:true,lh:1.25})});
  const xh=sdText(ctx,String(P.extra||"").toUpperCase(),X0,0,28,"Montserrat",700,C.ac,al,e,0,{maxW:mw,wrap:true,lh:1.3,ls:.12,dry:true});
  if(xh)it.push({h:xh,gap:0,draw:y=>sdText(ctx,String(P.extra||"").toUpperCase(),X0,y,28,"Montserrat",700,C.ac,al,e,1.2,{maxW:mw,wrap:true,lh:1.3,ls:.12})});
  sdStack(it,540);
}
const SD_LAY={stripe:sdStripe,glow:sdGlow,block:sdBlock,social:sdSocial,qr:sdQr,phone:sdPhone,split:sdSplit};
function sdColors(P){const pal=SD_PAL[P.pal]||SD_PAL.blue;return {bg:P.cBg||pal.bg,bg2:P.cBg2||pal.bg2,ink:P.cInk||pal.ink,ac:P.cAc||pal.ac};}
function sdRender(ctx,W,H,kind,P,e,ex){
  const T=SDT[kind];if(!T)return;const C=sdColors(P);
  ctx.save();ctx.globalAlpha=ex;ctx.scale(W/1920,H/1080);
  try{ctx.save();const z=1+.022*clamp01(e/16);ctx.translate(960,540);ctx.scale(z,z);ctx.translate(-960+Math.sin(e*.17)*5,-540+Math.cos(e*.13)*4);
    SD_LAY[T.lay](ctx,P,C,e,kind,sdImg(kind));ctx.restore();sdFinish(ctx,C,P,e);}finally{ctx.restore();}
}
function sdFonts(P){const fs=[[P.tfont||"Anton",[400,600,700,800]],["Montserrat",[500,600,700,800]],["Great Vibes",[400]]];for(const [f,ws] of fs)for(const w of ws){const key=f+w;if(PR_FLOADED[key])continue;PR_FLOADED[key]=1;try{document.fonts.load(w+' 40px "'+f+'"').then(()=>{SDTH.dirty=true;}).catch(()=>{});}catch{}}}
return {PR_KINDS,SDPH,SDT,SD_DEF,SD_FONTS,SD_LIST,SD_PAL,sdColors,sdFonts,sdLoad,sdRender};
};
