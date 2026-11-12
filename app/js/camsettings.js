/* TRMWO Service App: camera settings
 * Loaded before the app (see index.html). The app calls TRMWO_camsettings() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_camsettings=function(X){
const store=X.store;
const $=X.$,mixCfg=(...a)=>X.mixCfg(...a),renderInputs=(...a)=>X.renderInputs(...a),setOrient=(...a)=>X.setOrient(...a),camAudioSet=(...a)=>X.camAudioSet(...a),mixSave=(...a)=>X.mixSave(...a),toast=(...a)=>X.toast(...a),renderMixerSoon=(...a)=>X.renderMixerSoon(...a);
/* ---------- camera settings (like vMix): device, resolution, frame rate, picture, audio device and channels ---------- */

const camCfgMem=store.get("camCfg",{});
function camNow(inp){const t=inp.stream&&inp.stream.getVideoTracks()[0];const st=t&&t.getSettings?t.getSettings():{};return st.width?`The camera is sending ${st.width}×${st.height} at ${Math.round(st.frameRate||0)} fps.`:"";}
async function openCamCfg(inp){
  X.set_ccInp(inp);$("#ccTitle").textContent=`${inp.name}: camera settings`;
  let devs=[];try{devs=await navigator.mediaDevices.enumerateDevices();}catch{}
  const cams=devs.filter(d=>d.kind==="videoinput"),auds=devs.filter(d=>d.kind==="audioinput"&&d.deviceId&&d.deviceId!=="default"&&d.deviceId!=="communications");
  $("#ccDev").innerHTML=cams.map((d,i)=>`<option value="${d.deviceId}">${(d.label||"Camera "+(i+1)).replace(/[<&]/g,"")}</option>`).join("");
  $("#ccDev").value=inp.deviceId||"";
  const t=inp.stream&&inp.stream.getVideoTracks()[0],st=t&&t.getSettings?t.getSettings():{},mem=camCfgMem[inp.name]||{};
  const res=mem.res||(st.width?`${st.width}x${st.height}`:"1280x720");
  if(![...$("#ccRes").options].some(o=>o.value===res))$("#ccRes").insertAdjacentHTML("beforeend",`<option value="${res}">${res.replace("x","×")}</option>`);
  $("#ccRes").value=res;
  const fps=String(mem.fps||Math.round(st.frameRate||30));if(![...$("#ccFps").options].some(o=>o.value===fps))$("#ccFps").insertAdjacentHTML("beforeend",`<option value="${fps}">${fps}p</option>`);$("#ccFps").value=fps;
  $("#ccOrient").value=inp.orient||"normal";
  const cf=inp.akey?mixCfg(inp.akey):{};
  $("#ccAud").innerHTML='<option value="">No audio (camera sound off)</option><option value="auto">Automatic (the camera’s own sound)</option>'+auds.map((d,i)=>`<option value="${d.deviceId}">${(d.label||"Sound input "+(i+1)).replace(/[<&]/g,"")}</option>`).join("");
  $("#ccAud").value=cf.a?(auds.some(d=>d.deviceId===cf.dev)?cf.dev:"auto"):"";
  $("#ccCh").value=cf.ch||"stereo";
  $("#ccNow").textContent=camNow(inp);
  if(!$("#dlgCamCfg").open)$("#dlgCamCfg").showModal();
}
$("#ccOk").onclick=async()=>{
  const inp=X.ccInp();if(!inp||!X.inputs().includes(inp)){$("#dlgCamCfg").close();return;}
  const dev=$("#ccDev").value,[w,h]=$("#ccRes").value.split("x").map(Number),fps=+$("#ccFps").value;
  const t=inp.stream&&inp.stream.getVideoTracks()[0],st=t&&t.getSettings?t.getSettings():{};
  $("#ccOk").disabled=true;$("#ccNow").textContent="Applying…";
  try{
    if(dev&&dev!==inp.deviceId){
      // another camera: open it, then swap the picture without removing the input
      const s=await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:dev},width:{ideal:w},height:{ideal:h},frameRate:{ideal:fps}},audio:false});
      const old=inp.stream;inp.stream=s;inp.el.srcObject=s;inp.el.play().catch(()=>{});inp.deviceId=dev;inp.ended=false;
      s.getVideoTracks()[0].onended=()=>{inp.ended=true;renderInputs();};
      old&&old.getTracks().forEach(x=>x.stop());
      const dv=(await navigator.mediaDevices.enumerateDevices()).find(d=>d.deviceId===dev);if(dv)inp.groupId=dv.groupId;
    }else if(t&&(st.width!==w||st.height!==h||Math.round(st.frameRate||0)!==fps)){
      try{await t.applyConstraints({width:{ideal:w},height:{ideal:h},frameRate:{ideal:fps}});}
      catch{const s=await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:inp.deviceId},width:{ideal:w},height:{ideal:h},frameRate:{ideal:fps}},audio:false});const old=inp.stream;inp.stream=s;inp.el.srcObject=s;inp.el.play().catch(()=>{});old&&old.getTracks().forEach(x=>x.stop());}
    }
    camCfgMem[inp.name]={res:`${w}x${h}`,fps};store.set("camCfg",camCfgMem);
    if(($("#ccOrient").value||"normal")!==(inp.orient||"normal"))setOrient(inp,$("#ccOrient").value);
    if(inp.akey){
      const cf=mixCfg(inp.akey),aud=$("#ccAud").value;cf.ch=$("#ccCh").value;
      if(!aud){if(cf.a||inp.aSrc)await camAudioSet(inp,false);}
      else{if(aud!=="auto"){cf.dev=aud;cf.devLabel=X.audioDevs().find(d=>d.deviceId===aud)?.label||"";}else{cf.dev="";cf.devLabel="";}
        await camAudioSet(inp,true);}
      mixSave();
    }
    await new Promise(r=>setTimeout(r,500));
    const now=camNow(inp);$("#ccNow").textContent=now;
    const got=inp.stream.getVideoTracks()[0].getSettings();
    toast(got.width&&(got.width!==w||Math.round(got.frameRate||fps)!==fps)?`${inp.name}: the camera chose ${got.width}×${got.height} at ${Math.round(got.frameRate)} fps (the closest it supports).`:`${inp.name} updated. ${now}`,4500);
    $("#dlgCamCfg").close();renderInputs();renderMixerSoon();
  }catch(e){$("#ccNow").textContent="Couldn't apply that: "+(e.message||e.name)+". The camera may not support it, or another app is using it.";}
  finally{$("#ccOk").disabled=false;}
};
return {camCfgMem,openCamCfg};
};
