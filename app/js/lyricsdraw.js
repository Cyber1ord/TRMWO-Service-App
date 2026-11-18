/* Revival Studio: lyrics drawing and the projector
 * Loaded before the app (see index.html). The app calls TRMWO_lyricsdraw() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_lyricsdraw=function(X){
const OV=X.OV,THEMES=X.THEMES,S=X.S,projIdle=X.projIdle,idleText=X.idleText,LOGO=X.LOGO,NM=X.NM,BBC=X.BBC,pjx=X.pjx,pgm=X.pgm,OV_NAMES=X.OV_NAMES;
const now=(...a)=>X.now(...a),txtM=(...a)=>X.txtM(...a),oFontC=(...a)=>X.oFontC(...a),wrap=(...a)=>X.wrap(...a),rbb=(...a)=>X.rbb(...a),bgTheme=(...a)=>X.bgTheme(...a),bg=(...a)=>X.bg(...a),ftpl=(...a)=>X.ftpl(...a),ptItems=(...a)=>X.ptItems(...a),$=X.$,centerText=(...a)=>X.centerText(...a),drawGfx=(...a)=>X.drawGfx(...a),drawClockOv=(...a)=>X.drawClockOv(...a),drawTimerOv=(...a)=>X.drawTimerOv(...a),drawCountdown=(...a)=>X.drawCountdown(...a),drawScripture=(...a)=>X.drawScripture(...a),points=(...a)=>X.points(...a),toast=(...a)=>X.toast(...a),openDrawer=(...a)=>X.openDrawer(...a),nmToggle=(...a)=>X.nmToggle(...a);
/* ---------- lyrics drawing ---------- */
function curLyric(){return X.LY().slides[X.LY().idx]||null;}
function drawLyricsBox(ctx,W,H,k,bottom,a,s){
  const sl=OV.ly.on?curLyric():(OV.ly.last||curLyric());if(!sl)return bottom;if(OV.ly.on)OV.ly.last=sl;
  const fresh=Math.min(1,(now()-X.LY().changed)/300),pad=28*k,maxW=W-pad*2-8*k;
  const lm=txtM("l");let size=34*k*lm;ctx.font=oFontC("lyrics",600,size,s.fam);
  let lines=sl.lines.flatMap(l=>wrap(ctx,l,maxW));
  while(lines.length*size*1.2>H*Math.min(.42,.24*Math.max(1,lm))&&size>20*k){size-=2*k;ctx.font=oFontC("lyrics",600,size,s.fam);lines=sl.lines.flatMap(l=>wrap(ctx,l,maxW));}
  const tag=(X.LY().song?.title||"")+(sl.label?"  ·  "+sl.label:"");
  const head=tag?40*k:14*k,bh=head+lines.length*size*1.2+16*k,top=bottom-bh,dy=(1-a)*20*k;
  rbb("ly",0,top,W,bh);ctx.globalAlpha=(a)*X.OPA();ctx.fillStyle=s.bg;ctx.fillRect(0,top+dy,W,bh);
  ctx.fillStyle=s.acc;ctx.fillRect(0,top+dy,8*k,bh);X.beat.barGlow(ctx,0,top+dy,W,bh);
  ctx.textAlign="center";ctx.textBaseline="alphabetic";const cx=W/2+4*k;   // centred on the screen
  if(tag){ctx.font=oFontC("lyrics",700,20*k,s.fam);ctx.fillStyle=s.acc;ctx.fillText(tag.toUpperCase(),cx,top+30*k+dy);}
  ctx.globalAlpha=(a*fresh)*X.OPA();ctx.font=oFontC("lyrics",600,size,s.fam);ctx.fillStyle=s.fg;
  lines.forEach((l,i)=>X.beat.fillText(ctx,l,cx,top+head+size*(i+1)*1.2-size*.2+dy));
  ctx.textAlign="left";
  ctx.globalAlpha=1;
  if(!OV.ly.on&&a<=0)OV.ly.last=null;
  return top;
}
function drawLyricsSlide(ctx,w,h){
  const th=bgTheme(THEMES[S.theme]||THEMES.midnight,"lyrics"),k=w/1920;const _bz=X.beat.bgBegin(ctx,w,h);bg(ctx,w,h,th,"lyrics");X.beat.bgEnd(ctx,w,h,_bz);
  const sl=curLyric();if(!sl)return;const fresh=Math.min(1,(now()-X.LY().changed)/350);
  const lf=ftpl("lyrics",th.font);const lm=txtM("l");let size=112*k*lm,rows;const lay=()=>{ctx.font=lf.replace("{s}",size|0);rows=sl.lines.flatMap(l=>wrap(ctx,l,w*(lm>1?.92:.86)));};
  lay();while(rows.length*size*th.lh>h*(lm>1?.78:.66)&&size>46*k){size-=4*k;lay();}
  ctx.globalAlpha=fresh;ctx.fillStyle=th.fg;ctx.textAlign="center";ctx.textBaseline="middle";
  const bh=rows.length*size*th.lh;rows.forEach((l,i)=>X.beat.fillText(ctx,l,w/2,h*.47-bh/2+size*th.lh*(i+.5)));ctx.globalAlpha=1;
  ctx.globalAlpha=.85;ctx.font=ftpl("ref",th.refFont).replace("{s}",40*k|0);ctx.fillStyle=th.ref;ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.fillText(((X.LY().song?.title||"")+(sl.label?"  ·  "+sl.label:"")).toUpperCase(),w/2,h-90*k);ctx.globalAlpha=1;
}

