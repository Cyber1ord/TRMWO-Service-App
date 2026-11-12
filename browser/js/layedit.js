/* TRMWO Service App: moving and resizing overlays on the program monitor
 * Loaded before the app (see index.html). The app calls TRMWO_layedit() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_layedit=function(X){
const LAY_NAMES=X.LAY_NAMES,store=X.store,STAGE=X.STAGE,BBPV=X.BBPV,pgm=X.pgm,pvw=X.pvw,LAY_ORDER=X.LAY_ORDER,OV=X.OV,PV=X.PV,LAY_DEF=X.LAY_DEF;
const $=X.$,stageStart=(...a)=>X.stageStart(...a),pvUi=(...a)=>X.pvUi(...a),toast=(...a)=>X.toast(...a),closeDrawer=(...a)=>X.closeDrawer(...a),layFix=(...a)=>X.layFix(...a),$$=(...a)=>X.$$(...a),now=(...a)=>X.now(...a),sndStopAll=(...a)=>X.sndStopAll(...a),ovButtons=(...a)=>X.ovButtons(...a),renderGfx=(...a)=>X.renderGfx(...a);
/* ---------- move & resize overlays on the program monitor ---------- */
const guide=$("#pgmGuide"),gctx=guide.getContext("2d");
const layNameOf=key=>key[0]==="g"&&key.length===2?(X.gfx()[+key[1]].name||"Graphic "+(+key[1]+1)):LAY_NAMES[key];
let laySaveT;function laySave(){clearTimeout(laySaveT);laySaveT=setTimeout(()=>{store.set("layout",STAGE.on?STAGE.lay:X.LAY());X.gfxSave()();},300);}
// overlays are arranged on the Preview screen; the boxes there are in preview pixels
function layBox(key){const b=BBPV[key];if(!b)return null;const f=pgm.width/pvw.width;return {x:b.x*f,y:b.y*f,w:b.w*f,h:b.h*f};}
// box as it appears on the program, after the move and resize
function layRect(key){
  const b=layBox(key);if(!b)return null;
  if(key[0]==="g")return b;
  const L=X.LAY()[key],cx=b.x+b.w/2+L.dx*pgm.width,cy=b.y+b.h/2+L.dy*pgm.height,w=b.w*L.scale,h=b.h*L.scale;
  return {x:cx-w/2,y:cy-h/2,w,h};
}
const layKeys=()=>[...LAY_ORDER,...Array.from({length:X.GFX_N()},(_,i)=>"g"+i)].filter(k=>BBPV[k]&&(k[0]!=="g"||X.gfx()[+k[1]].pos!=="full"));
function layHit(px,py){const ks=layKeys().reverse();for(const k of ks){const r=layRect(k);if(r&&px>=r.x&&px<=r.x+r.w&&py>=r.y&&py<=r.y+r.h)return k;}return null;}
function toPgm(e){const r=guide.getBoundingClientRect();return [(e.clientX-r.left)/r.width*pgm.width,(e.clientY-r.top)/r.height*pgm.height];}
function setLayEdit(on){X.set_layEdit(on);const w=$("#pvwWrap");if(guide.parentElement!==w){w.appendChild(guide);w.appendChild($("#layTip"));}w.classList.toggle("editing",on);
  if(on){stageStart();for(const k of ["lt","tp","pt","tk","ly"])if(OV[k].on)PV.add(k);pvUi();toast("Arrange the overlays on the Preview screen. The program keeps its layout until you press Take ▶ Program.",4500);}$("#layTip").hidden=!on;const b=$("#btnLayout");b.classList.toggle("on",on);b.setAttribute("aria-pressed",String(on));if(!on){X.set_laySel(null);gctx.clearRect(0,0,guide.width,guide.height);}
  if(on)setTimeout(()=>{if(X.layEdit()&&!layKeys().length)toast("Put an overlay on Preview (or on the program) first, then drag it on the Preview screen.",3500);},300);}
