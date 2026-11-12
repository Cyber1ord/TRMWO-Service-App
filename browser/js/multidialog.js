/* TRMWO Service App: the multi-view window
 * Loaded before the app (see index.html). The app calls TRMWO_multidialog() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_multidialog=function(X){
const store=X.store;
const mvRects=(...a)=>X.mvRects(...a),$=X.$,drawMulti=(...a)=>X.drawMulti(...a),now=(...a)=>X.now(...a),renderInputs=(...a)=>X.renderInputs(...a),updateAudioRouting=(...a)=>X.updateAudioRouting(...a),addInput=(...a)=>X.addInput(...a),setPreview=(...a)=>X.setPreview(...a),toast=(...a)=>X.toast(...a);
/* ---------- multi-view dialog ---------- */
let mvEdit=null,mvDraft=null,mvRaf=0;
const mvDefault=()=>({layout:"pip",slots:[],pos:"br",size:30,fit:"cover",gap:8,border:true,bg:"#000000"});
function mvIcon(layout){
  const mv={...mvDefault(),layout,gap:layout.startsWith("pip")?0:40,size:34},rs=mvRects(mv,64,36);
  return `<svg viewBox="0 0 64 36" aria-hidden="true"><rect width="64" height="36" rx="2" fill="#0a0d12" stroke="#3a4554"/>${rs.map((r,k)=>`<rect x="${r.x+.8}" y="${r.y+.8}" width="${Math.max(1,r.w-1.6)}" height="${Math.max(1,r.h-1.6)}" rx="1.5" fill="${k?"#f2b134":"#5d6878"}" opacity="${r.full?.6:.95}"/>`).join("")}</svg>`;
}
function mvSources(){return X.inputs().filter(i=>i.type!=="multi"&&(!mvEdit||i.id!==mvEdit.id));}
function mvRender(){
  const d=mvDraft,L=X.MV_LAYOUTS()[d.layout];
  const lays=$("#mvLays");lays.innerHTML="";
  for(const [k,v] of Object.entries(X.MV_LAYOUTS())){const b=document.createElement("button");b.type="button";b.className="mvlay"+(d.layout===k?" cur":"");b.innerHTML=mvIcon(k)+`<span>${v.name}</span>`;b.setAttribute("aria-pressed",String(d.layout===k));b.onclick=()=>{d.layout=k;mvRender();};lays.appendChild(b);}
  const src=mvSources(),box=$("#mvSlots");box.innerHTML="";
  for(let k=0;k<L.n;k++){
    const f=document.createElement("label");f.className="field";f.innerHTML=`<span></span><select class="inp"></select>`;f.firstChild.textContent=L.labels[k];
    const sel=f.querySelector("select");sel.innerHTML='<option value="">(empty)</option>'+src.map(i=>`<option value="${i.id}">${X.inputs().indexOf(i)+1}. ${i.name.replace(/[<&]/g,"")}</option>`).join("");
    sel.value=d.slots[k]!=null&&src.some(i=>i.id===d.slots[k])?String(d.slots[k]):"";sel.onchange=()=>{d.slots[k]=sel.value?+sel.value:null;};box.appendChild(f);
  }
  $("#mvPipOpts").hidden=!d.layout.startsWith("pip");$("#mvPipMove").hidden=!d.layout.startsWith("pip");$("#mvScaleRow").hidden=d.layout.startsWith("pip");
  $("#mvOx").value=d.ox||0;$("#mvOxV").textContent=d.ox||0;$("#mvOy").value=d.oy||0;$("#mvOyV").textContent=d.oy||0;$("#mvScale").value=d.scale||100;$("#mvScaleV").textContent=(d.scale||100)+"%";
  $("#mvPos").value=d.pos;$("#mvSize").value=d.size;$("#mvSizeV").textContent=d.size+"%";$("#mvFit").value=d.fit;$("#mvGap").value=String(d.gap);$("#mvBorder").checked=d.border;$("#mvBg").value=d.bg;
}
let mvOrig=null,mvSaved=false;
$("#dlgMulti").addEventListener("close",()=>{if(mvEdit&&!mvSaved&&mvOrig){mvEdit.mv=mvOrig;mvEdit._drawn=0;}});   // Cancel puts it back
function openMulti(inp){
  mvEdit=inp||null;mvOrig=inp?JSON.parse(JSON.stringify(inp.mv)):null;mvSaved=false;
  if(inp){mvDraft=JSON.parse(JSON.stringify(inp.mv));$("#mvName").value=inp.name;$("#mvTitle").textContent="Edit "+inp.name;$("#mvOk").textContent="Save";}
  else{mvDraft=mvDefault();const src=mvSources().filter(i=>i.type==="camera"||i.type==="video"||i.type==="screen"||i.type==="image");const pool=src.length?src:mvSources();
    mvDraft.slots=pool.slice(0,4).map(i=>i.id);
    $("#mvName").value="Multi-view "+(X.inputs().filter(i=>i.type==="multi").length+1);$("#mvTitle").textContent="Picture-in-picture / side by side";$("#mvOk").textContent="Add";}
  mvRender();$("#dlgMulti").showModal();
  const c=$("#mvPrev"),x=c.getContext("2d",{alpha:false});cancelAnimationFrame(mvRaf);
  const loop=()=>{if(!$("#dlgMulti").open)return;drawMulti(x,mvDraft,c.width,c.height,now());mvRaf=requestAnimationFrame(loop);};loop();
}
$("#mvPos").onchange=e=>{mvDraft.pos=e.target.value;};
$("#mvSize").oninput=e=>{mvDraft.size=+e.target.value;$("#mvSizeV").textContent=e.target.value+"%";mvLive();};
$("#mvOx").oninput=e=>{mvDraft.ox=+e.target.value;$("#mvOxV").textContent=e.target.value;mvLive();};
$("#mvOy").oninput=e=>{mvDraft.oy=+e.target.value;$("#mvOyV").textContent=e.target.value;mvLive();};
$("#mvScale").oninput=e=>{mvDraft.scale=+e.target.value;$("#mvScaleV").textContent=e.target.value+"%";mvLive();};
// while changing an input that is already in use, the program follows the sliders live
function mvLive(){if(mvEdit){mvEdit.mv={...mvDraft,slots:mvDraft.slots.slice()};mvEdit._drawn=0;}}
["#mvPos","#mvFit","#mvGap","#mvBorder","#mvBg"].forEach(id=>$(id).addEventListener("input",()=>setTimeout(mvLive,0)));
$("#mvFit").onchange=e=>{mvDraft.fit=e.target.value;};
$("#mvGap").onchange=e=>{mvDraft.gap=+e.target.value;};
$("#mvBorder").onchange=e=>{mvDraft.border=e.target.checked;};
$("#mvBg").oninput=e=>{mvDraft.bg=e.target.value;};
$("#addMulti").onclick=()=>{$("#addPop").hidden=true;$("#btnAddInput").setAttribute("aria-expanded","false");openMulti(null);};
$("#mvOk").onclick=()=>{
  const name=($("#mvName").value.trim()||"Multi-view").slice(0,28);mvDraft.slots=mvDraft.slots.slice(0,X.MV_LAYOUTS()[mvDraft.layout].n);
  if(mvEdit){mvEdit.mv=mvDraft;mvEdit.name=name;mvEdit._drawn=0;renderInputs();updateAudioRouting();}
  else{const inp=addInput({type:"multi",name});inp.mv=mvDraft;setPreview(inp.id);toast(`“${name}” is on preview. Press Cut or Auto to put it on the program.`,3000);}
  store.set("mvLast",mvDraft);mvSaved=true;$("#dlgMulti").close();
};
return {openMulti};
};
