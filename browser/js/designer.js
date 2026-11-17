/* Revival Studio: Overlay Designer
 * Loaded before the app (see index.html). The app calls TRMWO_designer() once and hands over what this part borrows from the rest of the app.
 * Draw your own overlays on a 16:9 canvas: text, boxes and pictures. Text can be tied to live things (the verse, the song line, the clock, the service timer).
 * Each design becomes a button in On air; it goes through Preview first and Take like the other overlays.
 * Two things can be saved for later: a whole design as "my template" (it joins the starting points in New design), and a "look"
 * (colours, fonts, sizes and animation, without the text or positions) that can be put on any other design. */
window.TRMWO_designer=function(X){
const $=X.$,store=X.store,toast=(...a)=>X.toast(...a),now=()=>X.now();
const W0=1280,H0=720;
const FONTS={barlow:["Barlow",'Barlow,"Segoe UI",system-ui,sans-serif'],cond:["Barlow Condensed",'"Barlow Condensed","Arial Narrow",system-ui,sans-serif'],clean:["Clean",'system-ui,"Segoe UI",Roboto,Arial,sans-serif'],black:["Heavy",'"Arial Black","Segoe UI Black",Impact,sans-serif'],serif:["Serif",'Georgia,"Times New Roman",serif'],elegant:["Elegant",'"Palatino Linotype",Palatino,"Book Antiqua",serif']};
const BINDS={"":"Typed text",verseText:"Verse text (live)",verseRef:"Verse reference (live)",lyric:"Song line (live)",song:"Song title (live)",clock:"Time of day",timer:"Service timer (time left)",section:"Service section name",minister:"Now ministering name"};
const SAMPLE={verseText:"For God so loved the world, that he gave his only begotten Son.",verseRef:"John 3:16",lyric:"Amazing grace, how sweet the sound",song:"Amazing Grace",clock:"10:30 AM",timer:"05:00",section:"Praise & worship",minister:"Pastor Name"};
const ANIMS={fade:"Fade",up:"Slide up",left:"Slide in from the left",zoom:"Zoom",none:"Cut (no animation)"};
const uid=()=>Math.random().toString(36).slice(2,9);
/* Designs are kept in the app's own database (room for pictures). The small settings store is only read once, for designs made before this. */
let DS=store.get("designs",[]);if(!Array.isArray(DS))DS=[];
const DKEY="designs:v1",TKEY="designs:tpl:v1",LKEY="designs:look:v1";let saveT=0,loaded=false;
let TPL=[],LK=[],lkSel="",undo=null;   // my templates, my looks, the look picked in the list, and the last look applied (so it can be undone)
const kvT={};
const saveKV=(key,get)=>{clearTimeout(kvT[key]);kvT[key]=setTimeout(async()=>{if(!loaded)return;try{await X.idb().put(key,JSON.stringify(get()));}catch(e){toast("That could not be saved: "+(e&&e.message||e)+".",6000);}},250);};
const save=()=>{clearTimeout(saveT);saveT=setTimeout(async()=>{if(!loaded)return;   // never write before the saved designs have been read
  try{await X.idb().put(DKEY,JSON.stringify(DS));try{localStorage.removeItem("smx:designs");}catch{}}
  catch(e){toast("The designs could not be saved: "+(e&&e.message||e)+". Use smaller pictures or free some space.",6000);}},250);};
setTimeout(async()=>{try{const raw=await X.idb().get(DKEY);if(raw){const v=JSON.parse(raw);if(Array.isArray(v)){DS=v;refresh();if(dlg&&dlg.open){cur=DS[0]||null;sel=null;ui();props();}}}}catch{}
  for(const [k,set] of [[TKEY,v=>{TPL=v;}],[LKEY,v=>{LK=v;}]]){try{const r=await X.idb().get(k);if(r){const v=JSON.parse(r);if(Array.isArray(v))set(v.filter(x=>x&&typeof x==="object"));}}catch{}}
  loaded=true;if(DS.length)save();if(dlg&&dlg.open)props();},0);   // after the app has finished starting, when its database is ready
const byId=id=>DS.find(d=>d.id===id);
const rt=new Map(),rtPv=new Map();   // on/off and fade clock for the program and for Preview
const R=(m,id)=>{let r=m.get(id);if(!r){r={on:false,t:-1e9};m.set(id,r);}return r;};
const IMG=new Map();
function img(src){if(!src)return null;let e=IMG.get(src);if(!e){e={im:new Image(),ok:false};e.im.onload=()=>{e.ok=true;};e.im.src=src;IMG.set(src,e);}return e.ok?e.im:null;}

/* ---------- templates ---------- */
const T=(o)=>Object.assign({id:uid()},o);
const TEMPLATES={
  lower:{name:"Lower third",items:()=>[
    T({type:"box",x:60,y:520,w:760,h:130,fill:"#0b1220",op:92,r:14,stroke:"#f2b134",sw:0}),
    T({type:"box",x:60,y:520,w:12,h:130,fill:"#f2b134",op:100,r:6,stroke:"",sw:0}),
    T({type:"text",x:92,y:530,w:700,h:60,text:"Pastor Name",bind:"minister",font:"cond",size:46,bold:true,italic:false,color:"#ffffff",align:"left",shadow:false}),
    T({type:"text",x:92,y:590,w:700,h:50,text:"Guest minister",bind:"",font:"barlow",size:28,bold:false,italic:false,color:"#f2b134",align:"left",shadow:false})]},
  verse:{name:"Scripture panel",items:()=>[
    T({type:"box",x:90,y:440,w:1100,h:210,fill:"#0a1630",op:90,r:18,stroke:"#f2b134",sw:3}),
    T({type:"text",x:130,y:455,w:1020,h:120,text:"",bind:"verseText",font:"serif",size:38,bold:false,italic:false,color:"#ffffff",align:"center",shadow:false}),
    T({type:"text",x:130,y:585,w:1020,h:50,text:"",bind:"verseRef",font:"cond",size:34,bold:true,italic:false,color:"#f2b134",align:"center",shadow:false})]},
  song:{name:"Song title",items:()=>[
    T({type:"box",x:40,y:40,w:560,h:96,fill:"#0b1220",op:85,r:48,stroke:"",sw:0}),
    T({type:"text",x:80,y:50,w:500,h:76,text:"",bind:"song",font:"cond",size:44,bold:true,italic:false,color:"#ffffff",align:"left",shadow:false})]},
  clock:{name:"Clock and timer",items:()=>[
    T({type:"box",x:960,y:40,w:280,h:120,fill:"#0b1220",op:85,r:14,stroke:"#f2b134",sw:0}),
    T({type:"text",x:970,y:46,w:260,h:50,text:"",bind:"clock",font:"cond",size:36,bold:false,italic:false,color:"#cfd8e8",align:"center",shadow:false}),
    T({type:"text",x:970,y:92,w:260,h:60,text:"",bind:"timer",font:"black",size:52,bold:false,italic:false,color:"#f2b134",align:"center",shadow:false})]},
  blank:{name:"Blank",items:()=>[]}};

/* ---------- drawing ---------- */
function bindText(it,D,sample){if(!it.bind)return it.text||"";const v=D[it.bind];return v||(sample?SAMPLE[it.bind]:"");}
function wrapLines(ctx,text,maxW){const out=[];for(const para of String(text).split(/\n/)){const ws=para.split(/\s+/).filter(Boolean);if(!ws.length){out.push("");continue;}let l="";for(const w of ws){const t=l?l+" "+w:w;if(ctx.measureText(t).width>maxW&&l){out.push(l);l=w;}else l=t;}out.push(l);}return out;}
function drawItem(ctx,it,k,D,sample){
  const x=it.x*k,y=it.y*k,w=it.w*k,h=it.h*k;
  if(it.type==="box"){
    ctx.save();ctx.globalAlpha*=Math.max(0,Math.min(1,(it.op==null?100:it.op)/100));
    ctx.beginPath();const r=Math.min(it.r||0,Math.min(w,h)/2)*k;
    if(it.shape==="ellipse")ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2);else if(ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);
    if(it.fill){ctx.fillStyle=it.fill;ctx.fill();}
    if(it.stroke&&it.sw>0){ctx.strokeStyle=it.stroke;ctx.lineWidth=it.sw*k;ctx.stroke();}
    ctx.restore();return;}
  if(it.type==="img"){const im=img(it.src);if(!im)return;ctx.save();ctx.globalAlpha*=Math.max(0,Math.min(1,(it.op==null?100:it.op)/100));
    const iw=im.naturalWidth||1,ih=im.naturalHeight||1,fit=it.fit||"contain";
    if(fit==="stretch")ctx.drawImage(im,x,y,w,h);
    else{const s=fit==="cover"?Math.max(w/iw,h/ih):Math.min(w/iw,h/ih),dw=iw*s,dh=ih*s;if(fit==="cover"){ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();}ctx.drawImage(im,x+(w-dw)/2,y+(h-dh)/2,dw,dh);}
    if(it.dim>0){ctx.globalAlpha=Math.max(0,Math.min(1,it.dim/100));ctx.fillStyle="#000";ctx.fillRect(x,y,w,h);}   // darkens the picture so text on it stays readable
    ctx.restore();return;}
  if(it.type==="text"){
    const txt=bindText(it,D,sample);if(!txt)return;
    let size=(it.size||40)*k;const fam=(FONTS[it.font]||FONTS.barlow)[1];
    const setF=()=>{ctx.font=`${it.italic?"italic ":""}${it.bold?"700":"500"} ${size}px ${fam}`;};
    ctx.save();ctx.textBaseline="top";setF();let lines=wrapLines(ctx,txt,w);
    while(lines.length*size*1.18>h&&size>10*k){size*=.93;setF();lines=wrapLines(ctx,txt,w);}   // shrink to fit its box
    const lh=size*1.18,total=lines.length*lh;let yy=y+Math.max(0,(h-total)/2);
    ctx.fillStyle=it.color||"#fff";ctx.textAlign=it.align||"left";
    if(it.shadow){ctx.shadowColor="rgba(0,0,0,.75)";ctx.shadowBlur=size*.18;ctx.shadowOffsetY=size*.05;}
    const tx=it.align==="center"?x+w/2:it.align==="right"?x+w:x;
    for(const l of lines){ctx.fillText(l,tx,yy);yy+=lh;}
    ctx.restore();}
}
function drawDesign(ctx,W,H,d,u,D,sample){
  const k=W/W0,an=d.anim||"fade",e=u<1?(1-Math.pow(1-u,3)):1;   // ease out
  ctx.save();let a=1;
  if(an==="fade")a=u;
  else if(an==="up"){a=u;ctx.translate(0,(1-e)*70*k);}
  else if(an==="left"){a=u;ctx.translate(-(1-e)*180*k,0);}
  else if(an==="zoom"){a=u;const s=.9+.1*e;ctx.translate(W/2,H/2);ctx.scale(s,s);ctx.translate(-W/2,-H/2);}
  ctx.globalAlpha*=Math.max(0,Math.min(1,a));
  for(const it of d.items)drawItem(ctx,it,k,D,sample);
  ctx.restore();
}
function visOf(d,r,n){const dur=Math.max(80,d.dur||450),p=Math.min(1,(n-r.t)/dur),an=d.anim||"fade";if(an==="none")return r.on?1:0;return r.on?p:1-p;}
/* the app calls this after the graphics: pv=true draws what is waiting on Preview */
function draw(ctx,W,H,pv,PV){
  if(!DS.length)return;const n=now(),m=pv?rtPv:rt;let D=null;
  for(const d of DS){const r=R(m,d.id);
    if(pv){const want=PV.has("dz_"+d.id);if(r.on!==want){r.on=want;r.t=n;}}
    else if(r.on&&d.auto>0&&n-r.t>d.auto*1000+Math.max(80,d.dur||450)){r.on=false;r.t=n;refresh();}
    const u=visOf(d,r,n);if(u<=0)continue;if(!D)D=data();drawDesign(ctx,W,H,d,u,D,false);}
}
function needsPv(PV){if(!DS.length)return false;const n=now();for(const d of DS){const r=R(rtPv,d.id);if(PV.has("dz_"+d.id)||r.on||n-r.t<(d.dur||450)+100)return true;}return false;}
const data=()=>{try{return X.data();}catch{return {};}};
function toggle(id){const d=byId(id);if(!d)return;const r=R(rt,id);if(X.pvGate("dz_"+id,r.on))return;r.on=!r.on;r.t=now();refresh();}
function showNow(id){const r=R(rt,id);if(!r.on){r.on=true;r.t=now();refresh();}}
function isOn(id){return !!R(rt,id).on;}
function fadeAll(){let any=false;for(const r of rt.values())if(r.on){r.on=false;r.t=now();any=true;}if(any)refresh();return any;}
function list(){return DS.map(d=>({id:d.id,name:d.name||"Design",on:isOn(d.id)}));}
const refresh=()=>{try{X.refresh();}catch{}};
const nameOf=id=>{const d=byId(id);return d?d.name||"Design":"Design";};
const anyOn=()=>[...rt.values()].some(r=>r.on);