$("#btnLayout").onclick=()=>setLayEdit(!X.layEdit());
$("#layMove").onclick=()=>{closeDrawer();setLayEdit(true);};
guide.addEventListener("pointerdown",e=>{if(!X.layEdit())return;const [x,y]=toPgm(e);const k=layHit(x,y);X.set_laySel(k);if(!k)return;
  guide.setPointerCapture(e.pointerId);const g=k[0]==="g"?X.gfx()[+k[1]]:null;
  X.set_layDrag({k,x,y,dx:g?(g.dx||0):X.LAY()[k].dx,dy:g?(g.dy||0):X.LAY()[k].dy});e.preventDefault();});
guide.addEventListener("pointermove",e=>{
  if(!X.layEdit())return;const [x,y]=toPgm(e);
  if(!X.layDrag()){guide.style.cursor=layHit(x,y)?"move":"default";return;}
  const nx=X.layDrag().dx+(x-X.layDrag().x)/pgm.width,ny=X.layDrag().dy+(y-X.layDrag().y)/pgm.height,c=v=>Math.max(-1,Math.min(1,v));
  if(X.layDrag().k[0]==="g"){const g=X.gfx()[+X.layDrag().k[1]];g.dx=c(nx);g.dy=c(ny);}else{X.LAY()[X.layDrag().k].dx=c(nx);X.LAY()[X.layDrag().k].dy=c(ny);}
  laySave();
});
const endDrag=()=>{if(X.layDrag()){X.set_layDrag(null);renderLayList();}};
guide.addEventListener("pointerup",endDrag);guide.addEventListener("pointercancel",endDrag);
guide.addEventListener("wheel",e=>{if(!X.layEdit())return;const [x,y]=toPgm(e);const k=X.laySel()&&layRect(X.laySel())?X.laySel():layHit(x,y);if(!k)return;e.preventDefault();X.set_laySel(k);
  const f=Math.exp(-e.deltaY*0.0015);
  if(k[0]==="g"){const g=X.gfx()[+k[1]];g.size=Math.max(3,Math.min(100,+(g.size*f).toFixed(1)));}
  else X.LAY()[k].scale=Math.max(.3,Math.min(3,+(X.LAY()[k].scale*f).toFixed(3)));
  laySave();clearTimeout(guide._t);guide._t=setTimeout(renderLayList,250);},{passive:false});
guide.addEventListener("dblclick",e=>{if(!X.layEdit())return;const [x,y]=toPgm(e);const k=layHit(x,y);if(!k)return;
  if(k[0]==="g"){const g=X.gfx()[+k[1]];g.dx=g.dy=0;}else{const f=X.LAY()[k].fade;X.LAY()[k]={...LAY_DEF,fade:f};}laySave();renderLayList();toast(layNameOf(k)+" is back in its usual place.",1600);});