/* projector: verse > lyrics > points > topic > idle */
function drawPointsSlide(ctx,w,h){
  const th=THEMES[S.theme]||THEMES.midnight,k=w/1920;bg(ctx,w,h,th);
  const {items,header,i,pts}=ptItems();const mode=$("#ptMode").value;const fresh=Math.min(1,(now()-OV.pt.changed)/450);
  const topic=$("#tpText").value.trim();
  ctx.font=th.refFont.replace("{s}",48*k|0);ctx.fillStyle=th.ref;ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.fillText((mode==="one"?(topic?topic+"  ·  ":"")+header:header).toUpperCase(),w/2,130*k);
  const tf=ftpl("topic",th.font);
  if(mode==="one"){centerText(ctx,items[0][1],tf,w,h,h*.55,h*.6,120*k|0,48*k|0,th.lh,th.fg,fresh);return;}
  let size=76*k,rows,total;
  const lay=()=>{ctx.font=tf.replace("{s}",size|0);rows=items.map(([j,p])=>({j,lines:wrap(ctx,p,w*.74)}));total=rows.reduce((n,r)=>n+r.lines.length,0)*size*th.lh+(rows.length-1)*24*k;};
  lay();while(total>h*.66&&size>36*k){size-=4*k;lay();}
  let y=h*.56-total/2;const x=w*.16;ctx.textAlign="left";
  rows.forEach(r=>{
    const newest=r.j===i&&mode==="build";ctx.globalAlpha=(mode==="build"&&!newest?.7:1)*(newest?fresh:1);
    ctx.font=th.refFont.replace("{s}",size*.9|0);ctx.fillStyle=th.ref;ctx.fillText(String(r.j+1),x-70*k,y+size*th.lh/2);
    ctx.font=tf.replace("{s}",size|0);ctx.fillStyle=th.fg;
    r.lines.forEach(l=>{ctx.fillText(l,x,y+size*th.lh/2);y+=size*th.lh;});y+=24*k;
  });
  ctx.globalAlpha=1;
}
function drawTopicSlide(ctx,w,h){
  const th=THEMES[S.theme]||THEMES.midnight,k=w/1920;bg(ctx,w,h,th);
  const label=$("#tpLabel").value.trim(),a=Math.min(1,(now()-OV.tp.t)/450);
  if(label){ctx.globalAlpha=a;ctx.font=th.refFont.replace("{s}",50*k|0);ctx.fillStyle=th.ref;ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(label.toUpperCase(),w/2,h*.36);ctx.globalAlpha=1;}
  centerText(ctx,$("#tpText").value.trim(),ftpl("topic",th.font),w,h,h*.54,h*.4,140*k|0,56*k|0,th.lh,th.fg,a);
}