/* ---------- my templates and my looks ---------- */
const STYLE_KEYS={text:["font","size","color","bold","italic","shadow","align"],box:["fill","op","r","stroke","sw","shape"],img:["op"]};
const clone=o=>JSON.parse(JSON.stringify(o));
function lookOf(d){const o={anim:d.anim||"fade",dur:d.dur||450,auto:d.auto||0,text:[],box:[],img:[]};
  for(const it of d.items){const ks=STYLE_KEYS[it.type];if(!ks)continue;const v={};for(const k of ks)if(it[k]!==undefined)v[k]=it[k];o[it.type].push(v);}return o;}
/* the nth text of the design gets the nth saved text style (and the same for boxes and pictures); when the design has more of a kind than the look, the last saved one is reused */
function applyLook(d,L){const before={items:JSON.stringify(d.items),anim:d.anim,dur:d.dur,auto:d.auto},n={text:0,box:0,img:0};
  for(const it of d.items){const arr=L[it.type];if(!arr||!arr.length)continue;const v=arr[Math.min(n[it.type]++,arr.length-1)];for(const k of STYLE_KEYS[it.type])if(k in v)it[k]=v[k];}
  d.anim=L.anim||d.anim;d.dur=L.dur||d.dur;d.auto=L.auto==null?d.auto:L.auto;return {id:d.id,...before};}
