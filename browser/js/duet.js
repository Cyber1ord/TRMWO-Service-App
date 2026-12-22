/* Revival Studio: GoStream Duet pairing. The helper holds the network link to the Duet; this follows the Duet's cameras,
 * drives it from TRMWO's own buttons, and maps any Duet button to a TRMWO action.
 * Loaded before the app. The app calls TRMWO_duet() once and hands over the few things the Duet link shares with it. */
window.TRMWO_duet=function(X){
const $=X.$,store=X.store,byId=(...a)=>X.byId(...a),clearLive=(...a)=>X.clearLive(...a),cutTo=(...a)=>X.cutTo(...a),presetHide=(...a)=>X.presetHide(...a),presetToggle=(...a)=>X.presetToggle(...a),addSlideInput=(...a)=>X.addSlideInput(...a),showQuote=(...a)=>X.showQuote(...a),rmConnect=(...a)=>X.rmConnect(...a),rmSend=(...a)=>X.rmSend(...a),setPreview=(...a)=>X.setPreview(...a),setTxt=(...a)=>X.setTxt(...a),toast=(...a)=>X.toast(...a);
/* ---------- GoStream Duet, direct: the helper holds the TCP link, this follows and drives it ---------- */
const GSX=Object.assign({on:false,host:"",port:19010,follow:true,drive:true,map:[1,2,3,4],take:[false,false,false,false]},store.get("gs",{}));GSX.take=Array.isArray(GSX.take)?GSX.take.slice(0,4):[false,false,false,false];while(GSX.take.length<4)GSX.take.push(false);GSX.takeUntil=0;
GSX.st={ok:false,pgm:null,pvw:null,err:"",model:""};GSX.lastPgm=null;GSX.lastPvw=null;GSX.seen=false;
function gsSave(){store.set("gs",{on:GSX.on,host:GSX.host,port:GSX.port,follow:GSX.follow,drive:GSX.drive,map:GSX.map,take:GSX.take,btn:GSX.btn});}
function gsPush(){rmSend({type:"gs",on:GSX.on,host:GSX.host,port:GSX.port});rmSend({type:"gs-raw",on:!!($("#gsRawOn")&&$("#gsRawOn").checked)});}
function gsInPos(id){return X.inputs().findIndex(i=>i.id===id)+1;}            // TRMWO input number (1 = first)
function gsToTr(n){const p=GSX.map[n-1];return p?X.inputs()[p-1]?.id??null:null;}  // Duet input -> TRMWO input id
function gsToDuet(id){const p=gsInPos(id);if(!p)return null;const k=GSX.map.indexOf(p);return k<0?null:k+1;}
function gsRender(){
  const on=$("#gsOn");if(!on)return;on.checked=GSX.on;$("#gsBody").hidden=!GSX.on;$("#gsFollow").checked=GSX.follow;$("#gsDrive").checked=GSX.drive;
  if($("#gsHost")!==document.activeElement)$("#gsHost").value=GSX.host;if($("#gsPort")!==document.activeElement)$("#gsPort").value=GSX.port;
  const st=GSX.st,ws=X.RM.ws&&X.RM.ws.readyState===1;
  setTxt($("#gsStat"),!GSX.on?"":!ws?"Starting the helper link…":st.ok?`Connected to the Duet${st.model?" ("+st.model+")":""} · program: input ${st.pgm??"?"} · preview: input ${st.pvw??"?"}`:st.err||(GSX.host?"Connecting to "+GSX.host+"…":"Type the Duet's address."));
  gsRenderBtns();gsRenderLog();
  const box=$("#gsMap");const sig=X.inputs().map(i=>i.name).join("|")+GSX.map.join(",")+GSX.take.join(",");if(box.dataset.sig===sig)return;box.dataset.sig=sig;box.innerHTML="";
  for(let k=0;k<4;k++){const lab=document.createElement("label");lab.className="field";lab.innerHTML=`<span>Duet input ${k+1}</span><select class="inp"><option value="0">Not used</option>${X.inputs().map((x,n)=>`<option value="${n+1}">TRMWO ${n+1}: ${x.name.replace(/[<&]/g,"")}</option>`).join("")}</select>`;
    const sel=lab.querySelector("select");sel.value=String(GSX.map[k]||0);sel.onchange=()=>{GSX.map[k]=+sel.value;gsSave();};
    const tk=document.createElement("label");tk.className="check";tk.style.cssText="font-size:12px;margin-top:2px";tk.title="When you press this input's preview button on the Duet, TRMWO goes straight to it on its program, and the Duet's own program switches too.";
    const cb=document.createElement("input");cb.type="checkbox";cb.checked=!!GSX.take[k];cb.onchange=()=>{GSX.take[k]=cb.checked;gsSave();};tk.append(cb," Its preview button goes straight to program");lab.appendChild(tk);box.appendChild(lab);}
}
/* Duet buttons -> TRMWO actions */
GSX.btn=Array.isArray(GSX.btn)?GSX.btn:[];GSX.log=[];GSX.learn=false;GSX.upAt=0;
const GS_NOISY=/level|meter|volume|vu|bitrate|temp|time|fps|rate|signal|cpu|clock|ping|bandwidth|net|heart/i;
function gsEvKey(id,v){return v.length===1&&(v[0]===0||v[0]===1)?id:id+JSON.stringify(v);}
function gsEvName(id,v){const w=id.replace(/([A-Z])/g," $1").toLowerCase().replace(/^./,c=>c.toUpperCase());return v.length===1&&(v[0]===0||v[0]===1)?w+" (on or off)":w+" "+v.join(", ");}
function gsActions(){const out=[["","Choose what it does…"]];
  let g="";for(const a of X.KEY_ACTIONS()){out.push(["act:"+a[0],a[2]+": "+a[1]]);}
  out.push(["preset:frame","Presets: Camera frame (giving) on / off"],["preset:hide","Presets: hide the Camera frame"]);
  for(const k of X.SD_LIST())out.push(["slide:"+k[0]||k.id,"Slides: put “"+(k[1]||k.name||k[0])+"” on Preview"]);
  X.inputs().forEach((x,n)=>{out.push(["take:"+n,"Take "+x.name+" to program"]);out.push(["pvw:"+n,"Put "+x.name+" on Preview"]);});
  X.QT.list().forEach((q,n)=>out.push(["quote:"+q.id,"Quote: show “"+q.text.slice(0,40)+"…”"]));
  out.push(["quoteHide","Quote: hide the quote"]);return out;}
function gsRun(a){try{
  const [t,v]=[a.split(":")[0],a.slice(a.indexOf(":")+1)];
  if(t==="act"){const x=X.KEY_ACTIONS().find(y=>y[0]===v);if(x)x[4]();}
  else if(t==="preset"){if(v==="hide")presetHide();else presetToggle(v);}
  else if(t==="slide"){const si=addSlideInput(v);if(si)setPreview(si.id);}
  else if(t==="take"){const i=X.inputs()[+v];if(i)cutTo(i.id);}
  else if(t==="pvw"){const i=X.inputs()[+v];if(i)setPreview(i.id);}
  else if(t==="quote"){const q=X.QT.list().find(y=>y.id===v);if(q)showQuote(q);}
  else if(a==="quoteHide")clearLive();
}catch(e){console.warn(e);}}
function gsEv(m){
  if(m.raw){const l=$("#gsRaw");if(l){const ln=new Date().toLocaleTimeString()+"  "+m.id+"  "+JSON.stringify(m.value);GSX.rawLog=(GSX.rawLog||[]);GSX.rawLog.push(ln);if(GSX.rawLog.length>150)GSX.rawLog.shift();l.value=GSX.rawLog.join("\n");l.scrollTop=l.scrollHeight;}return;}
  const v=Array.isArray(m.value)?m.value:[];if(!GSX.on||Date.now()-GSX.upAt<3000)return;   // ignore the burst of state the Duet sends right after connecting
  const key=gsEvKey(m.id,v);
  GSX.log=GSX.log.filter(x=>x.key!==key);GSX.log.unshift({key,name:gsEvName(m.id,v),at:Date.now()});GSX.log.length=Math.min(GSX.log.length,14);
  if(GSX.learn&&!GS_NOISY.test(m.id)){GSX.learn=false;if(!GSX.btn.some(b=>b.k===key)){GSX.btn.push({k:key,name:gsEvName(m.id,v),a:""});gsSave();toast("Duet button learned. Now choose what it does.",2600);}gsRender();return;}
  // a push button sends "on" and then "off" a moment later: only the press runs the action, not the release
  GSX.onAt=GSX.onAt||{};const sw=v.length===1&&(v[0]===0||v[0]===1);if(sw&&v[0]===1)GSX.onAt[m.id]=Date.now();
  if(sw&&v[0]===0&&Date.now()-(GSX.onAt[m.id]||0)<700)return;
  for(const b of GSX.btn)if(b.a&&b.k===key){gsRun(b.a);toast("Duet: "+b.name,1200);}
  gsRenderLog();
}
function gsRenderLog(){const l=$("#gsLog");if(l)l.textContent=GSX.log.length?GSX.log.map(x=>x.name).join("\n"):"Nothing yet. Press a button on the Duet.";}
function gsRenderBtns(){const box=$("#gsBtns");if(!box)return;const acts=gsActions(),sig=GSX.btn.map(b=>b.k+b.a).join("|")+acts.length+GSX.learn;if(box.dataset.sig===sig)return;box.dataset.sig=sig;box.innerHTML="";
  $("#gsLearn").textContent=GSX.learn?"Press a button on the Duet… (cancel)":"Learn a Duet button";$("#gsLearnTxt").textContent="";
  GSX.btn.forEach((b,n)=>{const r=document.createElement("div");r.className="line";r.innerHTML='<span style="flex:0 0 38%"></span><select class="inp" style="flex:1"></select><button class="btn sm" type="button" data-a="t">Test</button><button class="btn sm" type="button" data-a="x" aria-label="Remove">✕</button>';
    r.firstChild.textContent=b.name;const sel=r.querySelector("select");for(const [v,l] of acts){const o=document.createElement("option");o.value=v;o.textContent=l;sel.appendChild(o);}if(![...sel.options].some(o=>o.value===b.a))b.a="";sel.value=b.a;
    sel.onchange=()=>{b.a=sel.value;gsSave();};r.querySelector('[data-a="t"]').onclick=()=>{if(b.a)gsRun(b.a);};r.querySelector('[data-a="x"]').onclick=()=>{GSX.btn.splice(n,1);gsSave();gsRender();};box.appendChild(r);});}
$("#gsRawOn").onchange=e=>{GSX.rawLog=[];$("#gsRaw").value="";rmSend({type:"gs-raw",on:e.target.checked});};
$("#gsRawClear").onclick=()=>{GSX.rawLog=[];$("#gsRaw").value="";};
$("#gsRawCopy").onclick=async()=>{const v=$("#gsRaw").value;try{await navigator.clipboard.writeText(v);toast("Copied.",1500);}catch{$("#gsRaw").select();}};
$("#gsLearn").onclick=()=>{GSX.learn=!GSX.learn;gsRender();};
function gsMsg(m){if(m.ok&&!GSX.st.ok)GSX.upAt=Date.now();GSX.st={ok:!!m.ok,pgm:m.pgm,pvw:m.pvw,err:m.err||"",model:m.model||""};
  if(GSX.follow&&GSX.st.ok){
    if(GSX.seen&&m.pgm!=null&&m.pgm!==GSX.lastPgm&&Date.now()>GSX.takeUntil){const id=gsToTr(m.pgm);if(id!=null&&id!==X.programId()&&byId(id)){cutTo(id);toast("Duet: program → "+byId(id).name,1500);}}
    if(GSX.seen&&m.pvw!=null&&m.pvw!==GSX.lastPvw&&Date.now()>GSX.takeUntil){const id=gsToTr(m.pvw);
      if(id!=null&&GSX.take[m.pvw-1]&&byId(id)){GSX.takeUntil=Date.now()+1500;if(id!==X.programId()){GSX.echo=true;cutTo(id);toast("Duet preview button → program: "+byId(id).name,1500);}}   // the Duet's own program switches too (the drive link below sends it)
      else if(id!=null&&id!==X.previewId()&&byId(id))setPreview(id);}
    if(GSX.echo)GSX.echo=false;else{GSX.snapP=X.programId();GSX.snapV=X.previewId();}}   // after a "preview button goes to program" the change is left for the drive link to send back to the Duet
  if(GSX.st.ok&&m.pgm!=null&&m.pvw!=null)GSX.seen=true;if(!GSX.st.ok)GSX.seen=false;
  GSX.lastPgm=m.pgm;GSX.lastPvw=m.pvw;gsRender();}
setInterval(()=>{   // TRMWO -> Duet: any change of program or preview made here (cut, auto, take, keys, phone remote)
  if(GSX.snapP===undefined){GSX.snapP=X.programId();GSX.snapV=X.previewId();}
  if(!(GSX.on&&GSX.drive&&GSX.st.ok)){GSX.snapP=X.programId();GSX.snapV=X.previewId();return;}
  if(X.programId()!==GSX.snapP){const n=gsToDuet(X.programId());GSX.snapP=X.programId();if(n&&n!==GSX.st.pgm)rmSend({type:"gs-do",act:"pgm",arg:n});}
  if(X.previewId()!==GSX.snapV){const n=gsToDuet(X.previewId());GSX.snapV=X.previewId();if(n&&n!==GSX.st.pvw)rmSend({type:"gs-do",act:"pvw",arg:n});}
},120);
function gsStart(){gsRender();if(GSX.on){if(!(X.RM.ws&&X.RM.ws.readyState===1))rmConnect();else gsPush();}}
$("#gsOn").onchange=e=>{GSX.on=e.target.checked;gsSave();if(!GSX.on)GSX.st={ok:false,pgm:null,pvw:null,err:"",model:""};gsStart();rmSend({type:"gs",on:GSX.on,host:GSX.host,port:GSX.port});};
$("#gsHost").onchange=()=>{GSX.host=$("#gsHost").value.trim();gsSave();gsPush();};$("#gsPort").onchange=()=>{GSX.port=+$("#gsPort").value||19010;gsSave();gsPush();};
$("#gsFollow").onchange=e=>{GSX.follow=e.target.checked;gsSave();};$("#gsDrive").onchange=e=>{GSX.drive=e.target.checked;gsSave();};
$("#gsCut").onclick=()=>rmSend({type:"gs-do",act:"cut"});$("#gsAuto").onclick=()=>rmSend({type:"gs-do",act:"auto"});
setInterval(()=>{try{if(!$("#drawer").hidden)gsRender();}catch{}},1500);
return {GSX,gsEv,gsMsg,gsPush};
};
