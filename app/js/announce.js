/* Revival Studio: announcement slides drawn over the program
 * Loaded before the app (see index.html). The app calls TRMWO_announce() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_announce=function(X){
const store=X.store,LOGO=X.LOGO;
const oFont=(...a)=>X.oFont(...a),now=(...a)=>X.now(...a),sty=(...a)=>X.sty(...a),$=X.$;
/* ---------- announcement slides: 12 templates with animation, drawn over the program ---------- */
const ANN_TPL=[["slide","Slide in"],["zoom","Zoom + glow"],["type","Typewriter"],["curtain","Curtain open"],["rise","Fade rise"],["split","Split reveal"],["bounce","Bounce"],["flip","Flip"],["ticker","Ticker scroll"],["spot","Spotlight"],["confetti","Confetti"],["fade","Clean fade"]];
const ANN={on:false,start:0,until:0,tpl:store.get("annTpl","slide"),title:store.get("annTitle","Welcome to the House of God"),text:store.get("annText","Join us for our midweek service every Wednesday at 6 PM."),dur:store.get("annDur",12),out:0};
const eo=x=>1-Math.pow(1-Math.max(0,Math.min(1,x)),3),clamp01=x=>Math.max(0,Math.min(1,x));
function annWrap(ctx,s,maxW){const out=[];for(const para of String(s).split("\n")){let line="";for(const w of para.split(/\s+/)){const t=line?line+" "+w:w;if(ctx.measureText(t).width>maxW&&line){out.push(line);line=w;}else line=t;}out.push(line);}return out;}
function annCard(ctx,x,y,w,h,k,st,T,o={}){
  const r=22*k;ctx.save();
  if(o.glow){ctx.shadowColor=st.acc;ctx.shadowBlur=o.glow*k;}
  ctx.fillStyle="#0b1220f2";ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();ctx.shadowBlur=0;
  const g=ctx.createLinearGradient(x,y,x+w,y+h);g.addColorStop(0,st.acc+"33");g.addColorStop(1,"#00000000");ctx.fillStyle=g;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
  ctx.fillStyle=st.acc;ctx.fillRect(x,y+r,8*k,h-2*r);
  const pad=48*k;let lx=x+pad+8*k;
  if(LOGO.complete&&LOGO.naturalWidth){const lh=Math.min(h-2*pad,110*k);ctx.drawImage(LOGO,lx,y+(h-lh)/2,lh,lh);lx+=lh+pad*.7;}
  const maxW=x+w-pad-lx,fam=st.fam;let tl=o.tl==null?1:o.tl,tt=o.tt==null?1:o.tt;
  const tf=Math.round(66*k);ctx.font=oFont(800,tf,fam);ctx.fillStyle=st.fg;ctx.textAlign="left";ctx.textBaseline="top";
  let title=String(T.title||"");if(tl<1)title=title.slice(0,Math.floor(title.length*tl));
  const tls=annWrap(ctx,title,maxW);const bf=Math.round(42*k);ctx.font=oFont(500,bf,fam);
  let body=String(T.text||"");if(tt<1)body=body.slice(0,Math.floor(body.length*tt));const bls=annWrap(ctx,body,maxW);
  const th=tls.length*tf*1.15+(bls.length?14*k:0)+bls.length*bf*1.3;let ty=y+(h-th)/2;
  ctx.font=oFont(800,tf,fam);ctx.fillStyle=st.acc;tls.forEach(l=>{ctx.fillText(l,lx,ty);ty+=tf*1.15;});ty+=14*k;
  ctx.font=oFont(500,bf,fam);ctx.fillStyle=st.fg;bls.forEach(l=>{ctx.fillText(l,lx,ty);ty+=bf*1.3;});
  ctx.restore();ctx.textBaseline="alphabetic";
}
function drawAnn(ctx,W,H,t){
  if(!ANN.on&&!ANN.out)return;const n=now();
  if(ANN.on&&n>ANN.until){ANN.on=false;ANN.out=n;}
  const e=(ANN.on?n-ANN.start:ANN.until-ANN.start)/1000,ex=ANN.on?1:1-clamp01((n-ANN.out)/500);if(ex<=0){ANN.out=0;return;}
  const k=W/1920,st=sty(),T=ANN,cw=Math.min(W-160*k,1500*k),ch=340*k,cx=(W-cw)/2,cy=H-ch-110*k;
  ctx.save();ctx.globalAlpha=ex;
  switch(T.tpl){
    case"slide":{const p=eo(e/.8);annCard(ctx,cx-(1-p)*(cx+cw+40*k),cy,cw,ch,k,st,T);break;}
    case"zoom":{const p=eo(e/.7),s=.6+.4*p;ctx.translate(W/2,cy+ch/2);ctx.scale(s,s);ctx.globalAlpha=ex*p;annCard(ctx,-cw/2,-ch/2,cw,ch,k,st,T,{glow:50*(.6+.4*Math.sin(e*3))});break;}
    case"type":annCard(ctx,cx,cy,cw,ch,k,st,T,{tl:clamp01((e-.3)/1.2),tt:clamp01((e-1.5)/2.2)});break;
    case"curtain":{const p=eo(e/1.1);annCard(ctx,cx,cy,cw,ch,k,st,T);ctx.fillStyle=st.acc;const hw=cw/2*(1-p);ctx.fillRect(cx,cy,hw,ch);ctx.fillRect(cx+cw-hw,cy,hw,ch);break;}
    case"rise":{const p=eo(e/.9);ctx.globalAlpha=ex*p;annCard(ctx,cx,cy+(1-p)*70*k,cw,ch,k,st,T);break;}
    case"split":{const p=eo(e/.9);ctx.save();ctx.beginPath();ctx.rect(cx,cy,cw,ch/2);ctx.clip();ctx.translate(-(1-p)*cw,0);annCard(ctx,cx,cy,cw,ch,k,st,T);ctx.restore();
      ctx.save();ctx.beginPath();ctx.rect(cx,cy+ch/2,cw,ch/2);ctx.clip();ctx.translate((1-p)*cw,0);annCard(ctx,cx,cy,cw,ch,k,st,T);ctx.restore();break;}
    case"bounce":{const p=clamp01(e/1.1),b=p<1?Math.abs(Math.cos(p*Math.PI*2.5))*(1-p)*(1-p):0;annCard(ctx,cx,cy-(b*500*k),cw,ch,k,st,T);break;}
    case"flip":{const p=eo(e/.9),sx=Math.cos((1-p)*Math.PI/2);ctx.translate(W/2,0);ctx.scale(Math.max(.001,sx),1);ctx.translate(-W/2,0);annCard(ctx,cx,cy,cw,ch,k,st,T);break;}
    case"ticker":{const bh=96*k,by=H-bh-70*k,p=eo(e/.5);ctx.fillStyle=st.acc;ctx.fillRect(0,by+(1-p)*bh,W,bh);ctx.save();ctx.beginPath();ctx.rect(0,by,W,bh);ctx.clip();
      const msg="  "+T.title+"   •   "+String(T.text).replace(/\n/g," ")+"   •   ";ctx.font=oFont(800,Math.round(46*k),st.fam);ctx.fillStyle=st.accFg;ctx.textBaseline="middle";ctx.textAlign="left";const mw=ctx.measureText(msg).width;
      let x0=-((e*160*k)%mw);for(let x=x0;x<W;x+=mw)ctx.fillText(msg,x,by+bh/2+(1-p)*bh);ctx.restore();ctx.textBaseline="alphabetic";break;}
    case"spot":{const p=eo(e/1.2);ctx.fillStyle="rgba(0,0,0,"+(.65*p)+")";ctx.fillRect(0,0,W,H);ctx.save();ctx.beginPath();ctx.ellipse(W/2,cy+ch/2,(cw/2+60*k)*p,(ch/2+60*k)*p,0,0,7);ctx.clip();ctx.restore();
      annCard(ctx,cx,cy,cw,ch,k,st,T,{glow:70*p});break;}
    case"confetti":{annCard(ctx,cx,cy,cw,ch,k,st,T);const cols=[st.acc,"#fff","#ff6b6b","#4dd0e1","#ffd54f"];for(let i=0;i<70;i++){const sd=(i*9301+49297)%233280/233280,sd2=(i*4271+13)%1000/1000,t0=sd2*1.2,tt=e-t0;if(tt<0||tt>3.2)continue;
        const x=sd*W+Math.sin(tt*3+i)*30*k,y=-40*k+tt*(H+80*k)/3.2;ctx.save();ctx.translate(x,y);ctx.rotate(tt*5+i);ctx.fillStyle=cols[i%cols.length];ctx.fillRect(-7*k,-4*k,14*k,8*k);ctx.restore();}break;}
    default:{const p=eo(e/.8);ctx.globalAlpha=ex*p;annCard(ctx,cx,cy,cw,ch,k,st,T);}
  }
  ctx.restore();
}
function annShow(){if(window.TRMWO_PROOF&&window.TRMWO_PROOF.gate("ann",()=>annShow()))return;   // a last spelling check before it goes on air
  ANN.title=$("#annTitle").value;ANN.text=$("#annText").value;ANN.dur=Math.max(3,+$("#annDur").value||12);ANN.tpl=$("#annTpl").value;
  store.set("annTpl",ANN.tpl);store.set("annTitle",ANN.title);store.set("annText",ANN.text);store.set("annDur",ANN.dur);
  ANN.out=0;ANN.on=true;ANN.start=now();ANN.until=ANN.start+ANN.dur*1000;}