function putByName(list,o){const i=list.findIndex(x=>String(x.name).toLowerCase()===o.name.toLowerCase());if(i>=0){o.id=list[i].id;list[i]=o;return true;}list.push(o);return false;}
function askName(title,def,ok){
  const m=document.createElement("dialog");m.style.cssText="width:min(380px,calc(100vw - 32px));padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--fg)";
  m.innerHTML='<div class="ph" style="margin-bottom:8px"></div><input class="inp" id="anIn" maxlength="40" style="width:100%" spellcheck="false"><div class="line" style="justify-content:flex-end;margin-top:10px;gap:6px"><button class="btn" id="anX" type="button">Cancel</button><button class="btn primary" id="anOk" type="button">Save</button></div>';
  m.querySelector(".ph").textContent=title;const i=m.querySelector("#anIn");i.value=def||"";document.body.appendChild(m);
  const go=()=>{const v=i.value.trim();if(!v){i.focus();return;}m.close();ok(v);};
  m.querySelector("#anOk").onclick=go;m.querySelector("#anX").onclick=()=>m.close();i.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();go();}};
  m.addEventListener("close",()=>m.remove());m.addEventListener("click",e=>{if(e.target===m)m.close();});m.showModal();i.focus();i.select();}
function saveTemplate(name){const t={id:uid(),name,anim:cur.anim||"fade",dur:cur.dur||450,auto:cur.auto||0,items:clone(cur.items)};const over=putByName(TPL,t);saveKV(TKEY,()=>TPL);
  toast((over?"Updated my template “":"Saved my template “")+name+"”. It is in New design, under My templates.",4500);}
function saveLook(name){const L=Object.assign({id:uid(),name},lookOf(cur));putByName(LK,L);lkSel=LK.find(x=>x.name.toLowerCase()===name.toLowerCase()).id;saveKV(LKEY,()=>LK);
  toast("Saved the look “"+name+"”. Apply it to any design from the Design panel.",4500);props();}