function projNeedsDraw(t){
  if(X.beat.needsDraw())return true;   // beat effects keep the projector moving
  if(X.pgmToProj()||X.projMirror())return true;
  const L=S.live,sig=[L?`${L.bi}:${L.c}:${L.vs}-${L.ve}`:"",S.slide,S.changedAt,S.theme,X.translation(),projIdle.value,idleText.value,$("#idleLogo").checked,LOGO.complete,X.fontsVer(),
    $("#optProj").checked,$("#vzSize").value,$("#lzSize").value,OV.ly.on,$("#lyProj").checked,X.LY().idx,X.LY().changed,X.LY().song?.id,OV.pt.on,$("#ptProj").checked,OV.pt.idx,OV.pt.changed,$("#ptMode").value,$("#ptText").value,
    OV.tp.on,OV.tp.t,$("#tpProj").checked,$("#tpText").value,$("#tpLabel").value,X.NMS().proj?`${OV.lt.on}${OV.lt.t}${NM.drawId}${JSON.stringify(X.NMS().size)}${X.NMS().spot}`:"",
    X.gfx().map((g,i)=>g.proj&&X.gfxRt()[i].img?`${X.gfxRt()[i].on?1:0}${X.gfxRt()[i].t}${g.pos}${g.size}${g.opacity}${g.dx||0}${g.dy||0}`:"").join(",")].join("|");
  if(sig!==X.projSig()){X.set_projSig(sig);X.set_projUntil(t+900);return true;}
  if(BBC.cam&&(S.live||BBC.cur>0||X.inputs().some(i=>i.name===BBC.cam&&i.el)))return true;    // a camera behind the verse keeps moving
  return t<X.projUntil();    // keep drawing until fades have finished
}
function drawProjector(t){
  const W=1920,H=1080;
  if(X.pgmToProj()){pjx.fillStyle="#000";pjx.fillRect(0,0,W,H);pjx.drawImage(pgm,0,0,W,H);return;}
  drawProjectorBase(t);drawGfx(pjx,W,H,true);try{drawClockOv(pjx,W,H);drawTimerOv(pjx,W,H);drawCountdown(pjx,W,H,t);}catch(e){}
}
function drawProjectorBase(t){
  const W=1920,H=1080;X.set_projMirror(false);
  if(S.live&&$("#optProj").checked&&!S.slides[S.slide]?.missing){drawScripture(pjx,W,H,t);return;}
  if(OV.ly.on&&$("#lyProj").checked&&curLyric()){drawLyricsSlide(pjx,W,H);return;}
  if(OV.pt.on&&$("#ptProj").checked&&points().length){drawPointsSlide(pjx,W,H);return;}
  if(OV.tp.on&&$("#tpProj").checked&&$("#tpText").value.trim()){drawTopicSlide(pjx,W,H);return;}
  const mode=projIdle.value;
  if(mode==="black"){pjx.fillStyle="#000";pjx.fillRect(0,0,W,H);}
  else if(mode==="program"){pjx.drawImage(pgm,0,0,W,H);X.set_projMirror(true);}
  else{const keep=S.live;S.live=null;drawScripture(pjx,W,H,t);S.live=keep;}
}

function ovButtons(){
  const map={lt:"#btnLT",tp:"#btnTP",pt:"#btnPT",tk:"#btnTK",ly:"#btnLY"},tabFor={lt:"minister",tp:"topic",pt:"points",tk:"ticker"};
  for(const [n,sel] of Object.entries(map)){
    const b=$(sel),o=OV[n];b.classList.toggle("onair",o.on);b.setAttribute("aria-pressed",String(o.on));
    b.title=(o.on?"On air: click to hide ":"Click to show ")+OV_NAMES[n];
    if(tabFor[n]){const tab=$(`.subtabs [data-ov="${tabFor[n]}"]`);tab.querySelector(".dot")?.remove();if(o.on)tab.insertAdjacentHTML("beforeend",'<span class="dot" aria-label="on air"></span>');}
  }
  const railDot=(key,on)=>{const b=$(`.rail [data-open="${key}"]`);b.querySelector(".dot")?.remove();if(on)b.insertAdjacentHTML("beforeend",'<span class="dot" aria-label="on air"></span>');};
  railDot("overlays",OV.lt.on||OV.tp.on||OV.pt.on||OV.tk.on||!!(X.LTX()&&X.LTX().anyOn()));railDot("lyrics",OV.ly.on);
}
function toggleOv(name){
  if(name==="ly"&&!OV.ly.on&&!curLyric()){toast("Load a song first.");openDrawer("lyrics");return;}
  if(["tp","pt","tk"].includes(name)&&!OV[name].on&&window.TRMWO_PROOF&&window.TRMWO_PROOF.gate(name,()=>toggleOv(name)))return;   // a last spelling check before it goes on air (js/proof.js)
  if(["tp","pt","tk","ly"].includes(name)&&X.pvGate(name,OV[name].on))return;
  const o=OV[name];o.on=!o.on;o.t=now();if(name==="pt"&&o.on)OV.pt.changed=now();if(name==="ly"&&o.on)X.LY().changed=now();ovButtons();
}
$("#btnLY").onclick=()=>toggleOv("ly");$("#btnLT").onclick=()=>nmToggle();$("#btnTK").onclick=()=>toggleOv("tk");$("#btnTP").onclick=()=>toggleOv("tp");$("#btnPT").onclick=()=>toggleOv("pt");
function updatePtPos(){const n=points().length;OV.pt.idx=Math.min(OV.pt.idx,Math.max(0,n-1));$("#ptPos").textContent=n?`${OV.pt.idx+1} / ${n}`:"no points";}
function stepPoint(d){const n=points().length;if(!n)return;const i=Math.max(0,Math.min(n-1,OV.pt.idx+d));if(i!==OV.pt.idx){OV.pt.idx=i;OV.pt.changed=now();}updatePtPos();}
$("#ptPrev").onclick=()=>stepPoint(-1);$("#ptNext").onclick=()=>stepPoint(1);
$("#ptText").addEventListener("input",updatePtPos);
return {curLyric,drawLyricsBox,drawLyricsSlide,projNeedsDraw,drawProjector,ovButtons,toggleOv,updatePtPos,stepPoint};
};
