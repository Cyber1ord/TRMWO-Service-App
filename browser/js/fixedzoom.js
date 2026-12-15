/* Revival Studio: fixed zoom (no tracking)
 * Loaded before the app (see index.html). The app calls TRMWO_fixedzoom() once.
 * A magnifier button on each camera tile opens a small panel: Wide, Medium close-up, Close-up, Extreme close-up, and a slider for any
 * amount in between. The picture is only made bigger around its CENTRE: nothing looks for a face, nothing moves by itself (the operator
 * turns the camera by hand), and the picture's brightness is never touched. The zoom is one crop of the camera's own picture drawn once
 * at the output size (no second copy, no extra sharpening), so a camera that sends 4K keeps every real pixel at 2x and 3x.
 * drawFramed() in index.html asks z(inp) each frame; while "Follow a person" is on it is ignored (follow has its own zoom). */
window.TRMWO_fixedzoom=function(X){
const store=X.store,$=X.$;
const MEM=store.get("fz",{});
const NAMES={w:"Wide",m:"Medium close-up",c:"Close-up",x:"Extreme close-up"};
const DEF={m:1.5,c:2,x:3,cur:1,sel:"w"};
const cfgOf=i=>({...DEF,...(MEM[X.key(i)]||{})});
const cfgSave=(i,c)=>{MEM[X.key(i)]=c;store.set("fz",MEM);};
const R=v=>Math.round(v*100)/100,clamp=v=>Math.max(1,Math.min(4,v));
/* the zoom to draw this frame: eases toward the chosen amount in about half a second, so a change glides instead of jumping */
function z(inp){let S=inp._fz;if(!S){const c=cfgOf(inp);S=inp._fz={z:c.cur,t0:X.now()};}
  const c=inp._fzc||(inp._fzc=cfgOf(inp)),t=X.now(),dt=Math.min(.2,Math.max(0,(t-(S.t0||t))/1000));S.t0=t;
  const d=c.cur-S.z;S.z=Math.abs(d)<.002?c.cur:S.z+d*(1-Math.exp(-dt/.18));return S.z;}
function set(inp,v,sel){const c=cfgOf(inp);c.cur=R(clamp(v));if(sel)c.sel=sel;cfgSave(inp,c);inp._fzc=c;badge(inp);}
const active=inp=>{const c=inp._fzc||cfgOf(inp);return c.cur>1.001||(inp._fz&&inp._fz.z>1.001);};
function badge(inp){const b=document.querySelector(`.tile[data-id="${inp.id}"] .fz`);if(b)b.classList.toggle("on",cfgOf(inp).cur>1.001);}
let pop=null,cur=null;
function css(){if(document.getElementById("fzCss"))return;const s=document.createElement("style");s.id="fzCss";s.textContent=
".tile .fz{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:24px;height:22px;padding:0;background:#000;border:1px solid var(--line-2);border-radius:5px;color:#c9d1dc;cursor:pointer;font-size:12px}"+
".tile .fz:hover{color:var(--fg);border-color:var(--muted)}.tile .fz.on{color:var(--gold);border-color:#f2b134aa}.tile.mini .fz{display:none}"+
"#fzPop{position:fixed;z-index:9999;width:260px;background:var(--panel);color:var(--fg);border:1px solid var(--line-2);border-radius:10px;padding:10px;box-shadow:0 8px 28px #000a;display:none}"+
"#fzPop h4{margin:0 0 6px;font-size:13px}#fzPop .pb{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px}"+
"#fzPop .pb button{padding:7px 4px;background:#000;border:1px solid var(--line-2);border-radius:6px;color:var(--fg);cursor:pointer;font-size:12px}#fzPop .pb button small{display:block;color:var(--muted);font-size:10px}"+
"#fzPop .pb button.on{border-color:#f2b134;color:var(--gold)}#fzPop .sl{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted)}#fzPop .sl input{flex:1}"+
"#fzPop .sv{display:flex;gap:4px;align-items:center;margin-top:8px;font-size:11px;color:var(--muted)}#fzPop .sv button{padding:3px 6px;background:#000;border:1px solid var(--line-2);border-radius:5px;color:var(--fg);cursor:pointer;font-size:11px}"+
"#fzPop .hint{font-size:11px;color:var(--muted);margin-top:6px}";document.head.appendChild(s);}
function paint(){if(!pop||!cur)return;const c=cfgOf(cur);
  for(const k of ["w","m","c","x"]){const b=pop.querySelector(`[data-k="${k}"]`);b.classList.toggle("on",Math.abs((k==="w"?1:c[k])-c.cur)<.01);b.querySelector("small").textContent=(k==="w"?1:c[k])+"×";}
  pop.querySelector("input").value=c.cur;pop.querySelector(".sn").textContent=c.cur.toFixed(2)+"×";}
function build(){if(pop)return;css();pop=document.createElement("div");pop.id="fzPop";
  pop.innerHTML=`<h4 id="fzT">Zoom</h4><div class="pb">${["w","m","c","x"].map(k=>`<button type="button" data-k="${k}">${NAMES[k]}<small></small></button>`).join("")}</div>
  <div class="sl">Zoom<input type="range" min="1" max="4" step="0.05"><span class="sn" style="min-width:42px;text-align:right"></span></div>
  <div class="sv">Save this amount as:<button type="button" data-s="m">Medium</button><button type="button" data-s="c">Close</button><button type="button" data-s="x">Extreme</button></div>
  <div class="hint">Zooms around the middle of the picture. It never follows anyone: turn the camera by hand. Brightness is not changed.</div>`;
  document.body.appendChild(pop);
  pop.querySelectorAll(".pb button").forEach(b=>b.onclick=()=>{const k=b.dataset.k,c=cfgOf(cur);set(cur,k==="w"?1:c[k],k);paint();});
  pop.querySelector("input").oninput=e=>{set(cur,+e.target.value);paint();};
  pop.querySelectorAll(".sv button").forEach(b=>b.onclick=()=>{const c=cfgOf(cur),k=b.dataset.s;c[k]=R(clamp(c.cur));cfgSave(cur,c);cur._fzc=c;X.toast(NAMES[k]+" is now "+c[k]+"×",2500);paint();});
  document.addEventListener("pointerdown",e=>{if(pop.style.display==="block"&&!pop.contains(e.target)&&!e.target.closest(".fz"))pop.style.display="none";},true);
  addEventListener("keydown",e=>{if(e.key==="Escape")pop.style.display="none";});}
function open(inp,btn){build();cur=inp;pop.querySelector("#fzT").textContent="Zoom · "+(inp.name||"camera");paint();
  const r=btn.getBoundingClientRect();pop.style.display="block";const h=pop.offsetHeight;pop.style.left=Math.max(6,Math.min(innerWidth-266,r.left))+"px";pop.style.top=(r.bottom+h+8>innerHeight?Math.max(6,r.top-h-6):r.bottom+6)+"px";}
function attach(tile,inp){if(!(inp.el&&inp.el.tagName==="VIDEO"))return;if(tile.querySelector(".fz"))return;css();
  const b=document.createElement("button");b.type="button";b.className="fz";b.title="Fixed zoom: medium close-up, close-up, extreme close-up (no tracking)";b.setAttribute("aria-label","Fixed zoom");b.innerHTML="&#128269;";
  const anchor=tile.querySelector(".trk")||tile.querySelector(".cg")||tile.querySelector(".cfg")||tile.querySelector(".x");anchor.parentNode.insertBefore(b,anchor.nextSibling);
  b.onclick=e=>{e.stopPropagation();if(pop&&pop.style.display==="block"&&cur===inp){pop.style.display="none";return;}open(inp,b);};badge(inp);}
window.TRMWO_FZ={z,active,set,attach,cfgOf};
return {z,active,set,attach,cfgOf};
};