/* ---------- the editor ---------- */
let dlg=null,cv=null,cx=null,sel=null,cur=null,drag=null,raf=0;
let SNAP=store.get("dsgSnap",true)!==false,GRID=!!store.get("dsgGrid",false),guides=[];const STEP=20;   // grid step on the 1280 × 720 canvas
function css(){if(document.getElementById("dsgCss"))return;const s=document.createElement("style");s.id="dsgCss";s.textContent=`
#dlgDsg{width:min(1240px,calc(100vw - 24px));height:min(820px,calc(100vh - 24px));padding:0;border:1px solid var(--line);border-radius:12px;background:var(--panel);color:var(--fg)}
#dlgDsg[open]{display:flex;flex-direction:column}
#dlgDsg .dh{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--line);flex-wrap:wrap}
#dlgDsg .dh b{font:700 15px var(--cond);letter-spacing:.06em;text-transform:uppercase;color:var(--gold)}
#dlgDsg .dbody{display:grid;grid-template-columns:200px minmax(0,1fr) 270px;gap:10px;padding:10px;flex:1;min-height:0}
#dlgDsg .dl,#dlgDsg .dp{overflow:auto;display:flex;flex-direction:column;gap:6px}
#dlgDsg .dli{display:flex;gap:4px;align-items:center}
#dlgDsg .dli .btn{flex:1;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#dlgDsg .dli .btn[aria-pressed="true"]{border-color:var(--gold);color:var(--gold)}
#dlgDsg .dc{display:flex;flex-direction:column;gap:8px;min-width:0}
#dlgDsg .cvw{position:relative;background:repeating-conic-gradient(#1a2230 0 25%,#141a24 0 50%) 0 0/24px 24px;border:1px solid var(--line);border-radius:8px;overflow:hidden;aspect-ratio:16/9;width:100%}
#dlgDsg canvas{width:100%;height:100%;display:block;touch-action:none}
#dlgDsg .pg{display:grid;grid-template-columns:70px 1fr;gap:4px 8px;align-items:center;font-size:12.5px}
#dlgDsg .pg label{color:var(--muted)}#dlgDsg .pg .inp{width:100%;min-width:0}
#dlgDsg .pg4{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}
#dlgDsg .pg4 .inp{width:100%;min-width:0;padding:4px}
#dlgDsg h4{margin:6px 0 2px;font:700 12px var(--cond);letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
#dlgDsg .tb{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
@media (max-width:900px){#dlgDsg .dbody{grid-template-columns:1fr}}`;document.head.appendChild(s);}
function build(){
  if(dlg)return;css();dlg=document.createElement("dialog");dlg.id="dlgDsg";
  dlg.innerHTML=`<div class="dh"><b>Overlay designer</b><span class="hint" id="dsgHint">Drag to move. Drag the corner to resize. Pink lines show when items line up (hold Alt to move freely).</span><span style="flex:1"></span><button class="btn sm" id="dsgClose" type="button">Close ✕</button></div>
<div class="dbody"><div class="dl"><button class="btn primary" id="dsgNew" type="button">＋ New design</button><div id="dsgList" class="dl"></div></div>
<div class="dc"><div class="tb"><button class="btn sm" data-add="text" type="button">＋ Text</button><button class="btn sm" data-add="box" type="button">＋ Box</button><button class="btn sm" data-add="img" type="button">＋ Picture</button><span style="width:10px"></span><button class="btn sm" id="dsgSnap" type="button" aria-pressed="true" title="Items line up with each other, the edges and the centre of the screen while you drag. Hold Alt to move freely.">Snap</button><button class="btn sm" id="dsgGrid" type="button" aria-pressed="false" title="Show a grid and move items in even steps">Grid</button><span style="width:10px"></span><button class="btn sm" id="dsgFwd" type="button" title="Bring forward">▲ Forward</button><button class="btn sm" id="dsgBack" type="button" title="Send backward">▼ Back</button><button class="btn sm" id="dsgDup" type="button">Duplicate</button><button class="btn sm red" id="dsgDel" type="button">Delete</button><span style="flex:1"></span><button class="btn sm" id="dsgShow" type="button" aria-pressed="false">Show on program</button></div>
<div class="cvw"><canvas id="dsgCv" width="1280" height="720"></canvas></div><div class="hint" id="dsgMsg"></div><input type="file" id="dsgFile" accept="image/*" hidden></div>
<div class="dp" id="dsgProps"></div></div>`;
  document.body.appendChild(dlg);cv=$("#dsgCv");cx=cv.getContext("2d");
  dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close();});
  dlg.addEventListener("close",()=>{cancelAnimationFrame(raf);raf=0;});
  $("#dsgClose").onclick=()=>dlg.close();
  $("#dsgNew").onclick=newMenu;
  dlg.querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>addItem(b.dataset.add));
  $("#dsgFwd").onclick=()=>moveZ(1);$("#dsgBack").onclick=()=>moveZ(-1);
  const sw=(id,key,get,set)=>{const b=$(id),show=()=>{b.setAttribute("aria-pressed",String(get()));b.textContent=(get()?"✓ ":"")+key;};b.onclick=()=>{set(!get());show();};show();};
  sw("#dsgSnap","Snap",()=>SNAP,v=>{SNAP=v;store.set("dsgSnap",v);});sw("#dsgGrid","Grid",()=>GRID,v=>{GRID=v;store.set("dsgGrid",v);});
  $("#dsgDup").onclick=()=>{const it=curItem();if(!it)return;const c=JSON.parse(JSON.stringify(it));c.id=uid();c.x+=20;c.y+=20;cur.items.push(c);sel=c.id;changed();props();};
  $("#dsgDel").onclick=()=>{if(!cur||!sel)return;cur.items=cur.items.filter(i=>i.id!==sel);sel=null;changed();props();};
  $("#dsgShow").onclick=()=>{if(!cur)return;toggle(cur.id);ui();};
  $("#dsgFile").onchange=async e=>{const f=e.target.files&&e.target.files[0];e.target.value="";const bg=picBg;picBg=false;if(!f||!cur)return;
    try{const it=curItem(),swap=it&&it.type==="img"&&!it.src,src=await shrink(f,(swap?it.bg:bg)?1920:640);
      if(swap)it.src=src;
      else if(bg){const old=cur.items.find(i=>i.bg);if(old){old.src=src;sel=old.id;}else{const n={id:uid(),type:"img",bg:true,x:0,y:0,w:W0,h:H0,src,op:100,fit:"cover",dim:0};cur.items.unshift(n);sel=n.id;}}
      else{cur.items.push({id:uid(),type:"img",x:540,y:260,w:200,h:200,src,op:100});sel=cur.items[cur.items.length-1].id;}
      changed();props();}catch{toast("That picture could not be read.",3000);}};
  cv.addEventListener("pointerdown",down);cv.addEventListener("pointermove",move);cv.addEventListener("pointerup",up);cv.addEventListener("pointercancel",up);
  window.addEventListener("keydown",e=>{if(!dlg.open||!e.target||!e.target.closest||e.target.closest("input,textarea,select"))return;if((e.key==="Delete"||e.key==="Backspace")&&sel){e.preventDefault();$("#dsgDel").click();}
    const it=curItem();if(it&&!it.bg&&e.key.startsWith("Arrow")){e.preventDefault();const s=e.shiftKey?10:1;if(e.key==="ArrowLeft")it.x-=s;if(e.key==="ArrowRight")it.x+=s;if(e.key==="ArrowUp")it.y-=s;if(e.key==="ArrowDown")it.y+=s;changed();props();}},true);
}
/* small pictures are kept at 640 px at most; backgrounds at 1920 px. A picture with no see-through parts is stored as JPEG, which is far smaller. */
function shrink(file,max){max=max||640;return new Promise((res,rej)=>{const u=URL.createObjectURL(file),i=new Image();i.onload=()=>{const m=Math.min(1,max/Math.max(i.naturalWidth,i.naturalHeight)),c=document.createElement("canvas");c.width=Math.max(1,Math.round(i.naturalWidth*m));c.height=Math.max(1,Math.round(i.naturalHeight*m));const g=c.getContext("2d");g.drawImage(i,0,0,c.width,c.height);URL.revokeObjectURL(u);
  let clear=false;try{if(/png|webp|gif|svg/i.test(file.type)){const d=g.getImageData(0,0,c.width,c.height).data,st=Math.max(4,(d.length>>12)&~3);for(let k=3;k<d.length;k+=st)if(d[k]<250){clear=true;break;}}}catch{clear=true;}
  res(clear?c.toDataURL("image/png"):c.toDataURL("image/jpeg",max>640?.88:.92));};i.onerror=()=>{URL.revokeObjectURL(u);rej();};i.src=u;});}
