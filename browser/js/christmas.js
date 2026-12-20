/* Revival Studio: the Christmas package
 * Loaded before the app (see index.html). The app calls TRMWO_christmas() once and hands over what this part borrows from the rest of the app.
 * One master switch (Overlays → Christmas, or Shift+X) fades the whole package in and out for a carol service. Each effect also has its own
 * switch, and the master remembers which ones were left on: falling snow, twinkling string lights along the top edge, a red and gold frame,
 * a countdown to Christmas Day, a warm glow behind full-screen lyrics and verses, and a carol title card (song title, or a "Merry Christmas" card for 5 s).
 * The program drawing calls mid() right after the full-screen verse or lyrics (the glow, the frame and the lights: the other overlays are drawn
 * over them, so a Topic or lower third is never crossed by a string of lights) and front() last (snow, countdown, title card, over everything).
 * Nothing here touches the picture itself or any other overlay. The Christmas look for Now ministering (red and gold) is one more style in index.html. */
window.TRMWO_christmas=function(X){
const $=X.$,store=X.store,now=()=>X.now();
const DEF={on:false,snow:true,snowAmt:3,snowSpd:2,lights:true,lightCol:"multi",frame:true,count:true,glow:true,glowCol:"red",card:false};
const C=Object.assign({},DEF,store.get("xmas",{}));C.on=false;   // it always starts off: the operator switches it on for the carols
const save=()=>store.set("xmas",C);
const M={a:0,lt:0},CARD={at:0};   // M.a: how far the package has faded in (0..1); CARD.at: when the "Merry Christmas" card was asked for
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
/* --- snow: flakes live as shares of the picture, so the same snow fits every size the program is drawn at --- */
const FL=[];let fLast=0;
function flakes(n){while(FL.length<n)FL.push({x:Math.random(),y:Math.random(),z:Math.random(),p:Math.random()*6.28});if(FL.length>n)FL.length=n;}
function drawSnow(ctx,W,H,dt,a){
  const n=Math.round(30+C.snowAmt*38),sp=.04+C.snowSpd*.035;flakes(n);
  const k=W/1280;ctx.save();ctx.fillStyle="#ffffff";
  for(const f of FL){f.y+=dt*sp*(.5+f.z);f.x+=Math.sin(f.p+f.y*9)*dt*.012;if(f.y>1.02){f.y=-.02;f.x=Math.random();}if(f.x<-.02)f.x=1.02;if(f.x>1.02)f.x=-.02;}
  for(let band=0;band<3;band++){ctx.globalAlpha=a*(.4+band*.25);ctx.beginPath();
    for(const f of FL){if(Math.min(2,Math.floor(f.z*3))!==band)continue;const r=(1.3+f.z*3.4)*k,x=f.x*W,y=f.y*H;ctx.moveTo(x+r,y);ctx.arc(x,y,r,0,6.2832);}
    ctx.fill();}
  ctx.restore();
}
/* --- string lights along the top edge --- */
const COLS={multi:["#ff4d4d","#ffd24d","#4dff88","#4da6ff"],warm:["#ffd27a","#ffb347","#ffe3a1","#ffc266"],red:["#ff4d4d","#ffd24d","#ff4d4d","#ffd24d"]};
function drawLights(ctx,W,H,t,a){
  const k=W/1280,n=Math.max(12,Math.round(32)),cols=COLS[C.lightCol]||COLS.multi,y0=30*k,amp=13*k,m=40*k;
  ctx.save();ctx.lineWidth=2*k;ctx.strokeStyle="rgba(40,40,40,.75)";ctx.globalAlpha=a;ctx.beginPath();
  const pt=i=>[m+(W-2*m)*i/(n-1),y0+Math.sin(i*.9)*amp+10*k];
  for(let i=0;i<n;i++){const [x,y]=pt(i);i?ctx.lineTo(x,y):ctx.moveTo(x,y);}ctx.stroke();
  for(let i=0;i<n;i++){const [x,y]=pt(i),c=cols[i%cols.length],tw=.55+.45*Math.sin(t/1000*2.2+i*1.7);
    ctx.globalAlpha=a*.28*tw;ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y+5*k,15*k,0,6.2832);ctx.fill();
    ctx.globalAlpha=a*(.6+.4*tw);ctx.beginPath();ctx.arc(x,y+5*k,5.5*k,0,6.2832);ctx.fill();}
  ctx.restore();
}
/* --- red and gold frame --- */
function rr(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect?ctx.roundRect(x,y,w,h,r):ctx.rect(x,y,w,h);}
function drawFrame(ctx,W,H,a){
  const k=W/1280;ctx.save();ctx.globalAlpha=a;
  ctx.lineWidth=5*k;ctx.strokeStyle="#d9a84a";rr(ctx,26*k,26*k,W-52*k,H-52*k,6*k);ctx.stroke();
  ctx.lineWidth=3*k;ctx.strokeStyle="#9c1f2e";rr(ctx,40*k,40*k,W-80*k,H-80*k,4*k);ctx.stroke();ctx.restore();
}
/* --- countdown to Christmas Day (00:00, this computer's time); on the day it says Merry Christmas; it hides itself after, and for the rest of the year --- */
function target(){const d=new Date(),y=d.getFullYear();let T=new Date(y,11,25,0,0,0);if(d>=new Date(y,11,26))T=new Date(y+1,11,25,0,0,0);return T;}
function countText(){const d=new Date(),T=target(),ms=T-d;
  if(d.getMonth()===11&&d.getDate()===25)return {a:"MERRY CHRISTMAS",b:""};
  if(ms<=0||ms>60*864e5)return null;
  const dd=Math.floor(ms/864e5),h=Math.floor(ms%864e5/36e5),m=Math.floor(ms%36e5/6e4),s=Math.floor(ms%6e4/1e3),p=v=>String(v).padStart(2,"0");
  return {a:"CHRISTMAS IN",b:(dd?dd+(dd===1?" day ":" days "):"")+p(h)+":"+p(m)+":"+p(s)};}
