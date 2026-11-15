/* Revival Studio: Preacher's Notes
 * Loaded before the app (see index.html). The app calls TRMWO_pnotes() once and hands over what this part borrows from the rest of the app.
 * The preacher's notes are split into sentences. A sentence goes to air as the Topic lower third (so Preview first is respected), a verse
 * reference in a sentence can be put on screen as the verse, and a Stage view (own window, for a pulpit screen) shows the preacher the
 * current and next sentences, the clock, the elapsed time and short messages from the operator.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_pnotes=function(X){
const store=X.store,$=X.$,$$=(...a)=>X.$$(...a),toast=(...a)=>X.toast(...a);
const PN=Object.assign({title:"",speaker:"",label:"",text:"",cur:-1,plan:45,t0:0,sent:[],msg:"",msgAt:0,stage:false},store.get("pnotes",null)||{});
PN.sent=Array.isArray(PN.sent)?PN.sent:[];
const keep=()=>{clearTimeout(keep.t);keep.t=setTimeout(()=>{try{store.set("pnotes",PN);}catch{}},300);};
const ABBR=/(?:^|\s)(?:Mr|Mrs|Ms|Dr|St|Rev|Pst|Pr|vs|etc|No|Vol|Ch|Rom|Gen|Ex|Lev|Num|Deut|Josh|Judg|Sam|Kgs|Chr|Neh|Esth|Ps|Prov|Eccl|Isa|Jer|Lam|Ezek|Dan|Hos|Obad|Mic|Nah|Hab|Zeph|Hag|Zech|Mal|Matt|Mk|Lk|Jn|Cor|Gal|Eph|Phil|Col|Thess|Tim|Tit|Philem|Heb|Jas|Pet|Rev)\.$/;
/* the notes text -> a list of items: {x:"sentence"} or {h:true,x:"heading"} (a line starting with # is a heading, not sent to air) */
function parse(text){
  const out=[];
  for(let line of String(text||"").replace(/\r/g,"").split("\n")){
    line=line.replace(/\s+/g," ").trim();if(!line)continue;
    const hd=/^#{1,4}\s*(.+)$/.exec(line);if(hd){out.push({h:true,x:hd[1]});continue;}
    line=line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/,"");
    let cur="";
    for(const w of line.split(" ")){
      cur=cur?cur+" "+w:w;
      if(/[.?!]["”’')\]]*$/.test(w)&&!ABBR.test(cur)&&!/\d:\d+\.$/.test(w)&&cur.length>=3){out.push({x:cur});cur="";}
    }
    if(cur.trim())out.push({x:cur.trim()});
  }
  return out;
}
let items=parse(PN.text);
const refOf=x=>{try{const r=X.detectRefs(x,{final:true});return r&&r.length?r[0]:null;}catch{return null;}};
const setVal=(sel,v)=>{const el=$(sel);if(el&&el.value!==v){el.value=v;el.dispatchEvent(new Event("input",{bubbles:true}));}};
const onAirIdx=()=>{const t=($("#tpText")||{}).value;return X.OV().tp.on?items.findIndex(it=>!it.h&&it.x===t):-1;};
const sentIdx=()=>{const s=new Set(PN.sent.map(z=>z.x));return items.map(it=>!it.h&&s.has(it.x));};

function air(i){
  const it=items[i];if(!it||it.h)return;
  setVal("#tpLabel",PN.label||PN.speaker||$("#tpLabel").value||"Today's message");setVal("#tpText",it.x);
  X.pvReal(()=>{if(!X.OV().tp.on)X.toggleOv("tp");});
  if(!PN.sent.length||PN.sent[PN.sent.length-1].x!==it.x)PN.sent.push({x:it.x,t:Date.now()});
  if(!PN.t0)PN.t0=Date.now();
  PN.cur=i;keep();draw();
}
function preview(i){
  const it=items[i];if(!it||it.h)return;
  if(!X.pvMode()){toast("Preview first is off, so this would go straight to air. Press Send to air, or switch Preview first on.",3500);return;}
  if(X.OV().tp.on){toast("A sentence is on air now. Press Send to air to replace it.",3000);return;}
  setVal("#tpLabel",PN.label||PN.speaker||$("#tpLabel").value||"Today's message");setVal("#tpText",it.x);
  X.toggleOv("tp");PN.cur=i;keep();draw();toast("On Preview. Press Take to send it to air.",2200);
}
function hide(){if(X.OV().tp.on)X.pvReal(()=>X.toggleOv("tp"));draw();}
function verse(i){
  const it=items[i],r=it&&refOf(it.x);if(!r){toast("No verse reference found in that sentence.",2200);return;}
  X.showRef(r);
}
function step(d){
  let i=PN.cur;do{i+=d;}while(i>=0&&i<items.length&&items[i].h);
  if(i<0||i>=items.length)return;PN.cur=i;keep();draw();
}
const nextAfter=i=>{let k=i+1;while(k<items.length&&items[k].h)k++;return k<items.length?k:-1;};

/* ---------- the window (not modal: the operator keeps using the app) ---------- */
function row(i){
  const it=items[i],el=document.createElement("div");
  if(it.h){el.className="pnh";el.textContent=it.x;return el;}
  const ref=refOf(it.x);
  el.className="pnr";el.dataset.i=i;
  el.innerHTML='<i class="pnn"></i><span class="pnx"></span><span class="pnb"><button class="btn sm" data-a="pv" type="button" title="Put it on Preview">Preview</button>'+(ref?'<button class="btn sm" data-a="vs" type="button" title="Put the verse itself on screen">Verse</button>':'')+'<button class="btn sm primary" data-a="go" type="button" title="Send it to air as the lower third">Send</button></span>';
  el.querySelector(".pnn").textContent=String(i+1);
  const tx=el.querySelector(".pnx");tx.textContent=it.x;
  if(ref){const m=it.x.match(/(?:[1-3]\s?)?[A-Z][a-z]+(?:\s+of\s+[A-Z][a-z]+)?\s+\d{1,3}(?::\d{1,3}(?:\s?[-–]\s?\d{1,3})?)?/);if(m){const k=it.x.indexOf(m[0]);if(k>=0){tx.textContent="";tx.append(it.x.slice(0,k));const s=document.createElement("b");s.className="pnref";s.textContent=m[0];tx.append(s,it.x.slice(k+m[0].length));}}}
  el.onclick=e=>{const b=e.target.closest("button");if(b){const a=b.dataset.a;if(a==="go")air(i);else if(a==="pv")preview(i);else if(a==="vs")verse(i);return;}PN.cur=i;keep();draw();};
  el.ondblclick=e=>{if(!e.target.closest("button"))air(i);};
  return el;
}
let lastSig="";
function draw(force){
  const dlg=$("#dlgPn");
  if(dlg&&dlg.open){
    const list=$("#pnList"),edit=!$("#pnEdit").hidden,on=onAirIdx(),sent=sentIdx(),sig=JSON.stringify([items.map(i=>i.x),PN.cur,on,sent,X.pvMode(),edit]);
    if(force||sig!==lastSig){
      lastSig=sig;list.hidden=edit;
      if(!edit){list.innerHTML="";
        if(!items.length)list.innerHTML='<div class="hint" style="padding:10px">No notes yet. Press <b>Edit notes</b>, type or paste the sermon notes (one thought per line, or normal paragraphs), then press <b>Done</b>. A line starting with # is a heading.</div>';
        items.forEach((it,i)=>{const r=row(i);if(!it.h){if(i===on)r.classList.add("on");else if(sent[i])r.classList.add("done");if(i===PN.cur)r.classList.add("cur");}list.appendChild(r);});
        const c=list.querySelector(".pnr.cur");if(c&&force!==false)c.scrollIntoView({block:"nearest"});}
    }
    $("#pnTimer").textContent=timerText();
    $("#pnStat").textContent=items.filter(i=>!i.h).length+" sentences · "+PN.sent.length+" sent to air"+(X.pvMode()?" · Preview first is ON":" · Preview first is off");
  }
  stageDraw();
}
const two=n=>String(n).padStart(2,"0");
function timerText(){if(!PN.t0)return "Not started";const s=Math.max(0,((Date.now()-PN.t0)/1000)|0);return two(s/3600|0)+":"+two((s/60|0)%60)+":"+two(s%60)+(PN.plan?" of "+PN.plan+" min":"");}
function open(){
  const d=$("#dlgPn");
  $("#pnTitle").value=PN.title;$("#pnSpeaker").value=PN.speaker;$("#pnLabel").value=PN.label;$("#pnPlan").value=PN.plan||"";$("#pnText").value=PN.text;
  $("#pnEdit").hidden=true;$("#pnEditBtn").textContent="Edit notes";
  if(!d.open){if(!d.style.left){d.style.position="fixed";d.style.right="18px";d.style.top="64px";d.style.left="auto";d.style.margin="0";}d.show();}
  draw(true);
}
function edit(on){
  if(on){$("#pnText").value=PN.text;$("#pnEdit").hidden=false;$("#pnList").hidden=true;$("#pnEditBtn").textContent="Done";$("#pnText").focus();}
  else{PN.text=$("#pnText").value;items=parse(PN.text);if(PN.cur>=items.length)PN.cur=-1;$("#pnEdit").hidden=true;$("#pnEditBtn").textContent="Edit notes";keep();draw(true);}
}
$("#btnPn").onclick=open;
$("#pnEditBtn").onclick=()=>edit(!$("#pnEdit").hidden?false:true);
$("#pnTitle").oninput=e=>{PN.title=e.target.value;keep();};
$("#pnSpeaker").oninput=e=>{PN.speaker=e.target.value;keep();};
$("#pnLabel").oninput=e=>{PN.label=e.target.value;keep();};
$("#pnPlan").oninput=e=>{PN.plan=Math.max(0,Math.min(300,+e.target.value||0));keep();};
$("#pnNext").onclick=()=>{const k=PN.cur<0?nextAfter(-1):nextAfter(PN.cur);if(k<0){toast("That was the last sentence.",1800);return;}PN.cur=k;keep();draw(true);};
$("#pnPrev").onclick=()=>{step(-1);draw(true);};
$("#pnSend").onclick=()=>{if(PN.cur<0){const k=nextAfter(-1);if(k<0)return;PN.cur=k;}air(PN.cur);const k=nextAfter(PN.cur);if(k>=0){PN.cur=k;keep();}draw(true);};
$("#pnHide").onclick=hide;
$("#pnStart").onclick=()=>{PN.t0=PN.t0?0:Date.now();keep();draw();};
$("#pnNew").onclick=()=>{if(PN.text||PN.sent.length){if(!confirm("Start a new sermon? The notes and the list of sentences sent to air are cleared. (Sermon Notes already made are kept.)"))return;}
  Object.assign(PN,{title:"",speaker:PN.speaker,text:"",cur:-1,t0:0,sent:[],msg:"",msgAt:0});items=[];$("#pnTitle").value="";$("#pnText").value="";keep();draw(true);};
$("#pnMsgGo").onclick=()=>{msg($("#pnMsg").value);$("#pnMsg").value="";};
$("#pnMsg").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();$("#pnMsgGo").click();}});
$$("#dlgPn [data-pnmsg]").forEach(b=>b.onclick=()=>msg(b.dataset.pnmsg));
function msg(t){PN.msg=String(t||"").trim().slice(0,120);PN.msgAt=Date.now();keep();stageDraw();}
$("#pnStageBtn").onclick=()=>stagePop();
// keyboard: while the window has focus, Down/Up choose the sentence, Enter sends it
$("#dlgPn").addEventListener("keydown",e=>{
  if(e.target.closest&&e.target.closest("input,textarea,select"))return;
  if(e.key==="ArrowDown"){e.preventDefault();$("#pnNext").click();}
  else if(e.key==="ArrowUp"){e.preventDefault();step(-1);draw(true);}
  else if(e.key==="Enter"&&PN.cur>=0){e.preventDefault();air(PN.cur);}
});
/* paste / import a notes file: .txt and .md as they are, .docx read here (a Word file is a zip with word/document.xml) */
async function inflate(u8){const ds=new DecompressionStream("deflate-raw"),w=ds.writable.getWriter();w.write(u8);w.close();return new Uint8Array(await new Response(ds.readable).arrayBuffer());}
async function docxText(buf){
  const u=new Uint8Array(buf),dv=new DataView(buf);let e=-1;
  for(let i=u.length-22;i>=Math.max(0,u.length-70000);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break;}
  if(e<0)throw new Error("not a Word file");
  let n=dv.getUint16(e+10,true),p=dv.getUint32(e+16,true);
  for(;n>0;n--){
    if(dv.getUint32(p,true)!==0x02014b50)break;
    const m=dv.getUint16(p+10,true),cs=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true);
    const name=new TextDecoder().decode(u.subarray(p+46,p+46+nl));
    if(name==="word/document.xml"){
      const lnl=dv.getUint16(lo+26,true),lxl=dv.getUint16(lo+28,true),ds=lo+30+lnl+lxl,raw=u.subarray(ds,ds+cs);
      const xml=new TextDecoder().decode(m===0?raw:await inflate(raw));
      return xml.replace(/<w:p[ >][^]*?<\/w:p>/g,pp=>{const t=pp.replace(/<w:tab\/>/g," ").replace(/<w:br\/>/g,"\n").replace(/<(?!\/?w:t[ >])[^>]*>/g,"").replace(/<[^>]+>/g,"");return t+"\n";})
        .replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,"&").replace(/\n{3,}/g,"\n\n").trim();
    }
    p+=46+nl+xl+cl;
  }
  throw new Error("no text found in the Word file");
}
$("#pnImport").onclick=()=>$("#pnFile").click();
$("#pnFile").onchange=async e=>{
  const f=e.target.files&&e.target.files[0];e.target.value="";if(!f)return;
  try{
    const t=/\.docx$/i.test(f.name)?await docxText(await f.arrayBuffer()):await f.text();
    if(!t.trim()){toast("That file has no text.",2500);return;}
    PN.text=t;items=parse(t);PN.cur=-1;if(!PN.title)PN.title=f.name.replace(/\.[^.]+$/,"");$("#pnTitle").value=PN.title;$("#pnText").value=t;keep();
    $("#pnEdit").hidden=true;$("#pnEditBtn").textContent="Edit notes";draw(true);toast("Notes imported: "+items.filter(i=>!i.h).length+" sentences.",2800);
  }catch(err){toast("Couldn't read that file: "+(err.message||err)+". Only .txt, .md and .docx work. Or paste the text under Edit notes.",5000);}
};