const curItem=()=>cur&&cur.items.find(i=>i.id===sel)||null;
function changed(){undo=null;save();refresh();}
function open(id){build();if(id)cur=byId(id);if(!cur)cur=DS[0]||null;sel=null;if(!dlg.open)dlg.showModal();ui();props();if(!raf)raf=requestAnimationFrame(loop);}
function ui(){
  const L=$("#dsgList");L.innerHTML="";
  if(!DS.length){const h=document.createElement("div");h.className="hint";h.textContent="No designs yet. Press New design and pick a starting point.";L.appendChild(h);}
  DS.forEach(d=>{const row=document.createElement("div");row.className="dli";const b=document.createElement("button");b.className="btn sm";b.type="button";b.textContent=(isOn(d.id)?"● ":"")+(d.name||"Design");b.setAttribute("aria-pressed",String(cur&&cur.id===d.id));b.onclick=()=>{cur=d;sel=null;ui();props();};row.appendChild(b);L.appendChild(row);});
  $("#dsgShow").setAttribute("aria-pressed",String(!!cur&&isOn(cur.id)));$("#dsgShow").textContent=cur&&isOn(cur.id)?"Hide from program":"Show on program";
}
function newMenu(){
  const m=document.createElement("dialog");m.style.cssText="width:min(360px,calc(100vw - 32px));padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--fg)";
  m.innerHTML='<div class="ph" style="margin-bottom:8px">Start from</div><div style="display:flex;flex-direction:column;gap:6px" id="tpl"></div><div class="line" style="justify-content:flex-end;margin-top:10px"><button class="btn" id="tplX" type="button">Cancel</button></div>';
  document.body.appendChild(m);
  Object.entries(TEMPLATES).forEach(([k,t])=>{const b=document.createElement("button");b.className="btn";b.type="button";b.textContent=t.name;b.onclick=()=>{const d={id:uid(),name:t.name,anim:"up",dur:500,auto:0,items:t.items()};DS.push(d);cur=d;sel=null;save();refresh();m.close();ui();props();};m.querySelector("#tpl").appendChild(b);});
  const box=m.querySelector("#tpl"),hd=document.createElement("div");hd.className="ph";hd.style.cssText="margin:10px 0 2px";hd.textContent="My templates";box.appendChild(hd);
  if(!TPL.length){const h=document.createElement("div");h.className="hint";h.textContent="Templates you save appear here. Open a design and press “Save as my template”.";box.appendChild(h);}
  TPL.forEach(t=>{const row=document.createElement("div");row.style.cssText="display:flex;gap:4px";
    const b=document.createElement("button");b.className="btn";b.type="button";b.style.cssText="flex:1;text-align:left";b.textContent=t.name;
    b.onclick=()=>{const d={id:uid(),name:t.name,anim:t.anim||"up",dur:t.dur||500,auto:t.auto||0,items:clone(t.items||[]).map(i=>({...i,id:uid()}))};DS.push(d);cur=d;sel=null;save();refresh();m.close();ui();props();};
    const x=document.createElement("button");x.className="btn sm red";x.type="button";x.textContent="✕";x.title="Delete this template";x.setAttribute("aria-label","Delete the template "+t.name);
    x.onclick=()=>{if(x.dataset.a!=="1"){x.dataset.a="1";x.textContent="Sure?";setTimeout(()=>{x.dataset.a="";x.textContent="✕";},3000);return;}TPL=TPL.filter(y=>y!==t);saveKV(TKEY,()=>TPL);row.remove();};
    row.append(b,x);box.appendChild(row);});
  m.querySelector("#tplX").onclick=()=>m.close();m.addEventListener("close",()=>m.remove());m.addEventListener("click",e=>{if(e.target===m)m.close();});m.showModal();
}
function addItem(type){
  if(!cur){toast("Make a design first (New design).",2500);return;}
  if(type==="img"){picMenu();return;}
  const it=type==="text"?{id:uid(),type:"text",x:300,y:300,w:680,h:80,text:"Your text",bind:"",font:"barlow",size:48,bold:true,italic:false,color:"#ffffff",align:"center",shadow:true}
    :{id:uid(),type:"box",x:300,y:280,w:680,h:140,fill:"#0b1220",op:90,r:14,stroke:"#f2b134",sw:0,shape:"rect"};
  cur.items.push(it);sel=it.id;changed();props();
}
/* ＋ Picture asks which kind: a small picture (logo, badge) is shrunk to keep designs light; a background keeps its full size and sits behind everything */
let picBg=false;
function picMenu(){
  const m=document.createElement("dialog");m.style.cssText="width:min(340px,calc(100vw - 32px));padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--fg)";
  m.innerHTML='<div class="ph" style="margin-bottom:8px">Add a picture</div><div style="display:flex;flex-direction:column;gap:6px"><button class="btn" id="pmS" type="button" style="text-align:left">Small picture (logo, badge)</button><button class="btn" id="pmB" type="button" style="text-align:left">Full-screen background</button></div><div class="hint" style="margin-top:8px">A background keeps its full size, fills the screen and sits behind everything.</div><div class="line" style="justify-content:flex-end;margin-top:10px"><button class="btn" id="pmX" type="button">Cancel</button></div>';
  document.body.appendChild(m);const go=bg=>{picBg=bg;m.close();$("#dsgFile").click();};
  m.querySelector("#pmS").onclick=()=>go(false);m.querySelector("#pmB").onclick=()=>go(true);m.querySelector("#pmX").onclick=()=>m.close();
  m.addEventListener("close",()=>m.remove());m.addEventListener("click",e=>{if(e.target===m)m.close();});m.showModal();
}
function moveZ(d){const it=curItem();if(!it)return;const a=cur.items,i=a.indexOf(it),j=i+d;if(j<0||j>=a.length)return;a.splice(i,1);a.splice(j,0,it);changed();}
/* the properties panel */
function field(label,el){const l=document.createElement("label");l.textContent=label;return [l,el];}
function inp(type,val,fn,extra){const e=document.createElement("input");e.className="inp";e.type=type;if(extra)Object.assign(e,extra);e.value=val==null?"":val;e.oninput=()=>fn(type==="number"?+e.value:e.value);return e;}
function selEl(opts,val,fn){const e=document.createElement("select");e.className="inp";Object.entries(opts).forEach(([k,v])=>{const o=document.createElement("option");o.value=k;o.textContent=Array.isArray(v)?v[0]:v;e.appendChild(o);});e.value=val==null?"":val;e.onchange=()=>fn(e.value);return e;}
function props(){
  const P=$("#dsgProps");P.innerHTML="";if(!cur){ $("#dsgMsg").textContent="";return;}
  const grid=(rows)=>{const g=document.createElement("div");g.className="pg";rows.forEach(([a,b])=>{g.append(...field(a,b));});return g;};
  const h=t=>{const e=document.createElement("h4");e.textContent=t;return e;};
  P.append(h("Design"),grid([
    ["Name",inp("text",cur.name,v=>{cur.name=v;changed();ui();})],
    ["Comes in",selEl(ANIMS,cur.anim||"fade",v=>{cur.anim=v;changed();})],
    ["Speed (ms)",inp("number",cur.dur||450,v=>{cur.dur=Math.max(100,Math.min(3000,v||450));changed();},{min:100,max:3000,step:50})],
    ["Hide after (s)",inp("number",cur.auto||0,v=>{cur.auto=Math.max(0,v||0);changed();},{min:0,max:600,title:"0 keeps it on until you hide it"})]]));
  const sv=document.createElement("div");sv.className="tb";sv.style.marginTop="4px";
  const mk=(t,tip,fn)=>{const b=document.createElement("button");b.className="btn sm";b.type="button";b.textContent=t;b.title=tip;b.onclick=fn;return b;};
  sv.append(mk("Save as my template","Keep this whole design (shapes, text, pictures, positions) as a starting point for new designs",()=>askName("Save this design as my template",cur.name,saveTemplate)),
    mk("Save this look","Keep only the colours, fonts, sizes and animation, to put on other designs",()=>askName("Save this look",cur.name,saveLook)));
  P.append(sv,h("My looks"));
  if(!LK.length){const t=document.createElement("div");t.className="hint";t.textContent="No saved looks yet. Style a design, then press “Save this look”.";P.append(t);}
  else{const o={};LK.forEach(x=>{o[x.id]=x.name;});if(!LK.some(x=>x.id===lkSel))lkSel=LK[0].id;
    const row=document.createElement("div");row.className="tb";const pick=selEl(o,lkSel,v=>{lkSel=v;});pick.style.flex="1";pick.style.minWidth="0";
    const ap=mk("Apply","Put this look on the current design. Text and positions stay as they are.",()=>{const L=LK.find(x=>x.id===lkSel);if(!L)return;const u=applyLook(cur,L);changed();undo=u;props();toast("Applied the look “"+L.name+"”.",3000);});
    const dl=mk("✕","Delete this saved look",()=>{if(dl.dataset.a!=="1"){dl.dataset.a="1";dl.textContent="Sure?";setTimeout(()=>{dl.dataset.a="";dl.textContent="✕";},3000);return;}LK=LK.filter(x=>x.id!==lkSel);lkSel="";saveKV(LKEY,()=>LK);props();});dl.classList.add("red");
    row.append(pick,ap,dl);P.append(row);
    const hint=document.createElement("div");hint.className="hint";hint.textContent="The look goes to items by kind and order: the first text gets the first saved text style, and so on.";P.append(hint);}
  if(undo&&undo.id===cur.id)P.append(mk("Undo that look","Put the design back as it was before the look",()=>{cur.items=JSON.parse(undo.items);cur.anim=undo.anim;cur.dur=undo.dur;cur.auto=undo.auto;sel=null;changed();props();}));
  const del=document.createElement("button");del.className="btn sm red";del.type="button";del.textContent="Delete this design";del.style.marginTop="4px";
  del.onclick=()=>{if(del.dataset.a!=="1"){del.dataset.a="1";del.textContent="Sure? Click again";setTimeout(()=>{del.dataset.a="";del.textContent="Delete this design";},3000);return;}DS=DS.filter(d=>d!==cur);rt.delete(cur.id);cur=DS[0]||null;sel=null;save();refresh();ui();props();};
  const it=curItem();
  if(!it){const t=document.createElement("div");t.className="hint";t.textContent="Click an item on the canvas to change it, or add one with the buttons above.";P.append(t,del);return;}
  if(!it.bg)P.append(h("Position"));
  const g4=document.createElement("div");g4.className="pg4";[["x","X"],["y","Y"],["w","W"],["h","H"]].forEach(([k,l])=>{const c=document.createElement("div");c.append(Object.assign(document.createElement("div"),{textContent:l,className:"hint"}),inp("number",Math.round(it[k]),v=>{it[k]=v||0;changed();}));g4.appendChild(c);});if(!it.bg)P.append(g4);
  if(it.type==="text"){P.append(h("Text"),grid([
    ["Shows",selEl(BINDS,it.bind||"",v=>{it.bind=v;changed();props();})],
    ...(it.bind?[]:[["Text",Object.assign(document.createElement("textarea"),{className:"inp",rows:3,value:it.text||"",oninput(){it.text=this.value;changed();}})]]),
    ["Font",selEl(FONTS,it.font||"barlow",v=>{it.font=v;changed();})],
    ["Size",inp("number",it.size||40,v=>{it.size=Math.max(8,v||40);changed();},{min:8,max:300})],
    ["Colour",inp("color",it.color||"#ffffff",v=>{it.color=v;changed();})],
    ["Align",selEl({left:"Left",center:"Centre",right:"Right"},it.align||"left",v=>{it.align=v;changed();})]]));
    const row=document.createElement("div");row.className="tb";[["bold","Bold"],["italic","Italic"],["shadow","Shadow"]].forEach(([k,l])=>{const b=document.createElement("button");b.className="btn sm";b.type="button";b.textContent=l;b.setAttribute("aria-pressed",String(!!it[k]));b.onclick=()=>{it[k]=!it[k];b.setAttribute("aria-pressed",String(!!it[k]));changed();};row.appendChild(b);});P.append(row);
    if(it.bind){const t=document.createElement("div");t.className="hint";t.textContent="This text follows what is live. The canvas shows an example. Long text shrinks to fit its box.";P.append(t);}}
  if(it.type==="box")P.append(h("Box"),grid([
    ["Shape",selEl({rect:"Rectangle",ellipse:"Ellipse"},it.shape||"rect",v=>{it.shape=v;changed();})],
    ["Fill",inp("color",it.fill||"#0b1220",v=>{it.fill=v;changed();})],
    ["Opacity %",inp("number",it.op==null?100:it.op,v=>{it.op=Math.max(0,Math.min(100,v));changed();},{min:0,max:100})],
    ["Corners",inp("number",it.r||0,v=>{it.r=Math.max(0,v||0);changed();},{min:0,max:300})],
    ["Outline",inp("color",it.stroke||"#f2b134",v=>{it.stroke=v;changed();})],
    ["Outline px",inp("number",it.sw||0,v=>{it.sw=Math.max(0,v||0);changed();},{min:0,max:40})]]));
  if(it.type==="img"){P.append(h(it.bg?"Background picture":"Picture"),grid([
    ["Fit",selEl({cover:"Fill (crops the edges)",contain:"Fit inside",stretch:"Stretch"},it.fit||"contain",v=>{it.fit=v;changed();})],
    ["Dim %",inp("range",it.dim||0,v=>{it.dim=Math.max(0,Math.min(80,+v||0));changed();},{min:0,max:80,step:1,title:"Darkens the picture so text on it stays readable"})],
    ["Opacity %",inp("number",it.op==null?100:it.op,v=>{it.op=Math.max(0,Math.min(100,v));changed();},{min:0,max:100})]]));
    if(it.bg){const t=document.createElement("div");t.className="hint";t.textContent="A background fills the screen, stays behind everything and is kept at full size. It doesn't move when you drag.";P.append(t);}
    const b=document.createElement("button");b.className="btn sm";b.type="button";b.textContent="Change picture";b.onclick=()=>{it.src="";$("#dsgFile").click();};P.append(b);}
  P.append(del);
}
/* canvas interaction */
function pos(e){const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width*W0,y:(e.clientY-r.top)/r.height*H0,s:W0/r.width};}
function hit(p){if(!cur)return null;for(let i=cur.items.length-1;i>=0;i--){const t=cur.items[i];if(p.x>=t.x&&p.x<=t.x+t.w&&p.y>=t.y&&p.y<=t.y+t.h)return t;}return null;}
/* Lines an item can line up with: the edges and centre of the screen, and the edges and centres of the other items (not the background) */
function snapLines(it){const xs=[0,W0/2,W0],ys=[0,H0/2,H0];for(const o of cur.items){if(o===it||o.bg)continue;xs.push(o.x,o.x+o.w);ys.push(o.y,o.y+o.h);if(o.w>=60)xs.push(o.x+o.w/2);if(o.h>=60)ys.push(o.y+o.h/2);}/* thin items give edges only, or the lines crowd together */return {xs,ys};}
function nearest(v,list,thr){let best=null,d=thr;for(const l of list){const k=Math.abs(v-l);if(k<=d){d=k;best=l;}}return best;}
const gridR=v=>Math.round(v/STEP)*STEP;
function down(e){const p=pos(e);if(!cur)return;const s=curItem(),hs=16*p.s;
  if(s&&!s.bg&&p.x>=s.x+s.w-hs&&p.x<=s.x+s.w+hs&&p.y>=s.y+s.h-hs&&p.y<=s.y+s.h+hs){drag={m:"size",it:s,p,o:{w:s.w,h:s.h}};}
  else{const t=hit(p);sel=t?t.id:null;if(t&&!t.bg)drag={m:"move",it:t,p,o:{x:t.x,y:t.y}};props();}   // a background can be selected but stays in place
  try{cv.setPointerCapture(e.pointerId);}catch{}}
