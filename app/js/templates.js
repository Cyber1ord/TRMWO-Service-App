/* TRMWO Service App: templates
 * Loaded before the app (see index.html). The app calls TRMWO_templates() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_templates=function(X){
const PERSIST=X.PERSIST,FCFG=X.FCFG,OVS_DEF=X.OVS_DEF,store=X.store,OV=X.OV,NM=X.NM,TM=X.TM,idb=X.idb,KEYL=X.KEYL,BUILTINS=X.BUILTINS;
const $=X.$,readField=(...a)=>X.readField(...a),nmHide=(...a)=>X.nmHide(...a),nmPanel=(...a)=>X.nmPanel(...a),writeField=(...a)=>X.writeField(...a),renderQueue=(...a)=>X.renderQueue(...a),setVersion=(...a)=>X.setVersion(...a),loadSong=(...a)=>X.loadSong(...a),gfxApply=(...a)=>X.gfxApply(...a),layFix=(...a)=>X.layFix(...a),renderLayList=(...a)=>X.renderLayList(...a),tmId=(...a)=>X.tmId(...a),tmSave=(...a)=>X.tmSave(...a),tmGo=(...a)=>X.tmGo(...a),fontsChanged=(...a)=>X.fontsChanged(...a),fontReady=(...a)=>X.fontReady(...a),renderFonts=(...a)=>X.renderFonts(...a),updatePtPos=(...a)=>X.updatePtPos(...a),removeInput=(...a)=>X.removeInput(...a),addInput=(...a)=>X.addInput(...a),addSlideInput=(...a)=>X.addSlideInput(...a),addTitle=(...a)=>X.addTitle(...a),addAudioFile=(...a)=>X.addAudioFile(...a),addPhotos=(...a)=>X.addPhotos(...a),addNetInput=(...a)=>X.addNetInput(...a),addVideoList=(...a)=>X.addVideoList(...a),mkVideo=(...a)=>X.mkVideo(...a),addStreamUrl=(...a)=>X.addStreamUrl(...a),mixCfg=(...a)=>X.mixCfg(...a),camAudioSet=(...a)=>X.camAudioSet(...a),renderInputs=(...a)=>X.renderInputs(...a),addAudioInput=(...a)=>X.addAudioInput(...a),setOrient=(...a)=>X.setOrient(...a),keyLayer=(...a)=>X.keyLayer(...a),saveBuiltins=(...a)=>X.saveBuiltins(...a),updateAudioRouting=(...a)=>X.updateAudioRouting(...a),renderMixerSoon=(...a)=>X.renderMixerSoon(...a),toast=(...a)=>X.toast(...a),gfxSnapshot=(...a)=>X.gfxSnapshot(...a),saveBlob=(...a)=>X.saveBlob(...a),stamp=(...a)=>X.stamp(...a);
/* ---------- templates ---------- */

