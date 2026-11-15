/* Revival Studio: phones as cameras
 * Loaded before the app (see index.html). The app calls TRMWO_phonecams() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_phonecams=function(X){
const store=X.store;
const $=X.$,setTxt=(...a)=>X.setTxt(...a),drawQr=(...a)=>X.drawQr(...a),rmSend=(...a)=>X.rmSend(...a),rmConnect=(...a)=>X.rmConnect(...a),toast=(...a)=>X.toast(...a),mkVideo=(...a)=>X.mkVideo(...a),addInput=(...a)=>X.addInput(...a);
/* ---------- v1.29 phones as cameras: each phone is an input; the picture comes straight from the phone over WebRTC ---------- */
const PC={on:store.get("pcOn",false),info:null,peers:new Map()};
function pcLink(){const i=PC.info;if(!i||!i.on||!i.ips.length)return "";return `https://${i.ips[0]}:${i.port}/#${i.code}`;}
function pcRender(){
  const on=$("#pcOn");if(!on)return;on.checked=PC.on;
  const connected=X.RM().ws&&X.RM().ws.readyState===1,msg=$("#pcMsg"),body=$("#pcBody");
  let note="";if(PC.on&&!connected)note="Connecting to the built-in server…";else if(PC.info&&PC.info.error)note=PC.info.error;
  else if(PC.on&&PC.info&&PC.info.on&&!PC.info.ips.length)note="This computer isn't on a network. Join the church Wi-Fi, then switch this off and on.";
  msg.hidden=!note;msg.textContent=note;const show=!!(connected&&PC.on&&PC.info&&PC.info.on&&PC.info.ips.length);body.hidden=!show;if(!show)return;
  const l=pcLink();setTxt($("#pcUrl"),l.replace(/#.*$/,""));setTxt($("#pcCode"),PC.info.code);
  if($("#pcQr")._l!==l){$("#pcQr")._l=l;drawQr(l,"#pcQr");}
  const n=(PC.info.phones||[]).length;setTxt($("#pcCount"),n?`${n} phone camera${n>1?"s":""} connected: ${PC.info.phones.map(p=>p.name).join(", ")}.`:"No phone cameras connected.");
}
$("#pcOn").onchange=e=>{PC.on=e.target.checked;store.set("pcOn",PC.on);rmSend({type:"cam",on:PC.on});if(!PC.on){for(const id of [...PC.peers.keys()])pcLeave({id});PC.info&&(PC.info.on=false);}pcRender();if(PC.on&&!(X.RM().ws&&X.RM().ws.readyState===1))rmConnect();};
function pcJoin(m){toast(`Phone camera connected: ${m.name}`,3000);}
async function pcSig(m){
  const d=m.data||{};let P=PC.peers.get(m.id);
  try{
    if(d.sdp&&d.sdp.type==="offer"){
      if(P&&P.pc)try{P.pc.close();}catch{}
      const pc=new RTCPeerConnection({iceServers:[]});P=Object.assign(P||{id:m.id,name:(PC.info&&PC.info.phones||[]).find(p=>p.id===m.id)?.name||"Phone",inp:null},{pc,pend:[]});PC.peers.set(m.id,P);
      pc.onicecandidate=e=>{if(e.candidate)rmSend({type:"cam-to",id:m.id,data:{ice:e.candidate}});};
      pc.ontrack=e=>{clearTimeout(P.t);P.t=setTimeout(()=>pcAttach(P,e.streams[0]||new MediaStream([e.track])),350);};
      pc.onconnectionstatechange=()=>{if(pc.connectionState==="failed")toast(`${P.name}: the video link failed. Check that the phone is on the same Wi-Fi.`,5000);};
      await pc.setRemoteDescription(d.sdp);for(const c of P.pend.splice(0))try{await pc.addIceCandidate(c);}catch{}
      const a=await pc.createAnswer();await pc.setLocalDescription(a);rmSend({type:"cam-to",id:m.id,data:{sdp:pc.localDescription}});
    }else if(d.ice&&P){if(P.pc&&P.pc.remoteDescription)await P.pc.addIceCandidate(d.ice);else P.pend.push(d.ice);}
  }catch(e){console.warn("phone camera",e);}
}
function pcAttach(P,st){
  let name=P.name||"Phone";
  // the same phone changing its camera (front/back, lens, quality) keeps its own input: only the picture is swapped
  const mine=P.inp&&X.inputs().includes(P.inp)?P.inp:null;
  const held=i=>!i.ended&&i.owner&&i.owner!==P&&!(i.owner.pc&&["failed","closed","disconnected"].includes(i.owner.pc.connectionState));   // another phone is still using it
  const ex=mine||X.inputs().find(i=>i.phoneName===name&&!held(i));   // a phone coming back takes its own input again, but never one that another phone is still using
  if(!ex&&X.inputs().some(i=>i.phoneName===name)){let n=2;while(X.inputs().some(i=>i.phoneName===name+" "+n))n++;name=name+" "+n;P.name=name;}   // two phones called "Phone": the second becomes "Phone 2"
  if(ex){const was=ex.ended;ex.stream=st;ex.el.srcObject=st;ex.el.play().catch(()=>{});ex.ended=false;ex.owner=P;if(was)toast(`${name} is back.`,2500);P.inp=ex;return;}
  const v=mkVideo();v.srcObject=st;v.play().catch(()=>{});
  const inp=addInput({type:"camera",name:name,el:v,stream:st,deviceId:"phone-"+P.id});inp.phoneName=name;inp.owner=P;P.inp=inp;toast(`${name} is now an input: cut to it like any camera.`,4000);
}
function pcLeave(m){const P=PC.peers.get(m.id);if(!P)return;try{P.pc&&P.pc.close();}catch{}PC.peers.delete(m.id);
  if(P.inp){P.inp.ended=true;toast(`${P.name} disconnected. Its input stays, and it takes it again if the phone reconnects.`,4000);}}
/* the red "on air" frame on the phone: the phone is told when its input is on the program */
const tl=new Map();
function tallyTick(force){for(const P of PC.peers.values()){if(!P.inp)continue;const on=X.programId()===P.inp.id;if(force||tl.get(P.id)!==on){tl.set(P.id,on);rmSend({type:"cam-tally",id:P.id,on});}}}
setInterval(()=>tallyTick(false),250);setInterval(()=>tallyTick(true),3000);
$("#pcNoteGo").onclick=()=>{const t=$("#pcNote").value.trim();if(!t)return;rmSend({type:"cam-note",id:"*",text:t});$("#pcNote").value="";toast("Message sent to the phone cameras.",1800);};
$("#pcNote").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();$("#pcNoteGo").click();}});
return {PC,pcRender,pcJoin,pcSig,pcAttach,pcLeave};
};