function move(e){if(!drag)return;const p=pos(e),dx=p.x-drag.p.x,dy=p.y-drag.p.y,it=drag.it;
  guides=[];const free=e.altKey,thr=7*p.s,L=SNAP&&!free?snapLines(it):null;
  if(drag.m==="move"){let x=Math.round(drag.o.x+dx),y=Math.round(drag.o.y+dy);
    if(GRID&&!free){x=gridR(x);y=gridR(y);}
    if(L){let bx=null,by=null;   // the closest of left / centre / right (and top / middle / bottom) wins
      for(const [off] of [[0],[it.w/2],[it.w]]){const l=nearest(x+off,L.xs,thr);if(l!=null&&(bx==null||Math.abs(x+off-l)<Math.abs(x+bx.off-bx.l)))bx={off,l};}
      for(const [off] of [[0],[it.h/2],[it.h]]){const l=nearest(y+off,L.ys,thr);if(l!=null&&(by==null||Math.abs(y+off-l)<Math.abs(y+by.off-by.l)))by={off,l};}
      if(bx){x=Math.round(bx.l-bx.off);guides.push({v:bx.l});}if(by){y=Math.round(by.l-by.off);guides.push({h:by.l});}}
    it.x=x;it.y=y;}
  else{let w=Math.max(10,Math.round(drag.o.w+dx)),hh=Math.max(10,Math.round(drag.o.h+dy));
    if(GRID&&!free){w=Math.max(STEP,gridR(it.x+w)-it.x);hh=Math.max(STEP,gridR(it.y+hh)-it.y);}
    if(L){const lx=nearest(it.x+w,L.xs,thr),ly=nearest(it.y+hh,L.ys,thr);if(lx!=null&&lx-it.x>=10){w=Math.round(lx-it.x);guides.push({v:lx});}if(ly!=null&&ly-it.y>=10){hh=Math.round(ly-it.y);guides.push({h:ly});}}
    it.w=w;it.h=hh;}
  save();}