const validRef=r=>r&&Number.isInteger(r.bi)&&r.bi>=0&&r.bi<66&&r.c>0&&r.vs>0;
function snapshot(){const f={};PERSIST.forEach(id=>{const el=$("#"+id);if(el)f[id]=readField(el);});return {fields:f,ministers:JSON.parse(JSON.stringify(X.NMS())),ovStyles:JSON.parse(JSON.stringify(X.OVC())),queue:X.queue().map(r=>({bi:r.bi,c:r.c,vs:r.vs,ve:r.ve})),version:X.translation(),song:X.LY().song?.id||null,timer:X.tmSections().map(s=>({name:s.name,mins:s.mins})),gfx:X.gfx().map(g=>({...g})),layout:JSON.parse(JSON.stringify(X.LAY())),fonts:JSON.parse(JSON.stringify(FCFG)),saved:Date.now()};}
function applySnapshot(s){
  if(s.ovStyles&&typeof s.ovStyles==="object"){for(const k of ["tp","pt","tk"])if(s.ovStyles[k])X.OVC()[k]={...OVS_DEF,...s.ovStyles[k],col:{...(s.ovStyles[k].col||{})}};store.set("ovStyles",X.OVC());}
  if(s.ministers&&Array.isArray(s.ministers.list)){if(OV.lt.on)nmHide();X.set_NMS({...X.NMS(),...JSON.parse(JSON.stringify(s.ministers))});X.NMS().size={n:74,r:30,s:34,...(X.NMS().size||{})};X.NMS().col=X.NMS().col||{};NM.ptr=0;store.set("ministers",X.NMS());setTimeout(nmPanel,0);}
  Object.entries(s.fields||{}).forEach(([id,v])=>{if(PERSIST.includes(id))writeField($("#"+id),v);});
  if(Array.isArray(s.queue)){X.set_queue(s.queue.filter(validRef));store.set("queue",X.queue());renderQueue();}
  if(s.version&&s.version!==X.translation())setVersion(s.version);
  if(s.song&&X.songs().some(x=>x.id===s.song))loadSong(s.song,{quiet:true});
  if(Array.isArray(s.gfx))gfxApply({cfg:s.gfx});
  if(s.layout&&typeof s.layout==="object"){X.set_LAY(JSON.parse(JSON.stringify(s.layout)));layFix();store.set("layout",X.LAY());renderLayList();}
  if(Array.isArray(s.timer)&&s.timer.length&&!TM.running){X.set_tmSections(s.timer.filter(x=>x&&x.name).map(x=>({id:tmId(),name:String(x.name),mins:Math.max(1,+x.mins||1)})));tmSave();tmGo(0,false);}
  if(s.fonts&&typeof s.fonts==="object"){for(const k of Object.keys(FCFG))delete FCFG[k];Object.assign(FCFG,s.fonts);fontsChanged();Object.values(FCFG).forEach(c=>c&&c.fam&&fontReady(c.fam,c.w,c.it));renderFonts();}
  OV.pt.idx=0;X.fitCache().clear();updatePtPos();X.opOut()();
}
function saveTemplates(){store.set("templates",X.templates());renderTpl();}
/* inputs in a template: how to make each one again. Files (videos, pictures, sound) are kept on this computer in the app's storage */
async function keepFile(url,name){
  if(!url||!/^blob:/.test(url))return null;
  try{const b=await (await fetch(url)).blob();const key="file:"+b.size+":"+String(name||"file").slice(0,60);
    if(!X.cachedKeys().includes(key)){await idb.put(key,b);X.cachedKeys().push(key);}return {key,name:name||"file",type:b.type};}catch{return null;}}