function drawCount(ctx,W,H,a){
  const c=countText();if(!c)return;const k=W/1280,x=W-70*k,dy=X.clockTopRight()?96*k:0;   // below the clock, when the clock overlay is on at the top right
  ctx.save();ctx.globalAlpha=a;ctx.textAlign="right";ctx.textBaseline="alphabetic";ctx.shadowColor="#000c";ctx.shadowBlur=8*k;
  ctx.font=`600 ${20*k}px system-ui,sans-serif`;if("letterSpacing" in ctx)ctx.letterSpacing=Math.round(2*k)+"px";ctx.fillStyle="#f2d27a";ctx.fillText(c.a,x,92*k+dy);
  if(c.b){if("letterSpacing" in ctx)ctx.letterSpacing="0px";ctx.font=`600 ${34*k}px system-ui,sans-serif`;ctx.fillStyle="#ffffff";ctx.fillText(c.b,x,128*k+dy);}
  ctx.restore();
}
/* --- carol title card: the song's title across the top left while lyrics are on; or the "Merry Christmas" card for 5 s --- */
function drawCard(ctx,W,H,t,a){
  const k=W/1280,n=now();let any=false;
  const title=X.songTitle();
  if(title){ctx.save();ctx.globalAlpha=a;ctx.textAlign="left";ctx.textBaseline="alphabetic";ctx.shadowColor="#000c";ctx.shadowBlur=8*k;
    ctx.font=`600 ${22*k}px system-ui,sans-serif`;if("letterSpacing" in ctx)ctx.letterSpacing=Math.round(4*k)+"px";ctx.fillStyle="#f2d27a";
    ctx.fillText(("CAROL SERVICE · "+title).toUpperCase(),70*k,100*k);ctx.restore();any=true;}
  const d=n-CARD.at;if(CARD.at&&d<5400){const u=d<500?d/500:d>4900?(5400-d)/500:1,e=1-Math.pow(1-clamp(u,0,1),3);
    ctx.save();ctx.globalAlpha=a*e;ctx.fillStyle="rgba(18,6,10,.78)";ctx.fillRect(0,H*.36,W,H*.28);ctx.fillStyle="#d9a84a";ctx.fillRect(0,H*.36,W,3*k);ctx.fillRect(0,H*.64-3*k,W,3*k);
    ctx.textAlign="center";ctx.textBaseline="middle";ctx.shadowColor="#000";ctx.shadowBlur=14*k;ctx.fillStyle="#fff";ctx.font=`700 ${92*k*(.94+.06*e)}px Georgia,serif`;ctx.fillText("Merry Christmas",W/2,H*.5);ctx.restore();any=true;}
  return any;
}
/* --- the glow behind full-screen lyrics and verses: warm light added to the picture (dark parts turn deep red / green / blue, white text stays white) --- */
const GLOWS={red:["#c42234","#6a0c19","#3c0a13","#0b0205"],green:["#1a8a45","#0a4a22","#093a1c","#020d06"],blue:["#3358b8","#14286a","#102a5c","#03061a"]};
function mid(ctx,W,H,t,full){
  const n=now(),dt=clamp((n-(M.lt||n))/1000,0,.1);M.lt=n;M.dt=dt;
  M.a=clamp(M.a+(C.on?1:-1)*dt/.8,0,1);
  if(M.a<=.001)return;const a=M.a;
  if(C.glow&&full){const g=GLOWS[C.glowCol]||GLOWS.red,R=Math.max(W,H)*.72;
    ctx.save();   // first the colour of the picture's dark parts turns red (white stays white), then a little warm light is added in the middle
    ctx.globalCompositeOperation="color";ctx.globalAlpha=a*.9;let r=ctx.createRadialGradient(W/2,H*.42,H*.05,W/2,H*.5,R);r.addColorStop(0,g[0]);r.addColorStop(1,g[1]);ctx.fillStyle=r;ctx.fillRect(0,0,W,H);
    ctx.globalCompositeOperation="lighter";ctx.globalAlpha=a;r=ctx.createRadialGradient(W/2,H*.42,H*.05,W/2,H*.5,R);r.addColorStop(0,g[2]);r.addColorStop(1,g[3]);ctx.fillStyle=r;ctx.fillRect(0,0,W,H);ctx.restore();}
  if(C.frame)drawFrame(ctx,W,H,a);
  if(C.lights)drawLights(ctx,W,H,t,a);
  ctx.globalAlpha=1;
}
function front(ctx,W,H,t){
  const n=now(),a=M.a,card=CARD.at&&n-CARD.at<5400;
  if(a<=.001&&!card)return;
  if(a>.001){
    if(C.snow)drawSnow(ctx,W,H,M.dt||0,a);
    if(C.count)drawCount(ctx,W,H,a);
  }
  if(C.card&&a>.001||card)drawCard(ctx,W,H,t,C.card?Math.max(a,card?1:0):1);
  ctx.globalAlpha=1;
}
/* --- the controls --- */
function ui(){
  const b=$("#xmMaster");if(b){b.classList.toggle("onair",C.on);b.setAttribute("aria-pressed",String(C.on));b.textContent=C.on?"● Christmas ON":"○ Christmas off";}
  const rb=$("#btnXM");if(rb){rb.classList.toggle("onair",C.on);rb.setAttribute("aria-pressed",String(C.on));}
  for(const k of ["snow","lights","frame","count","glow","card"]){const e=$("#xm_"+k);if(e)e.checked=!!C[k];}
  for(const [k,id] of [["snowAmt","xmAmt"],["snowSpd","xmSpd"]]){const e=$("#"+id);if(e)e.value=C[k];}
  for(const [k,id] of [["lightCol","xmLCol"],["glowCol","xmGCol"]]){const e=$("#"+id);if(e)e.value=C[k];}
}
function toggle(){C.on=!C.on;save();ui();X.toast(C.on?"Christmas on":"Christmas off",1400);}
function wire(){
  const on=(id,fn)=>{const e=$("#"+id);if(e)e.addEventListener("click",fn);};
  on("xmMaster",toggle);on("btnXM",toggle);on("xmCard",()=>{CARD.at=now();});
  for(const k of ["snow","lights","frame","count","glow","card"]){const e=$("#xm_"+k);if(e)e.addEventListener("change",()=>{C[k]=e.checked;save();});}
  for(const [k,id] of [["snowAmt","xmAmt"],["snowSpd","xmSpd"]]){const e=$("#"+id);if(e)e.addEventListener("input",()=>{C[k]=+e.value;save();});}
  for(const [k,id] of [["lightCol","xmLCol"],["glowCol","xmGCol"]]){const e=$("#"+id);if(e)e.addEventListener("change",()=>{C[k]=e.value;save();});}
  ui();
}
const api={mid,front,toggle,state:()=>({...C,fade:M.a}),set:(k,v)=>{C[k]=v;save();ui();},card:()=>{CARD.at=now();},wire};
window.TRMWO_XM=api;return api;
};
