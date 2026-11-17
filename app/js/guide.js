/* Revival Studio: first-run guide
 * Loaded before the app (see index.html). The app calls TRMWO_guide() once.
 * The first time the app is opened (once the start-up screen, the licence or trial page and the "Resume the service?" question are out of
 * the way, and never while a stream or recording is running) a short guide walks over the screen: the menu, the Bible and listening,
 * Preview and Program, Go live, Check and Find. Every step can be skipped, and one click on Skip ends it for good.
 * It can be opened again from Find (Ctrl+K, type "guide") or from the About window. */
window.TRMWO_guide=function(X){
const $=X.$,store=X.store,KEY="guideDone";
const STEPS=[
  {t:"Welcome to Revival Studio",b:"This takes about a minute. It shows where the main things are. You can skip it at any time, and open it again later from Find (Ctrl+K, then type Guide)."},
  {t:"Your menu",b:"Everything you set up is in the menu on the left: inputs, graphics, sound, the Bible, songs and going live. Hover a button to see what it does.",at:["*#grail .g","#rail"],side:"right"},
  {t:"The Bible and listening",b:"Open Bible, then press Start listening. The app hears the preacher, finds the verse and puts it on screen. You can also type a verse or say it.",at:["#grail [data-gid=service]","#rail [data-open=bible]"],side:"right"},
  {t:"Preview and Program",b:"Preview is what is coming next. Program is what your viewers and the projector see. Check a verse or a camera on Preview, then send it to Program.",at:["*#pvwWrap,#pgmWrap"],side:"top"},
  {t:"Go live",b:"Go live sends your service to every stream you have ticked, such as YouTube and Facebook. Set the streams up first under Stream in the menu. If the internet gets weak, the app lowers the picture quality for you and puts it back when it improves.",at:["#btnLive"],side:"below"},
  {t:"Check before every service",b:"Press Check a few minutes before you start. It looks at your camera, sound, Bible and internet, and any red line tells you what to fix.",at:["#grail [data-gid=check]","#rail #btnPre"],side:"right"},
  {t:"Find anything",b:"Cannot find a button or a setting? Press Ctrl+K and type a word, for example song, overlay or microphone.",at:["#gSearch"],side:"right"},
  {t:"You are ready",b:"If the app ever closes by accident during a service, it will offer to put your song, verse and overlays back when you open it again. To see this guide again, press Ctrl+K and type Guide."}
];
let i=0,root=null,hole=null,card=null,running=false;
function css(){if(document.getElementById("guideCss"))return;const s=document.createElement("style");s.id="guideCss";s.textContent=
"#guideRoot{position:fixed;inset:0;z-index:99990}"+
"#guideRoot .gh{position:fixed;border-radius:10px;box-shadow:0 0 0 9999px rgba(5,8,14,.72),0 0 0 2px #f2b134;transition:all .25s ease;pointer-events:none}"+
"#guideRoot .gc{position:fixed;width:min(360px,calc(100vw - 24px));background:#141a22;color:#e7ebf1;border:1px solid #f2b134;border-radius:12px;padding:16px 18px 14px;box-shadow:0 18px 50px #000b;font:15px/1.5 system-ui,sans-serif}"+
"#guideRoot .gc h3{margin:0 0 6px;font:700 18px/1.25 system-ui,sans-serif;color:#f2b134}"+
"#guideRoot .gc p{margin:0 0 14px;color:#cfd6e0}"+
"#guideRoot .gr{display:flex;align-items:center;gap:8px}"+
"#guideRoot .gr .n{flex:1;font-size:12px;color:#8c96a6}"+
"#guideRoot button{font:600 14px system-ui,sans-serif;padding:7px 14px;border-radius:8px;border:1px solid #34404f;background:#1a212b;color:#e7ebf1;cursor:pointer}"+
"#guideRoot button.p{background:#f2b134;border-color:#f2b134;color:#1a1204}"+
"#guideRoot button.q{border-color:transparent;background:none;color:#8c96a6;padding:7px 6px}"+
"#guideRoot button:focus-visible{outline:2px solid #5aa9ff;outline-offset:2px}";
document.head.appendChild(s);}
/* a selector starting with * covers all its matches together (comma separated) */
function target(st){if(!st.at)return null;for(const sel of st.at){const all=sel[0]==="*",rs=(all?sel.slice(1).split(",").flatMap(q=>[...document.querySelectorAll(q)]):[document.querySelector(sel)]).filter(Boolean).map(e=>e.getBoundingClientRect())
    .filter(r=>r.width>4&&r.height>4&&r.right>6&&r.left<innerWidth-6&&r.bottom>0&&r.top<innerHeight);if(!rs.length)continue;
  const L=Math.min(...rs.map(r=>r.left)),T=Math.min(...rs.map(r=>r.top)),R=Math.max(...rs.map(r=>r.right)),B=Math.max(...rs.map(r=>r.bottom));return {left:L,top:T,right:R,bottom:B,width:R-L,height:B-T};}return null;}
function place(st){const r=target(st),pad=6,cw=Math.min(360,innerWidth-24);let L,T;
  if(!r){hole.style.cssText="left:50%;top:50%;width:0;height:0";card.style.left=Math.max(12,(innerWidth-cw)/2)+"px";card.style.top=Math.max(12,innerHeight/2-card.offsetHeight/2)+"px";return;}
  hole.style.left=r.left-pad+"px";hole.style.top=r.top-pad+"px";hole.style.width=r.width+pad*2+"px";hole.style.height=r.height+pad*2+"px";
  const ch=card.offsetHeight;
  if(st.side==="right"&&r.right+cw+30<innerWidth){L=r.right+pad+14;T=r.top;}
  else if(st.side==="below"||r.bottom+ch+30<innerHeight&&st.side!=="top"){L=r.left+r.width/2-cw/2;T=r.bottom+pad+14;}
  else{L=r.left+r.width/2-cw/2;T=r.top-ch-pad-14;if(T<12)T=Math.min(innerHeight-ch-12,r.bottom+pad+14);}
  card.style.left=Math.max(12,Math.min(innerWidth-cw-12,L))+"px";card.style.top=Math.max(12,Math.min(innerHeight-ch-12,T))+"px";}
function show(){const st=STEPS[i],last=i===STEPS.length-1;
  card.innerHTML="";const h=document.createElement("h3"),p=document.createElement("p"),row=document.createElement("div");h.textContent=st.t;p.textContent=st.b;row.className="gr";
  const n=document.createElement("span");n.className="n";n.textContent=(i+1)+" of "+STEPS.length;row.appendChild(n);
  const mk=(txt,cls,f)=>{const b=document.createElement("button");b.type="button";b.textContent=txt;if(cls)b.className=cls;b.onclick=f;row.appendChild(b);return b;};
  if(!last)mk("Skip the guide","q",()=>end(true));
  if(i>0)mk("Back","",()=>{i--;show();});
  const nx=mk(last?"Start using the app":i===0?"Show me":"Next","p",()=>last?end(true):(i++,show()));
  card.append(h,p,row);place(st);nx.focus();}
function onKey(e){if(!running)return;if(e.key==="Escape"){e.preventDefault();e.stopPropagation();end(true);}
  else if(e.key==="ArrowRight"&&i<STEPS.length-1){i++;show();}else if(e.key==="ArrowLeft"&&i>0){i--;show();}}
function end(done){if(!running)return;running=false;if(done)store.set(KEY,1);root&&root.remove();root=null;window.removeEventListener("keydown",onKey,true);window.removeEventListener("resize",re);}
const re=()=>{if(running)place(STEPS[i]);};
function start(){if(running)return;css();running=true;i=0;root=document.createElement("div");root.id="guideRoot";root.setAttribute("role","dialog");root.setAttribute("aria-label","Revival Studio guide");
  hole=document.createElement("div");hole.className="gh";card=document.createElement("div");card.className="gc";root.append(hole,card);document.body.appendChild(root);
  window.addEventListener("keydown",onKey,true);window.addEventListener("resize",re);show();}
/* first time: wait until nothing else is asking the operator something, and never during a service */
function auto(){if(store.get(KEY,0))return;let quiet=0,tries=0;
  const t=setInterval(()=>{tries++;if(store.get(KEY,0)||tries>240){clearInterval(t);return;}
    const sp=document.getElementById("splash"),busy=(sp&&!sp.classList.contains("out")&&sp.isConnected&&getComputedStyle(sp).display!=="none"&&getComputedStyle(sp).opacity!=="0")||document.querySelector("dialog[open]")||document.querySelector("#easyMode:not([hidden])")||(X.busy&&X.busy())||document.getElementById("permBar")||document.querySelector("#lpCard:not([hidden])")||document.getElementById("guideRoot");
    quiet=busy?0:quiet+1;if(quiet>=3){clearInterval(t);start();}},1500);}
return {start,auto,end:()=>end(false),done:()=>!!store.get(KEY,0),reset:()=>store.set(KEY,0)};
};
