/* TRMWO Service App: the service timer and stage screen
 * Loaded before the app (see index.html). The app calls TRMWO_timer() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_timer=function(X){
const store=X.store;
const $=X.$,tmCur=(...a)=>X.tmCur(...a);
/* ---------- service timer on the program (switch on and size it yourself) ---------- */
const TMO=Object.assign({on:false,pos:"tl",size:100,name:true},store.get("tmo",{}));
function tmoSave(){store.set("tmo",{on:TMO.on,pos:TMO.pos,size:TMO.size,name:TMO.name});}
function tmoUi(){const b=$("#btnTmO");if(b){b.setAttribute("aria-pressed",TMO.on);b.classList.toggle("on",TMO.on);}const o=$("#tmoOn");if(o)o.checked=TMO.on;}
function tmoSet(v){TMO.on=v==null?!TMO.on:!!v;tmoSave();tmoUi();}
$("#btnTmO").onclick=()=>tmoSet();
$("#tmoOn").onchange=e=>tmoSet(e.target.checked);
$("#tmoPos").onchange=e=>{TMO.pos=e.target.value;tmoSave();};
$("#tmoSize").oninput=e=>{TMO.size=+e.target.value;$("#tmoSizeV").textContent=TMO.size+"%";tmoSave();};
$("#tmoName").onchange=e=>{TMO.name=e.target.checked;tmoSave();};
function tmoFmt(ms){const neg=ms<0,s=Math.floor(Math.abs(ms)/1000),h=Math.floor(s/3600),m=Math.floor(s/60)%60;return (neg?"-":"")+(h?h+":"+X.p2()(m)+":"+X.p2()(s%60):X.p2()(m)+":"+X.p2()(s%60));}
function drawTimerOv(ctx,W,H){
  if(!TMO.on||!tmCur())return;const k=W/1280,sc=TMO.size/100,fs=44*k*sc,m=22*k,cur=tmCur(),rem=X.TM().remain,warn=(+$("#tmWarn").value||0)*60000;
  const col=rem<0?"#ff5a5a":rem<=warn&&warn>0?"#f2b030":"#fff";
  ctx.save();ctx.textBaseline="middle";
  const f=(w,z)=>`${w} ${z}px Barlow, "Segoe UI", system-ui, sans-serif`;
  ctx.font=f(800,fs);const wT=ctx.measureText(tmoFmt(rem<0?-3599000:3599000)).width;
  let nm=TMO.name?String(cur.name||"").toUpperCase():"";ctx.font=f(700,fs*.36);const wN=nm?Math.min(ctx.measureText(nm).width,W*.4):0;
  const pad=fs*.45,w=Math.max(wT,wN)+pad*2,h=fs*(nm?1.75:1.35);
  const right=TMO.pos[1]==="r",x=right?W-m-w:m;let y=TMO.pos[0]==="t"?m:H-m-h;
  if(X.CLK().on&&X.CLK().pos===TMO.pos){const ch=({s:22,m:30,l:44}[X.CLK().size]||30)*k*1.7+10*k;y+=TMO.pos[0]==="t"?ch:-ch;}
  ctx.fillStyle="rgba(5,10,20,.7)";ctx.beginPath();ctx.roundRect(x,y,w,h,fs*.3);ctx.fill();ctx.strokeStyle=col==="#fff"?"rgba(242,176,48,.55)":col;ctx.lineWidth=Math.max(1.5,2*k);ctx.stroke();
  ctx.textAlign="center";
  if(nm){ctx.fillStyle="#f2b030";ctx.font=f(700,fs*.36);ctx.fillText(nm,x+w/2,y+fs*.4,w-pad);}
  ctx.fillStyle=col;ctx.font=f(800,fs);ctx.fillText(tmoFmt(rem),x+w/2,y+h-fs*.68);
  ctx.restore();
}
tmoUi();
return {TMO,tmoUi,tmoSet,drawTimerOv};
};