/* ---------- Stage view: its own window for a pulpit screen. Never goes to air. ---------- */
const ST={w:null};
const STAGE_HTML='<!doctype html><html><head><meta charset="utf-8"><title>Stage view: Preacher\'s Notes</title><style>'+
 '*{box-sizing:border-box}html,body{margin:0;height:100%;background:#000;color:#fff;font-family:system-ui,"Segoe UI",Roboto,sans-serif}'+
 '#w{display:flex;flex-direction:column;height:100%;padding:2.2vh 3vw}#top{display:flex;justify-content:space-between;align-items:baseline;color:#9fb0c8;font-weight:700;font-size:3.4vh}#top b{color:#f2b134;font-size:4.2vh}'+
 '#cur{flex:1;display:flex;align-items:center;font-weight:800;line-height:1.18;font-size:7.4vh;padding:2vh 0;overflow:hidden}#nx{border-top:2px solid #243049;padding-top:1.6vh;color:#aab6ca;font-size:3.6vh;line-height:1.3}#nx div{margin:.6vh 0}#nx div:first-child{color:#e8edf5}'+
 '#msg{display:none;background:#f2b134;color:#1a1200;font-weight:800;font-size:6vh;padding:1.4vh 2vw;border-radius:1.2vh;margin-bottom:1.4vh;text-align:center}#msg.on{display:block}'+
 '#ttl{color:#7f8da6;font-size:2.6vh;margin-top:1vh}#fs{position:fixed;right:10px;bottom:8px;background:#ffffff18;color:#cdd8ea;border:1px solid #ffffff30;border-radius:8px;padding:5px 10px;font:600 13px system-ui;cursor:pointer;opacity:.55}'+
 '.red{color:#ff5a5f!important}</style></head><body><div id="w"><div id="top"><span id="clk"></span><span>Elapsed <b id="el"></b></span><span id="left"></span></div><div id="msg"></div><div id="cur"></div><div id="nx"></div><div id="ttl"></div></div><button id="fs" type="button">Full screen</button>'+
 '<script>document.getElementById("fs").onclick=function(){var d=document.documentElement;if(document.fullscreenElement)document.exitFullscreen();else if(d.requestFullscreen)d.requestFullscreen();};<\/script></body></html>';