function annHide(){if(ANN.on){ANN.on=false;ANN.until=now();ANN.out=now();}}
$("#annTitle").value=ANN.title;$("#annText").value=ANN.text;$("#annDur").value=ANN.dur;
$("#annTpl").innerHTML=ANN_TPL.map(([v,n],i)=>`<option value="${v}">${i+1}. ${n}</option>`).join("");$("#annTpl").value=ANN.tpl;
$("#annShow").onclick=annShow;$("#annHide").onclick=annHide;
// a small moving preview of the chosen template
{const c=$("#annPrev"),x=c.getContext("2d");let ps=0;window.TRMWO_gate(()=>{const sv={on:ANN.on,start:ANN.start,until:ANN.until,out:ANN.out,tpl:ANN.tpl,title:ANN.title,text:ANN.text};
  const e=((now()-ps)/1000)%(5.5);if(e<.05||!ps)ps=now();x.fillStyle="#222a36";x.fillRect(0,0,c.width,c.height);
  Object.assign(ANN,{on:true,start:now()-e*1000,until:now()+99999,out:0,tpl:$("#annTpl").value,title:$("#annTitle").value||"Title",text:$("#annText").value});
  ctxPrev(x,c.width,c.height);Object.assign(ANN,sv);},60,()=>!$("#drawer").hidden&&X.drawerKey()==="graphics");}
function ctxPrev(x,W,H){try{drawAnn(x,W,H,0);}catch(e){}}
return {eo,clamp01,drawAnn};
};
