/* TRMWO Service App: every pop-up window (dialog) can be moved and resized.
 * Drag the title bar to move it, drag the bottom-right corner to resize it, double-click the title bar to put it back.
 * Where you leave a window is remembered for next time. Works on all dialogs, including ones made later. Needs nothing from the rest of the app. */
(function(){
"use strict";
const KEY="smx:dlgGeo";let geo={};try{geo=JSON.parse(localStorage.getItem(KEY)||"{}")||{};}catch{}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(geo));}catch{}};
const st=document.createElement("style");
st.textContent="dialog[open]{resize:both;overflow:auto;min-width:280px;min-height:150px;max-width:98vw;max-height:98vh}dialog[open] .ph,dialog[open]:not(:has(.ph)){cursor:move;user-select:none;-webkit-user-select:none;touch-action:none}dialog[open] .ph button,dialog[open] .ph input,dialog[open] .ph select,dialog[open] .ph a,dialog[open] .ph label{cursor:pointer}";
document.head.appendChild(st);
const clampXY=(d,x,y)=>{const w=d.offsetWidth,vw=innerWidth,vh=innerHeight;return [Math.max(-w+80,Math.min(vw-80,x)),Math.max(0,Math.min(vh-40,y))];};
function place(d,x,y){const c=clampXY(d,x,y);d.style.position="fixed";d.style.margin="0";d.style.left=c[0]+"px";d.style.top=c[1]+"px";}
function apply(d){
  const g=d.id&&geo[d.id];if(!g)return;
  if(g.w)d.style.width=Math.min(g.w,innerWidth-8)+"px";if(g.h)d.style.height=Math.min(g.h,innerHeight-8)+"px";
  if(g.x!=null)place(d,g.x,g.y);
}
function remember(d){if(!d.id||!d.open)return;const r=d.getBoundingClientRect();geo[d.id]={x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height)};save();}
new MutationObserver(ms=>{for(const m of ms){const d=m.target;if(d&&d.tagName==="DIALOG"&&d.open)apply(d);}}).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:["open"]});
let drag=null;
document.addEventListener("pointerdown",e=>{
  if(e.button!==0||!e.target.closest)return;let h=e.target.closest("dialog[open] .ph"),d=h&&h.closest("dialog");
  if(!h){d=e.target.closest("dialog[open]");   // a window with no title bar: its top strip moves it
    if(!d||d.querySelector(".ph")||e.clientY-d.getBoundingClientRect().top>40)return;h=d;}
  if(e.target.closest("button,input,select,textarea,a,label"))return;
  const r=d.getBoundingClientRect();
  drag={d,dx:e.clientX-r.left,dy:e.clientY-r.top};place(d,r.left,r.top);
  try{h.setPointerCapture(e.pointerId);}catch{}drag.h=h;e.preventDefault();
},true);
document.addEventListener("pointermove",e=>{if(!drag)return;place(drag.d,e.clientX-drag.dx,e.clientY-drag.dy);});
const end=()=>{if(!drag)return;remember(drag.d);drag=null;};
document.addEventListener("pointerup",end,true);document.addEventListener("pointercancel",end,true);
document.addEventListener("dblclick",e=>{
  const h=e.target.closest&&e.target.closest("dialog[open] .ph");if(!h||e.target.closest("button,input,select,textarea,a,label"))return;
  const d=h.closest("dialog");["position","margin","left","top","width","height"].forEach(k=>d.style.removeProperty(k));
  if(d.id){delete geo[d.id];save();}
});
/* resizing with the corner grip: remember the size when the mouse is released over a dialog */
document.addEventListener("pointerup",e=>{const d=e.target.closest&&e.target.closest("dialog[open]");if(d&&!drag)setTimeout(()=>remember(d),0);},false);
window.addEventListener("resize",()=>{document.querySelectorAll("dialog[open]").forEach(d=>{if(d.style.position==="fixed"){const r=d.getBoundingClientRect();place(d,r.left,r.top);}});});
})();