function drawGuides(){
  const cw=Math.round(guide.clientWidth*devicePixelRatio),ch=Math.round(guide.clientHeight*devicePixelRatio);
  if(guide.width!==cw||guide.height!==ch){guide.width=cw;guide.height=ch;}
  gctx.clearRect(0,0,cw,ch);const sx=cw/pgm.width,sy=ch/pgm.height;
  gctx.font=`600 ${11*devicePixelRatio}px "Barlow", system-ui, sans-serif`;gctx.textBaseline="top";
  for(const k of layKeys()){const r=layRect(k);if(!r)continue;const sel=k===X.laySel();
    const x=r.x*sx,y=r.y*sy,w=r.w*sx,h=r.h*sy;
    gctx.setLineDash(sel?[]:[5*devicePixelRatio,4*devicePixelRatio]);gctx.lineWidth=(sel?2:1.2)*devicePixelRatio;gctx.strokeStyle=sel?"#f2b134":"#ffffffcc";gctx.strokeRect(x+.5,y+.5,w,h);
    const lab=layNameOf(k),tw=gctx.measureText(lab).width+8*devicePixelRatio,ly=Math.max(0,y-16*devicePixelRatio);
    gctx.fillStyle=sel?"#f2b134":"#000000b0";gctx.fillRect(x,ly,tw,15*devicePixelRatio);gctx.fillStyle=sel?"#1a1200":"#fff";gctx.fillText(lab,x+4*devicePixelRatio,ly+2*devicePixelRatio);
  }
  gctx.setLineDash([]);
}
function renderLayList(){
  const box=$("#layList");if(!box||$('[data-ovp="layout"]').hidden||$("#drawer").hidden)return;box.innerHTML="";
  for(const k of ["lt","tp","pt","ly","bar","tk"]){
    const L=X.LAY()[k],moved=L.dx||L.dy||L.scale!==1||L.opacity!==100||L.fade!==350;
    const el=document.createElement("div");el.className="layrow"+(moved?" moved":"");
    el.innerHTML=`<b>${LAY_NAMES[k]}<button class="btn sm" data-a="reset" ${moved?"":"disabled"}>Default</button></b>
      <label class="field"><span>Left / right <output></output></span><input type="range" min="-50" max="50" step="0.5" data-f="dx"></label>
      <label class="field"><span>Up / down <output></output></span><input type="range" min="-50" max="50" step="0.5" data-f="dy"></label>
      <label class="field"><span>Size <output></output></span><input type="range" min="30" max="300" step="1" data-f="scale"></label>
      <label class="field"><span>Opacity <output></output></span><input type="range" min="10" max="100" step="1" data-f="opacity"></label>
      <label class="field"><span>Fade <output></output></span><input type="range" min="0" max="3000" step="50" data-f="fade"></label>`;
    const show=(inp)=>{const f=inp.dataset.f,o=inp.previousElementSibling.querySelector("output");
      o.textContent=f==="dx"||f==="dy"?(L[f]*100).toFixed(1)+"%":f==="scale"?Math.round(L.scale*100)+"%":f==="opacity"?L.opacity+"%":(L.fade/1000).toFixed(2)+" s";};
    el.querySelectorAll("input").forEach(inp=>{const f=inp.dataset.f;
      inp.value=f==="dx"||f==="dy"?L[f]*100:f==="scale"?L.scale*100:L[f];show(inp);
      inp.oninput=()=>{const v=+inp.value;L[f]=f==="dx"||f==="dy"?v/100:f==="scale"?v/100:v;if(f==="fade"&&OV[k])OV[k].fade=v;show(inp);el.classList.add("moved");el.querySelector('[data-a="reset"]').disabled=false;laySave();};});
    el.querySelector('[data-a="reset"]').onclick=()=>{X.LAY()[k]={...LAY_DEF};if(OV[k])OV[k].fade=350;laySave();renderLayList();};
    box.appendChild(el);
  }
}
$("#layResetAll").onclick=()=>{for(const k of LAY_ORDER)X.LAY()[k]={...LAY_DEF};X.gfx().forEach(g=>{g.dx=g.dy=0;});layFix();laySave();renderLayList();toast("All overlays are back in their usual places.",1800);};
$$(".subtabs button").forEach(b=>b.addEventListener("click",()=>{if(b.dataset.ov==="layout")renderLayList();}));
$("#btnFadeAll").onclick=()=>{
  let any=false;for(const k of ["lt","tp","pt","tk","ly"]){if(OV[k].on){OV[k].on=false;OV[k].t=now();any=true;}}
  X.gfxRt().forEach(r=>{if(r.on){r.on=false;r.t=now();any=true;}});
  if(sndStopAll())any=true;
  ovButtons();renderGfx();toast(any?"Fading everything off the program. Verses stay until you clear them (Esc).":"Nothing is on the program right now.",2400);
};
layFix();
return {setLayEdit,drawGuides,renderLayList};
};