async function inputsSnapshot(){
  const out=[],skipped=[];const idx=new Map(X.inputs().map((i,k)=>[i.id,k]));
  for(const i of X.inputs()){let r=null;const base={name:i.name,type:i.type,orient:i.orient||"normal"};
    try{switch(i.type){
      case "pattern":case "scripture":case "black":case "status":r={...base,fixed:true};break;
      case "slide":r={...base,sd:i.sd};break;
      case "color":r={...base,color:i.color};break;
      case "title":r={...base,tt:JSON.parse(JSON.stringify(i.tt||{}))};break;
      case "camera":r={...base,deviceId:i.deviceId||"",label:i.stream?.getVideoTracks()[0]?.label||i.name};break;
      case "audioin":r={...base,deviceId:i.devId||"",label:i.astream?.getAudioTracks()[0]?.label||i.name};break;
      case "multi":r={...base,mv:{...JSON.parse(JSON.stringify(i.mv)),slots:(i.mv.slots||[]).map(id=>idx.has(id)?idx.get(id):-1)}};break;
      case "image":{const f=await keepFile(i.url||i.el?.src,i.name);if(f)r={...base,file:f};break;}
      case "audio":{const f=await keepFile(i.media?.src,i.name);if(f)r={...base,file:f,loop:!!i.media?.loop};break;}
      case "photos":{const fs=[];for(const im of i.ph?.imgs||[]){const f=await keepFile(im.src,i.name+" "+(fs.length+1));if(f)fs.push(f);}if(fs.length)r={...base,files:fs,secs:i.ph.secs,loop:i.ph.loop,fit:i.ph.fit};break;}
      case "video":
        if(i.net)r={...base,net:{port:i.net.port,key:i.net.key}};
        else if(i.list){const fs=[];for(const x of i.list){const f=await keepFile(x.url,x.name);if(f)fs.push(f);}if(fs.length)r={...base,list:fs,loop:!!i.listLoop};}
        else if(i.el&&/^blob:/.test(i.url||i.el.src||"")){const f=await keepFile(i.url||i.el.src,i.name);if(f)r={...base,file:f,loop:!!i.el.loop};}
        else if(i.el&&i.el.src&&/^https?:/.test(i.el.src))r={...base,url:i.el.src};
        break;
      case "screen":skipped.push(i.name);break;}}catch(e){console.warn("template input",i.name,e);}
    if(r){r.key=KEYL.has(i.id);r.pgm=i.id===X.programId();r.pvw=i.id===X.previewId();out.push(r);}else if(i.type!=="screen")skipped.push(i.name);}
  return {list:out,skipped};
}
// make the template's inputs again (the current ones are closed first)
async function inputsRestore(list){
  if(!Array.isArray(list))return [];
  for(const i of [...X.inputs()])removeInput(i.id);
  const made=[],failed=[];
  const fileUrl=async f=>{const b=await idb.get(f.key);if(!b)throw new Error("file missing");return URL.createObjectURL(b instanceof Blob?b:new Blob([b],{type:f.type||""}));};
  for(const r of list){let inp=null;
    try{switch(r.type){
      case "pattern":case "scripture":case "black":case "status":inp=addInput({type:r.type,name:BUILTINS[r.type]||r.name,fixed:true});break;
      case "slide":inp=addSlideInput(r.sd);break;
      case "color":inp=addInput({type:"color",name:r.name,color:r.color});break;
      case "title":inp=addTitle(r.tt||{});inp.name=r.name;break;
      case "multi":inp=addInput({type:"multi",name:r.name});inp.mv=r.mv;inp._slotIdx=true;break;
      case "image":{const url=await fileUrl(r.file),im=new Image();im.src=url;inp=addInput({type:"image",name:r.name,el:im,url});break;}
      case "audio":{const b=await idb.get(r.file.key);if(!b)throw 0;const f=new File([b],r.file.name,{type:r.file.type||b.type});inp=addAudioFile(f,!!r.loop);inp.name=r.name;break;}
      case "photos":{const fs=[];for(const f of r.files){const b=await idb.get(f.key);if(b)fs.push(new File([b],f.name,{type:f.type||b.type}));}inp=await addPhotos(fs,r.secs||5,r.loop!==false,r.fit);if(inp)inp.name=r.name;break;}
      case "video":
        if(r.net)inp=await addNetInput(r.net.port,r.net.key);
        else if(r.list){const fs=[];for(const f of r.list){const b=await idb.get(f.key);if(b)fs.push(new File([b],f.name,{type:f.type||b.type}));}if(fs.length){inp=addVideoList(fs,r.loop);inp.name=r.name;}}
        else if(r.file){const url=await fileUrl(r.file),v=mkVideo();v.src=url;v.loop=r.loop!==false;v.play().catch(()=>{});inp=addInput({type:"video",name:r.name,el:v,url});}
        else if(r.url)inp=addStreamUrl(r.url,r.name);
        break;
      case "camera":{let id=r.deviceId;try{const ds=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==="videoinput");if(!ds.some(d=>d.deviceId===id)){const m=ds.find(d=>d.label&&r.label&&d.label===r.label)||ds.find(d=>d.label&&d.label.replace(/\s*\(.*\)$/,"").slice(0,28)===r.name);if(m)id=m.deviceId;}}catch{}
        const memo=X.camCfgMem()[r.name];const [mw,mh]=memo?.res?memo.res.split("x").map(Number):[1920,1080];
        const st=await navigator.mediaDevices.getUserMedia({video:{deviceId:id?{exact:id}:undefined,width:{ideal:mw},height:{ideal:mh},frameRate:{ideal:memo?.fps||30}},audio:false});
        const v=mkVideo();v.srcObject=st;v.play().catch(()=>{});inp=addInput({type:"camera",name:r.name,el:v,stream:st,deviceId:id});
        if(inp.akey&&mixCfg(inp.akey).a)camAudioSet(inp,true);st.getVideoTracks()[0].onended=()=>{inp.ended=true;renderInputs();};break;}
      case "audioin":{let id=r.deviceId;try{const ds=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==="audioinput");if(!ds.some(d=>d.deviceId===id)){const m=ds.find(d=>d.label===r.label);id=m?m.deviceId:"";}}catch{}
        inp=await addAudioInput(id,r.name);break;}
    }}catch(e){console.warn("restore",r.name,e);}
    made.push(inp);if(!inp)failed.push(r.name);else if(r.orient&&r.orient!=="normal"&&inp.el)try{setOrient(inp,r.orient);}catch{}}
  // multiview slots point at inputs by their place in the list
  for(const inp of made)if(inp&&inp._slotIdx){inp.mv.slots=inp.mv.slots.map(k=>made[k]?.id??null);delete inp._slotIdx;}
  list.forEach((r,k)=>{const inp=made[k];if(!inp)return;if(r.key)keyLayer(inp.id,true);});
  const pv=list.findIndex(r=>r.pvw),pg=list.findIndex(r=>r.pgm);
  if(made[pv])X.set_previewId(made[pv].id);if(made[pg]&&X.live().state==="off"&&!X.rec().mr)X.set_programId(made[pg].id);
  saveBuiltins();renderInputs();updateAudioRouting();renderMixerSoon();
  return failed;
}
/* "everything": every setting the app keeps on this computer (stream quality, mixer, Duet and keyboard buttons, lyrics library, set list, sounds, outputs...).
 * Stream keys are included when "Include stream keys" is ticked. Left out: the templates themselves, backups and one-off markers. */