function stagePop(){
  let w=null;try{w=window.open("","trmwo-pnotes","width=1000,height=640");}catch{}
  if(!w){toast("The Stage view window was blocked. Allow pop-ups for this app, then try again.",5000);return;}
  try{if(!w.document.getElementById("cur")){w.document.open();w.document.write(STAGE_HTML);w.document.close();}}catch{toast("Couldn't open the Stage view here.",3000);return;}
  ST.w=w;PN.stage=true;keep();stageDraw();toast("Stage view is open: drag it to the pulpit screen and press Full screen.",4500);
}
function stageDraw(){
  const w=ST.w;if(!w)return;let d;try{if(w.closed){ST.w=null;return;}d=w.document;if(!d.getElementById("cur"))return;}catch{ST.w=null;return;}
  const g=id=>d.getElementById(id);
  g("clk").textContent=new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",hour12:false});
  const s=PN.t0?Math.max(0,((Date.now()-PN.t0)/1000)|0):0;g("el").textContent=PN.t0?two(s/60|0)+":"+two(s%60):"--:--";
  const left=PN.t0&&PN.plan?PN.plan*60-s:null,l=g("left");l.textContent=left==null?"":(left>=0?two(left/60|0)+":"+two(left%60)+" left":"+"+two(-left/60|0)+":"+two(-left%60)+" over");l.className=left!=null&&left<300?"red":"";
  const i=PN.cur>=0?PN.cur:nextAfter(-1),cur=items[i];g("cur").textContent=cur&&!cur.h?cur.x:(items.length?"":"No notes yet");
  const nx=g("nx");nx.innerHTML="";let k=i,c=0;while(c<3){k=nextAfter(k);if(k<0)break;const e=d.createElement("div");e.textContent=items[k].x;nx.appendChild(e);c++;}
  const m=g("msg"),show=PN.msg&&Date.now()-PN.msgAt<25000;m.className=show?"on":"";m.textContent=show?PN.msg:"";
  g("ttl").textContent=PN.title?PN.title+(PN.speaker?" · "+PN.speaker:""):"";
}
setInterval(()=>draw(false),700);
return {PN,parse,open,air,hide,sentLog:()=>PN.sent.slice(),notes:()=>({title:PN.title,speaker:PN.speaker,text:PN.text,sent:PN.sent.slice(),t0:PN.t0}),items:()=>items};
};
