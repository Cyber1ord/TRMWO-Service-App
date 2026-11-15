/* Revival Studio: the sermon transcript
 * Loaded before the app (see index.html). The app calls TRMWO_transcript() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_transcript=function(X){
const store=X.store,listen=X.listen;
const hlAdd=(...a)=>X.hlAdd(...a),hlKey=(...a)=>X.hlKey(...a),now=(...a)=>X.now(...a),$=X.$,toast=(...a)=>X.toast(...a),helperHttp=(...a)=>X.helperHttp(...a),$$=(...a)=>X.$$(...a),folRender=(...a)=>X.folRender(...a),stopListening=(...a)=>X.stopListening(...a),startListening=(...a)=>X.startListening(...a),renderTranscript=(...a)=>X.renderTranscript(...a),handleText=(...a)=>X.handleText(...a);
/* ---------- sermon transcript: every line heard, with the time of day and the time into the recording; saved as the service goes ---------- */
const TR=store.get("trCur",null)||{};
const trNew=()=>{const d=new Date(),day=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
  const n=(store.get("trDay","")===day?store.get("trDayN",1):0)+1;store.set("trDay",day);store.set("trDayN",n);
  Object.assign(TR,{name:"Service "+day+" Transcript"+(n>1?" "+n:""),t0:Date.now(),lines:[],saved:0});TR.dirty=true;trKeep();};