const ALL_SKIP=/^smx:(templates|tplLast|tplAuto|tplReload|bkLast|lpSaved|secSrc)$/;
function collectAll(){const o={};try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(/^smx:/.test(k)&&!ALL_SKIP.test(k)&&($("#tplKeys")?.checked!==false||!/^smx:k:/.test(k)))o[k]=localStorage.getItem(k);}}catch{}return o;}
async function snapshotFull(){const s=snapshot();const r=await inputsSnapshot();s.inputs=r.list;if($("#tplAll")?.checked!==false)s.all=collectAll();if(r.skipped.length)toast(`Not kept in the template: ${r.skipped.join(", ")} (screen captures must be chosen again each time).`,5000);return s;}
async function loadTemplate(n,{quiet=false,noAll=false}={}){
  const t=X.templates()[n];if(!t)return;
  if(t.all&&!noAll){
    if(!confirm("Load “"+n+"”? It brings back everything saved in it (stream settings, mixer, buttons, lyrics library, set list) in place of what is set now, then restarts the app. Your current setup is backed up first."))return;
    Promise.resolve(X.bkNow?X.bkNow("before-template",true):0).catch(()=>{}).finally(()=>{try{
      const rm=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(/^smx:/.test(k)&&!ALL_SKIP.test(k)&&!/^smx:k:/.test(k))rm.push(k);}
      rm.forEach(k=>localStorage.removeItem(k));for(const [k,v] of Object.entries(t.all))if(/^smx:/.test(k)&&!ALL_SKIP.test(k))localStorage.setItem(k,v);
      store.set("tplLast",n);store.set("tplReload",n);}catch(e){toast("Could not load the template: "+e.message,6000);return;}
      location.reload();});
    return;}
  applySnapshot(t);store.set("tplLast",n);
  if(Array.isArray(t.inputs)&&t.inputs.length){if(!quiet)toast(`Loading “${n}”: opening its inputs…`,2500);
    const failed=await inputsRestore(t.inputs);
    toast(failed.length?`Loaded “${n}”, but couldn't open: ${failed.join(", ")}. Check the camera or file, then add it again.`:`Loaded “${n}” with ${t.inputs.length} input${t.inputs.length>1?"s":""}.`,failed.length?6000:2500);}
  else if(!quiet)toast("Loaded “"+n+"”. (Saved before inputs were kept in templates: press Update to add the inputs.)",4500);
}
function renderTpl(){
  const box=$("#tplList");box.innerHTML="";
  const names=Object.keys(X.templates()).sort((a,b)=>(X.templates()[b].saved||0)-(X.templates()[a].saved||0));
  if(!names.length){box.innerHTML='<div class="hint">No templates yet. Set up the overlays for a service, give it a name and save it.</div>';return;}
  names.forEach(n=>{
    const t=X.templates()[n];const el=document.createElement("div");el.className="tpl";
    el.innerHTML='<span class="n"></span><span class="tm"></span><button class="btn sm primary" data-a="load">Load</button><button class="btn sm" data-a="upd">Update</button><button class="btn sm" data-a="del">Delete</button>';
    el.querySelector(".n").textContent=n;el.querySelector(".tm").textContent=(t.saved?new Date(t.saved).toLocaleDateString([], {day:"numeric",month:"short"}):"")+(t.all?" · everything":"");
    el.querySelector('[data-a="load"]').onclick=()=>{$("#dlgTpl").close();loadTemplate(n);};
    el.querySelector('[data-a="upd"]').onclick=async()=>{X.templates()[n]=await snapshotFull();saveTemplates();store.set("tplLast",n);toast("Updated “"+n+"” with the current setup"+(X.templates()[n].all?", inputs and all settings":" and inputs")+".");};
    const del=el.querySelector('[data-a="del"]');
    del.onclick=()=>{if(del.dataset.armed){delete X.templates()[n];saveTemplates();toast("Deleted “"+n+"”.",1800);}else{del.dataset.armed=1;del.textContent="Confirm";del.classList.add("red");setTimeout(()=>{if(del.isConnected){delete del.dataset.armed;del.textContent="Delete";del.classList.remove("red");}},3000);}};
    box.appendChild(el);
  });
}
$("#btnTemplates").onclick=()=>{renderTpl();$("#dlgTpl").showModal();$("#tplName").focus();};
$("#tplSave").onclick=()=>{
  const n=$("#tplName").value.trim();if(!n){toast("Type a name for the template first.");$("#tplName").focus();return;}
  const existed=!!X.templates()[n];snapshotFull().then(sn=>{X.templates()[n]=sn;saveTemplates();store.set("tplLast",n);$("#tplName").value="";
    if(sn.all&&!(store.get("templates",{})[n]||{}).all){delete sn.all;saveTemplates();toast("Saved “"+n+"” without the full settings: there was not enough room on this computer. Use Safety → Save a backup file for those.",7000);return;}
    toast((existed?"Updated “":"Saved “")+n+"” with "+(sn.inputs||[]).length+" inputs"+(sn.all?" and all settings":"")+(sn.all&&Object.keys(sn.all).some(k=>/^smx:k:/.test(k))?", stream keys included":"")+".");});
};
$("#tplName").addEventListener("keydown",e=>{if(e.key==="Enter")$("#tplSave").click();});
$("#tplAuto").checked=!!store.get("tplAuto",false);$("#tplAuto").onchange=e=>store.set("tplAuto",e.target.checked);
$("#tplExport").onclick=()=>{
  if(!Object.keys(X.templates()).length){toast("There are no templates to export yet.");return;}
  if(Object.values(X.templates()).some(v=>v&&v.all&&Object.keys(v.all).some(k=>/^smx:k:/.test(k))))toast("This file contains your stream keys. Keep it private.",6000);
  gfxSnapshot(true).then(g=>saveBlob(new Blob([JSON.stringify({app:"TRMWO Service App",type:"templates",templates:X.templates(),gfxImages:g.imgs},null,2)],{type:"application/json"}),`trmwo-templates-${stamp()}.json`));
};
$("#tplImport").onclick=()=>$("#tplFile").click();
$("#tplFile").onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{const j=JSON.parse(await f.text());const t=j.templates||j;let n=0;
    for(const [name,v] of Object.entries(t)){if(v&&typeof v==="object"&&v.fields){X.templates()[name]=v;n++;}}
    if(j.gfxImages&&typeof j.gfxImages==="object")for(const [i,d] of Object.entries(j.gfxImages)){if(typeof d==="string"&&d.startsWith("data:image/"))await idb.put("gfx:"+i,d).catch(()=>{});}
    if(!n)throw new Error("no templates found in the file");saveTemplates();toast(`Imported ${n} template${n>1?"s":""}.`);}
  catch(err){toast("Import failed: "+err.message,5000);}
  e.target.value="";
};
return {snapshot,applySnapshot,inputsSnapshot,inputsRestore,loadTemplate};
};
