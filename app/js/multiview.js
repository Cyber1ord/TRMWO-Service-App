/* TRMWO Service App: multi-view layouts: picture in picture, side by side, grids
 * Loaded before the app (see index.html). The app calls TRMWO_multiview() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_multiview=function(X){
const pgm=X.pgm,tx=X.tx,pgx=X.pgx,lax=X.lax,lbx=X.lbx,layA=X.layA,layB=X.layB;
const byId=(...a)=>X.byId(...a),drawInput=(...a)=>X.drawInput(...a),now=(...a)=>X.now(...a),fxRand=(...a)=>X.fxRand(...a),finishTx=(...a)=>X.finishTx(...a);
/* ---------- multi-view: picture-in-picture, side by side, grids ---------- */
const MV_LAYOUTS={
  pip:{name:"Picture-in-picture",n:2,labels:["Big picture","Small picture"]},
  pip2:{name:"Two small pictures",n:3,labels:["Big picture","Small picture 1","Small picture 2"]},
  sbs:{name:"Side by side (halves)",n:2,labels:["Left","Right"]},
  sbs169:{name:"Side by side (16:9)",n:2,labels:["Left","Right"]},
  main2:{name:"Big + 2",n:3,labels:["Big (left)","Right top","Right bottom"]},
  three:{name:"Three across",n:3,labels:["Left","Middle","Right"]},
  grid4:{name:"Four (2 × 2)",n:4,labels:["Top left","Top right","Bottom left","Bottom right"]}
};
function mvRects(mv,W,H){
  const g=(+mv.gap||0)*W/1920,L=mv.layout,out=[];
  if(L==="pip"||L==="pip2"){
    out.push({x:0,y:0,w:W,h:H,full:true});
    const sc=(+mv.size||30)/100,w=W*sc,h=H*sc,m=W*.03,right=mv.pos!=="tl"&&mv.pos!=="bl";
    // move the small pictures with the sliders (−50…50 = across the free space), kept on the screen
    const ox=(+mv.ox||0)/50*(W-w-2*m)*.5,oy=(+mv.oy||0)/50*(H-h-2*m)*.5,cl=(v,a,b)=>Math.max(a,Math.min(b,v));
    const x=cl((right?W-w-m:m)+ox,0,W-w);
    if(L==="pip"){const y=cl((mv.pos==="tl"||mv.pos==="tr"?m:H-h-m)+oy,0,H-h);out.push({x,y,w,h});}
    else{const gg=Math.max(g,m/2);out.push({x,y:cl(H/2-h-gg/2+oy,0,H-h*2-gg),w,h},{x,y:cl(H/2+gg/2+oy,h+gg,H-h),w,h});}
  }else if(L==="sbs"){const w=(W-g)/2;out.push({x:0,y:0,w,h:H},{x:w+g,y:0,w,h:H});}
  else if(L==="sbs169"){const w=(W-3*Math.max(g,W*.012))/2,gg=(W-2*w)/3,h=w*9/16,y=(H-h)/2;out.push({x:gg,y,w,h},{x:2*gg+w,y,w,h});}
  else if(L==="three"){const w=(W-2*g)/3;for(let i=0;i<3;i++)out.push({x:i*(w+g),y:0,w,h:H});}
  else if(L==="main2"){const bw=(W-g)*2/3,sw=W-bw-g,sh=(H-g)/2;out.push({x:0,y:0,w:bw,h:H},{x:bw+g,y:0,w:sw,h:sh},{x:bw+g,y:sh+g,w:sw,h:sh});}
  else{const w=(W-g)/2,h=(H-g)/2;out.push({x:0,y:0,w,h},{x:w+g,y:0,w,h},{x:0,y:h+g,w,h},{x:w+g,y:h+g,w,h});}
  // "size of the boxes": shrink every box around its centre (side by side, grids)
  const k=(+mv.scale||100)/100;if(k<1&&!L.startsWith("pip"))for(const r of out){if(r.full)continue;const cx=r.x+r.w/2,cy=r.y+r.h/2;r.w*=k;r.h*=k;r.x=cx-r.w/2;r.y=cy-r.h/2;}
  return out;
}
function drawMulti(ctx,mv,W,H,t){
  if(!mv)return;ctx.fillStyle=mv.bg||"#000";ctx.fillRect(0,0,W,H);
  const rs=mvRects(mv,W,H),lw=Math.max(1,3*W/1920);
  rs.forEach((r,k)=>{
    const src=byId(mv.slots[k]);
    ctx.save();ctx.beginPath();ctx.rect(r.x,r.y,r.w,r.h);ctx.clip();ctx.translate(r.x,r.y);
    if(src&&src.type!=="multi")drawInput(ctx,src,r.w,r.h,t,mv.fit,1);
    else{ctx.fillStyle="#10151c";ctx.fillRect(0,0,r.w,r.h);ctx.fillStyle="#5d6878";ctx.font=`600 ${Math.max(10,r.h*.08)}px system-ui,sans-serif`;ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(src?"":"Empty",r.w/2,r.h/2);}
    ctx.restore();
    if(mv.border&&!r.full){ctx.strokeStyle="rgba(255,255,255,.9)";ctx.lineWidth=lw;ctx.strokeRect(r.x+lw/2,r.y+lw/2,r.w-lw,r.h-lw);}
  });
}
let txTmp=null;
const ease=p=>p<.5?2*p*p:1-Math.pow(-2*p+2,2)/2;
function drawProgramBase(t){
  const W=pgm.width,H=pgm.height;
  if(!tx.active){drawInput(pgx,byId(X.programId()),W,H,t);return;}
  if(!tx.manual){tx.p=Math.min(1,(now()-tx.start)/tx.dur);}
  const p=ease(tx.p);
  drawInput(lax,byId(tx.from),W,H,t);drawInput(lbx,byId(tx.to),W,H,t);
  pgx.fillStyle="#000";pgx.fillRect(0,0,W,H);
  switch(tx.type){
    case "stinger":{   // your own video plays over the cut; the picture changes behind it at the chosen moment
      const S=X.stinger?X.stinger():null;
      if(!S||!S.ready){pgx.globalAlpha=1-p;pgx.drawImage(layA,0,0);pgx.globalAlpha=p;pgx.drawImage(layB,0,0);pgx.globalAlpha=1;break;}
      pgx.drawImage(tx.p<S.cut?layA:layB,0,0);try{pgx.drawImage(S.video,0,0,W,H);}catch{}break;}
    case "move":{   // the old picture shrinks into a panel in the lower-left corner while the new one takes over behind it
      pgx.drawImage(layB,0,0);const a=Math.min(1,p*1.25),k=1-.6*a,w=W*k,h=H*k,m=W*.03*a,x=m,y=H-h-m;
      pgx.save();pgx.globalAlpha=p>.8?Math.max(0,1-(p-.8)*5):1;pgx.shadowColor="rgba(0,0,0,.5)";pgx.shadowBlur=24*(W/1920);pgx.drawImage(layA,x,y,w,h);pgx.restore();break;}
    case "dip":
      if(p<.5){pgx.globalAlpha=1-p*2;pgx.drawImage(layA,0,0);}else{pgx.globalAlpha=(p-.5)*2;pgx.drawImage(layB,0,0);}
      pgx.globalAlpha=1;break;
    case "wipe":
      pgx.drawImage(layA,0,0);pgx.save();pgx.beginPath();pgx.rect(0,0,W*p,H);pgx.clip();pgx.drawImage(layB,0,0);pgx.restore();break;
    case "slide":
      pgx.drawImage(layA,-W*p,0);pgx.drawImage(layB,W-W*p,0);break;
    case "sliderev":
      pgx.drawImage(layA,W*p,0);pgx.drawImage(layB,-W+W*p,0);break;
    case "vslide":
      pgx.drawImage(layA,0,-H*p);pgx.drawImage(layB,0,H-H*p);break;
    case "wiperev":
      pgx.drawImage(layA,0,0);pgx.save();pgx.beginPath();pgx.rect(W*(1-p),0,W*p,H);pgx.clip();pgx.drawImage(layB,0,0);pgx.restore();break;
    case "vwipe":
      pgx.drawImage(layA,0,0);pgx.save();pgx.beginPath();pgx.rect(0,0,W,H*p);pgx.clip();pgx.drawImage(layB,0,0);pgx.restore();break;
    case "barndoor":
      pgx.drawImage(layA,0,0);pgx.save();pgx.beginPath();pgx.rect(W/2*(1-p),0,W*p,H);pgx.clip();pgx.drawImage(layB,0,0);pgx.restore();break;
    case "zoom":{   // the new picture grows from the middle
      pgx.drawImage(layA,0,0);const z=Math.max(.001,p);pgx.drawImage(layB,W/2*(1-z),H/2*(1-z),W*z,H*z);break;}
    case "crosszoom":{   // zoom through: the old picture rushes forward and fades, the new one comes up from behind
      const a=1+p*1.6;pgx.globalAlpha=1-p;pgx.drawImage(layA,W/2*(1-a),H/2*(1-a),W*a,H*a);
      const b=.55+.45*p;pgx.globalAlpha=p;pgx.drawImage(layB,W/2*(1-b),H/2*(1-b),W*b,H*b);pgx.globalAlpha=1;break;}
    case "merge":{   // a soft blend with a gentle push-in
      const a=1+p*.08,b=1.08-p*.08;pgx.drawImage(layA,W/2*(1-a),H/2*(1-a),W*a,H*a);pgx.globalAlpha=p;pgx.drawImage(layB,W/2*(1-b),H/2*(1-b),W*b,H*b);pgx.globalAlpha=1;break;}
    case "fly":{   // the new picture flies in from the right while the old one steps back
      const a=1-.25*p;pgx.globalAlpha=1-p*.6;pgx.drawImage(layA,W/2*(1-a),H/2*(1-a),W*a,H*a);pgx.globalAlpha=1;
      const b=.6+.4*p,x=W*(1-p)*1.1;pgx.drawImage(layB,x+W/2*(1-b),H/2*(1-b),W*b,H*b);break;}
    case "cube":{   // a box turning: the old face folds away to the left, the new face opens from the right
      const wa=W*(1-p),wb=W*p;if(wa>1){pgx.drawImage(layA,0,0,wa,H);pgx.fillStyle=`rgba(0,0,0,${(p*.7).toFixed(2)})`;pgx.fillRect(0,0,wa,H);}
      if(wb>1){pgx.drawImage(layB,wa,0,wb,H);pgx.fillStyle=`rgba(0,0,0,${((1-p)*.7).toFixed(2)})`;pgx.fillRect(wa,0,wb,H);}break;}
    case "lightleak":{   // a warm light sweeps across and the picture changes inside it
      pgx.drawImage(layA,0,0);pgx.globalAlpha=Math.min(1,Math.max(0,(p-.3)/.4));pgx.drawImage(layB,0,0);pgx.globalAlpha=1;
      const g=Math.sin(Math.PI*p);pgx.save();pgx.globalCompositeOperation="lighter";const R=Math.max(W,H)*.8;
      for(const [dx,col,a] of [[0,"255,160,60",.75],[-.28,"255,70,120",.5],[.25,"255,220,120",.4]]){const cx=W*(p*1.5-.25+dx),gr=pgx.createRadialGradient(cx,H*.5,0,cx,H*.5,R);gr.addColorStop(0,`rgba(${col},${(a*g).toFixed(3)})`);gr.addColorStop(1,`rgba(${col},0)`);pgx.fillStyle=gr;pgx.fillRect(0,0,W,H);}
      pgx.restore();break;}
    case "glass":{   // both pictures go soft like frosted glass, swap, and a shine passes over
      const f=Math.sin(Math.PI*p),rt=Math.max(.05,1-f*.95),src=p<.5?layA:layB,w2=Math.max(8,W*rt|0),h2=Math.max(8,H*rt|0);
      if(!txTmp){txTmp=document.createElement("canvas");}txTmp.width=w2;txTmp.height=h2;const tc=txTmp.getContext("2d");tc.drawImage(src,0,0,w2,h2);
      pgx.imageSmoothingEnabled=true;pgx.imageSmoothingQuality="high";pgx.drawImage(txTmp,0,0,w2,h2,0,0,W,H);
      pgx.save();pgx.translate(W/2,H/2);pgx.rotate(-.35);const bw=W*.22,cx=(p*1.8-.9)*W,gr=pgx.createLinearGradient(cx-bw,0,cx+bw,0);gr.addColorStop(0,"rgba(255,255,255,0)");gr.addColorStop(.5,`rgba(255,255,255,${(.6*f).toFixed(3)})`);gr.addColorStop(1,"rgba(255,255,255,0)");pgx.fillStyle=gr;pgx.fillRect(cx-bw,-H*2,bw*2,H*4);pgx.restore();break;}
    case "puzzle":{   // the new picture is built from pieces that pop in one by one
      pgx.drawImage(layA,0,0);const cols=8,rows=5,tw=W/cols,th=H/rows;pgx.save();pgx.beginPath();
      for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){const k=fxRand(r*cols+c),lt=Math.max(0,Math.min(1,p*1.7-k*.7));if(lt>0){const sc=.5+.5*lt,cx=(c+.5)*tw,cy=(r+.5)*th;pgx.rect(cx-tw*sc/2-.5,cy-th*sc/2-.5,tw*sc+1,th*sc+1);}}
      pgx.clip();pgx.drawImage(layB,0,0);pgx.restore();break;}
    case "thunder":{   // a lightning flash, flickering, and the picture changes in the flash
      pgx.drawImage(layA,0,0);if(p>=.5){pgx.drawImage(layB,0,0);}
      const near=Math.max(0,1-Math.abs(p-.5)*3.4),fl=(Math.sin(p*70)*.5+.5)>.45?1:.35,a=Math.min(.95,near*fl);
      if(a>.02){pgx.save();pgx.globalCompositeOperation="lighter";pgx.fillStyle=`rgba(215,228,255,${a.toFixed(3)})`;pgx.fillRect(0,0,W,H);
        if(near>.3){const seed=Math.floor(p*22);pgx.shadowColor="rgba(150,190,255,.95)";pgx.shadowBlur=H*.03;pgx.strokeStyle="rgba(240,246,255,.95)";pgx.lineWidth=Math.max(3,H*.006);pgx.lineJoin="round";pgx.beginPath();let bx=W*(.25+.5*fxRand(seed)),by=0;pgx.moveTo(bx,by);for(let i=1;i<=9;i++){bx+=(fxRand(seed*7+i)-.5)*W*.1;by=H*i/9;pgx.lineTo(bx,by);}pgx.stroke();}
        pgx.restore();}
      break;}
    default:
      pgx.drawImage(layA,0,0);pgx.globalAlpha=p;pgx.drawImage(layB,0,0);pgx.globalAlpha=1;
  }
  if(!tx.manual&&tx.p>=1)finishTx();
}

/* text fitting with a small cache */
const fitCache=new Map();
return {MV_LAYOUTS,mvRects,drawMulti,ease,drawProgramBase,fitCache};
};