const TRK={speech:"",heard:"Heard",story:"Story mentioned",verse:"On screen",minister:"Now ministering"};
let trKeepT=0;function trKeep(){clearTimeout(trKeepT);trKeepT=setTimeout(()=>{try{store.set("trCur",TR);}catch{}},500);}
function trAdd(k,x){
  x=String(x||"").trim();if(!x||store.get("trOn",true)===false)return;
  if(!TR.lines||!TR.t0||Date.now()-((TR.lines.at(-1)||{}).t||TR.t0)>6*3600e3||new Date(TR.t0).toDateString()!==new Date().toDateString())trNew();
  try{if(k==="verse")hlAdd("verse",x,72);else if(k==="speech")hlKey(x);}catch{}
  const ln={t:Date.now(),k,x};
  if(X.rec().mr&&X.rec().start)ln.r=Math.max(0,(now()-X.rec().start)/1000);
  if(X.live().state==="live"&&X.live().start)ln.s=Math.max(0,(now()-X.live().start)/1000);
  TR.lines.push(ln);TR.dirty=true;trKeep();
  if($("#dlgTr").open)trRenderSoon();
}
const hms=sec=>{sec=Math.max(0,sec|0);return [sec/3600|0,(sec/60|0)%60,sec%60].map(v=>String(v).padStart(2,"0")).join(":");};
const clock=t=>new Date(t).toLocaleTimeString([], {hour12:false});
const trRel=l=>l.r!=null?"rec "+hms(l.r):"+"+hms((l.t-TR.t0)/1000);
function trText(){
  const d=new Date(TR.t0);
  let o=`Revival Studio: sermon transcript\n${d.toLocaleDateString([], {weekday:"long",year:"numeric",month:"long",day:"numeric"})}, started ${clock(TR.t0)}\n`;
  o+=`Times: time of day | time into the recording ("rec") or since the transcript started ("+")\n\n`;
  for(const l of TR.lines)o+=`[${clock(l.t)} | ${trRel(l)}] ${l.k==="speech"?"":"## "+TRK[l.k]+": "}${l.x}\n`;
  return o;
}
// subtitles line up with the recording when it was recording; otherwise with the start of the transcript
function trCues(){
  const sp=TR.lines.filter(l=>l.k==="speech"),useRec=sp.some(l=>l.r!=null),list=useRec?sp.filter(l=>l.r!=null):sp;
  const at=l=>useRec?l.r:(l.t-TR.t0)/1000;   // a line arrives when the words have just been said
  const cues=list.map(l=>{const en=at(l)+.5,dur=Math.max(1.2,Math.min(7,l.x.split(/\s+/).length*.4));return {st:Math.max(0,en-dur),en,x:l.x};});
  for(let i=1;i<cues.length;i++){const a=cues[i-1],c=cues[i];if(c.st<a.en){if(c.en-a.en>=.8)c.st=a.en;else{c.st=Math.max(a.st+.4,c.en-.8);a.en=c.st;}}}
  return cues;
}
const tc=(sec,sep)=>{const ms=Math.round(sec*1000);return hms(ms/1000)+sep+String(ms%1000).padStart(3,"0");};
const wrap2=x=>{const w=x.split(/\s+/);if(x.length<=42)return x;const h=Math.ceil(w.length/2);return w.slice(0,h).join(" ")+"\n"+w.slice(h).join(" ");};
function trSrt(){return trCues().map((c,i)=>`${i+1}\n${tc(c.st,",")} --> ${tc(c.en,",")}\n${wrap2(c.x)}\n`).join("\n");}
function trVtt(){return "WEBVTT\n\n"+trCues().map(c=>`${tc(c.st,".")} --> ${tc(c.en,".")}\n${wrap2(c.x)}\n`).join("\n");}
// a small Word file, built here (no extra library)
function crc32(b){let c,t=crc32.t;if(!t){t=crc32.t=new Uint32Array(256);for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}}c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=t[(c^b[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
function zipStore(files){const enc=new TextEncoder(),parts=[],cd=[];let off=0;
  for(const [name,data] of files){const nb=enc.encode(name),db=typeof data==="string"?enc.encode(data):data,crc=crc32(db);
    const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint32(14,crc,true);h.setUint32(18,db.length,true);h.setUint32(22,db.length,true);h.setUint16(26,nb.length,true);
    parts.push(new Uint8Array(h.buffer),nb,db);
    const c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint32(16,crc,true);c.setUint32(20,db.length,true);c.setUint32(24,db.length,true);c.setUint16(28,nb.length,true);c.setUint32(42,off,true);
    cd.push(new Uint8Array(c.buffer),nb);off+=30+nb.length+db.length;}
  const cdl=cd.reduce((a,x)=>a+x.length,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cdl,true);e.setUint32(16,off,true);
  return new Blob([...parts,...cd,new Uint8Array(e.buffer)],{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});}
function trDocx(){
  const x=v=>String(v).replace(/[<&>"]/g,c=>({"<":"&lt;","&":"&amp;",">":"&gt;",'"':"&quot;"}[c]));
  const para=(t,o={})=>`<w:p>${o.h?`<w:pPr><w:pStyle w:val="Title"/></w:pPr>`:""}${o.tm?`<w:r><w:rPr><w:color w:val="808080"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${x(o.tm)}  </w:t></w:r>`:""}<w:r>${o.b||o.i?`<w:rPr>${o.b?"<w:b/>":""}${o.i?"<w:i/>":""}${o.c?`<w:color w:val="${o.c}"/>`:""}</w:rPr>`:""}<w:t xml:space="preserve">${x(t)}</w:t></w:r></w:p>`;
  const d=new Date(TR.t0);
  let body=para("Sermon transcript",{h:1,b:1})+para(d.toLocaleDateString([], {weekday:"long",year:"numeric",month:"long",day:"numeric"})+", started "+clock(TR.t0),{i:1});
  for(const l of TR.lines)body+=l.k==="speech"?para(l.x,{tm:clock(l.t)+" · "+trRel(l)}):para(TRK[l.k]+": "+l.x,{tm:clock(l.t)+" · "+trRel(l),b:1,c:"9A6B00"});
  const doc=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return zipStore([["[Content_Types].xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`],
    ["_rels/.rels",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ["word/document.xml",doc]]);
}
const b64=async blob=>{const u=new Uint8Array(await blob.arrayBuffer());let s="";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s);};
function trFolder(){return ($("#rcHDir")?.value||"").trim();}
// saved into the recordings folder through the built-in server; in a plain browser, into the folder chosen for recordings
async function trSave(quiet){
  if(!TR.lines||!TR.lines.length){if(!quiet)toast("Nothing in the transcript yet.");return false;}
  const files={txt:trText(),srt:trSrt(),vtt:trVtt()};if(store.get("trDocx",true))files.docx=await b64(trDocx());
  for(const base of ["",helperHttp()]){
    try{const r=await fetch(base+"/transcript",{method:"POST",headers:{"content-type":"application/json","x-trmwo":"transcript"},body:JSON.stringify({folder:trFolder(),name:TR.name,files})});
      if(r.ok){const j=await r.json();TR.dirty=false;TR.saved=Date.now();TR.where=j.folder;trKeep();trStatus();if(!quiet)toast("Transcript saved in “"+j.folder+"”.",3000);return true;}}catch{}
  }
  if(X.recDir()){try{
      if(await X.recDir().queryPermission?.({mode:"readwrite"})!=="granted"&&quiet)throw 0;
      for(const [ext,c] of Object.entries(files)){const fh=await X.recDir().getFileHandle(TR.name+"."+ext,{create:true}),w=await fh.createWritable();await w.write(ext==="docx"?trDocx():c);await w.close();}
      TR.dirty=false;TR.saved=Date.now();TR.where=X.recDir().name;trKeep();trStatus();if(!quiet)toast("Transcript saved in “"+X.recDir().name+"”.",3000);return true;}catch{}}
  trStatus(true);if(!quiet)toast("Couldn't save the file here. The transcript is kept in the app: use the Export buttons.",4500);return false;
}
setInterval(()=>{if(TR.dirty&&store.get("trAuto",true))trSave(true);},15000);
addEventListener("beforeunload",()=>{try{store.set("trCur",TR);}catch{}});
function trStatus(fail){const el=$("#trStat");if(!el)return;const n=(TR.lines||[]).length;
  el.textContent=!n?"Nothing heard yet.":fail?`${n} lines · kept in the app (no folder to save to)`:TR.saved?`${n} lines · saved ${clock(TR.saved)}${TR.where?" in “"+TR.where+"”":""}${TR.dirty?" · saving soon":""}`:`${n} lines · not saved yet`;}
function trDl(ext){
  if(!TR.lines||!TR.lines.length){toast("Nothing in the transcript yet.");return;}
  const blob=ext==="docx"?trDocx():new Blob([ext==="txt"?trText():ext==="srt"?trSrt():trVtt()],{type:"text/plain;charset=utf-8"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=TR.name+"."+ext;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},2000);
}
let trRT=0;function trRenderSoon(){if(trRT)return;trRT=requestAnimationFrame(()=>{trRT=0;trRender();});}
function trRender(){
  const box=$("#trList"),q=$("#trFind").value.trim().toLowerCase(),atEnd=box.scrollTop+box.clientHeight>=box.scrollHeight-30;
  $("#trName").textContent=TR.name||"No transcript yet";
  const rows=(TR.lines||[]).map((l,i)=>[l,i]).filter(([l])=>!q||l.x.toLowerCase().includes(q));
  box.innerHTML="";
  for(const [l,i] of rows.slice(-1500)){
    const r=document.createElement("div");r.className="trl "+l.k;
    r.innerHTML=`<span class="tm"></span><span class="tx"></span>`;r.firstChild.textContent=clock(l.t)+"  "+trRel(l);
    const tx=r.lastChild;tx.textContent=(l.k==="speech"?"":TRK[l.k]+": ")+l.x;
    if(l.k==="speech"){tx.contentEditable="plaintext-only";tx.spellcheck=true;tx.title="Click to correct this line";
      tx.onblur=()=>{const v=tx.textContent.trim();if(v!==l.x){if(v)l.x=v;else TR.lines.splice(TR.lines.indexOf(l),1);TR.dirty=true;trKeep();trStatus();if(!v)trRender();}};
      tx.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();tx.blur();}};}
    box.appendChild(r);
  }
  if(!rows.length)box.innerHTML=`<div class="hint" style="padding:10px">${q?"No line has those words.":"Start listening: everything heard is written here with the time, and saved as the service goes."}</div>`;
  if(atEnd||!q)box.scrollTop=box.scrollHeight;trStatus();
}
function openTr(){trRender();$("#trAuto").checked=store.get("trAuto",true);$("#trOn").checked=store.get("trOn",true);$("#trDocxOn").checked=store.get("trDocx",true);$("#dlgTr").showModal();const b=$("#trList");b.scrollTop=b.scrollHeight;}
$("#btnTr").onclick=openTr;
$("#trFind").addEventListener("input",()=>trRenderSoon());
$$("#dlgTr [data-ex]").forEach(b=>b.onclick=()=>trDl(b.dataset.ex));
$("#trSaveNow").onclick=()=>trSave(false);
$("#trOpen").onclick=async()=>{for(const base of ["",helperHttp()]){try{const r=await fetch(base+"/open-folder",{method:"POST",headers:{"content-type":"application/json","x-trmwo":"transcript"},body:JSON.stringify({folder:trFolder()})});if(r.ok)return;}catch{}}toast(X.recDir()?"The transcript is in your recordings folder “"+X.recDir().name+"”.":"Opening folders needs the app's built-in server. Use Export instead.",4000);};
$("#trNew").onclick=async()=>{if(TR.lines&&TR.lines.length){await trSave(true);}trNew();trRender();toast("A new transcript has started. The last one was saved.",3000);};
$("#trAuto").onchange=e=>store.set("trAuto",e.target.checked);
$("#trOn").onchange=e=>store.set("trOn",e.target.checked);
$("#trDocxOn").onchange=e=>store.set("trDocx",e.target.checked);
function clearTranscript(){listen.finals=[];listen.interim="";$("#transcript").innerHTML=listen.on?'<span class="hint">Listening…</span>':'';const tl=$("#trLineText");if(tl)tl.textContent="";try{X.FOL().p=0;folRender();}catch{}}
$("#btnClearTr").onclick=clearTranscript;
$("#btnListen").onclick=()=>listen.on?stopListening():startListening();
$("#btnSim").onclick=()=>{const t=$("#simText").value.trim();if(!t)return;listen.finals.push(t);renderTranscript();handleText(t,true);};
$("#simText").addEventListener("keydown",e=>{if(e.key==="Enter")$("#btnSim").click();if(e.key==="Escape"){e.preventDefault();e.stopPropagation();$("#btnSimClose").click();}});
$("#btnSimClose").onclick=()=>{$("#simRow").hidden=true;$("#btnSimShow").classList.remove("primary");};
return {TR,trAdd,hms,clock,trText,trSrt,trDocx,trSave,clearTranscript,zipStore,b64,trFolder};
};