function up(){guides=[];if(drag){drag=null;changed();props();}}
function loop(){
  if(!dlg||!dlg.open){raf=0;return;}
  cx.clearRect(0,0,W0,H0);
  if(cur){const D=Object.assign({},SAMPLE,pickLive(data()));drawDesign(cx,W0,H0,cur,1,D,true);
    if(GRID){cx.save();cx.lineWidth=1;for(let x=STEP;x<W0;x+=STEP){cx.strokeStyle=x%100===0?"rgba(255,255,255,.2)":"rgba(255,255,255,.07)";cx.beginPath();cx.moveTo(x+.5,0);cx.lineTo(x+.5,H0);cx.stroke();}
      for(let y=STEP;y<H0;y+=STEP){cx.strokeStyle=y%100===0?"rgba(255,255,255,.2)":"rgba(255,255,255,.07)";cx.beginPath();cx.moveTo(0,y+.5);cx.lineTo(W0,y+.5);cx.stroke();}cx.restore();}
    if(guides.length){cx.save();cx.strokeStyle="#ff4fd8";cx.lineWidth=2;for(const g of guides){cx.beginPath();if(g.v!=null){cx.moveTo(g.v,0);cx.lineTo(g.v,H0);}else{cx.moveTo(0,g.h);cx.lineTo(W0,g.h);}cx.stroke();}cx.restore();}
    const s=curItem();if(s){cx.save();cx.strokeStyle="#4ea1ff";cx.lineWidth=2;cx.setLineDash([8,5]);cx.strokeRect(s.x,s.y,s.w,s.h);cx.setLineDash([]);cx.fillStyle="#4ea1ff";cx.fillRect(s.x+s.w-8,s.y+s.h-8,16,16);cx.restore();}
    cx.save();cx.strokeStyle="rgba(255,255,255,.12)";cx.setLineDash([4,6]);cx.strokeRect(W0*.05,H0*.05,W0*.9,H0*.9);cx.restore();}   // title-safe area
  $("#dsgMsg").textContent=cur?"1280 × 720 canvas. The dotted frame is the safe area for TVs.":"";
  const sb=$("#dsgShow");if(sb&&cur){const on=isOn(cur.id);if(sb.getAttribute("aria-pressed")!==String(on))ui();}
  raf=requestAnimationFrame(loop);
}
const pickLive=D=>{const o={};for(const k in D)if(D[k])o[k]=D[k];return o;};
$("#btnFadeAll")&&$("#btnFadeAll").addEventListener("click",()=>{fadeAll();});
return {draw,needsPv,toggle,showNow,isOn,fadeAll,list,open,nameOf,anyOn};
};
