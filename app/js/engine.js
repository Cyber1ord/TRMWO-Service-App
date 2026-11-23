/* Revival Studio: the native engine, seen from the app (Stream settings → "Native engine").
 * Loaded before the app (see index.html). The app calls TRMWO_engine() once.
 * With the switch on, the heavy work moves out of this page into the engine (rs-engine, started by the helper):
 *  - cameras, capture cards and NDI are opened by the engine itself (this page lets go of them and shows the engine's small pictures in
 *    their place, so every tile, the preview and Autopilot keep working);
 *  - the sound comes straight from the mixer input (or the chosen microphone) into the engine, clock-locked;
 *  - the engine makes the program at full size: the camera on program, fades between them, and the overlays this page draws
 *    (verses, lyrics, lower thirds…) put on top;
 *  - Go live and Record go through the engine: one encode, every destination fed from it.
 * Sources only this page has (phone cameras, screen share, videos, scripture, multiview layouts) still work: when one is on program the
 * page sends its program picture to the engine, which uses it in place of a camera.
 * The page stays in charge: everything you press works as before; this part tells the engine. */
window.TRMWO_engine=function(X){
const $=X.$,store=X.store,toast=(...a)=>X.toast(...a);
// on by default wherever the engine is installed; a copy without it (or a computer where it can't start) quietly uses the page as before
const E={on:store.get("engineOn",true)!==false,explicit:store.get("engineOn",null)!=null,ws:null,ready:false,hello:null,rid:0,wait:new Map(),map:new Map(),scene:"",txSent:false,
  stats:null,levels:null,status:"",pageOn:false,lastMsg:0};
const isWin=/Win/.test(navigator.platform),isMac=/Mac/.test(navigator.platform);

/* ---------- the line to the helper ---------- */
function connect(){
  if(E.ws&&E.ws.readyState<2)return;
  let ws;try{ws=new WebSocket(X.relayAddr()());}catch{setStatus("Can't reach the helper.");return;}
  ws.binaryType="arraybuffer";E.ws=ws;setStatus("Starting the engine…");
  ws.onopen=()=>ws.send(JSON.stringify({type:"engine-sub"}));
  ws.onmessage=e=>{
    E.lastMsg=performance.now();
    if(typeof e.data!=="string"){onBinary(new Uint8Array(e.data));return;}
    let m;try{m=JSON.parse(e.data);}catch{return;}
    if(m.type==="engine-hello"){
      if(!m.ok){E.ready=false;setStatus("The engine can't start here: "+m.error+" The app does the work as before.");
        if(E.explicit)toast("The native engine can't start: "+m.error+" The app works as before.",8000,"warn");
        timers.forEach(clearInterval);timers=[];E.failed=true;try{E.ws.close();}catch{}return;}
      E.hello=m;E.ready=true;setStatus("Engine "+m.version+" running"+(m.encoders&&m.encoders.hw?" · "+m.encoders.hw:" · processor encoder"));setup();
    }
    else if(m.type==="engine-reply"){const w=E.wait.get(m.rid);if(w){E.wait.delete(m.rid);w(m);}}
    else if(m.type==="engine-ev")onEvent(m.ev);
  };
  ws.onclose=()=>{E.ready=false;for(const w of E.wait.values())w({ok:false,error:"closed"});E.wait.clear();
    if(E.on&&!E.failed){setStatus("Reconnecting to the engine…");setTimeout(connect,2000);}};
}
function cmd(c){return new Promise(res=>{if(!E.ws||E.ws.readyState!==1)return res({ok:false,error:"not connected"});const rid=++E.rid;E.wait.set(rid,res);
  try{E.ws.send(JSON.stringify({type:"engine",rid,cmd:c}));}catch(e){E.wait.delete(rid);res({ok:false,error:e.message});}
  setTimeout(()=>{if(E.wait.has(rid)){E.wait.delete(rid);res({ok:false,error:"no answer"});}},20000);});}
function sendBin(tag,header,payload){   // tag 1 overlay, 3 page picture: [tag][u32 header length][header][payload]
  if(!E.ws||E.ws.readyState!==1)return false;
  if(E.ws.bufferedAmount>(tag===3?3e6:24e6))return false;   // the line is busy: this one is skipped (a newer one follows)
  const h=new TextEncoder().encode(JSON.stringify(header)),b=new Uint8Array(5+h.length+payload.byteLength);
  b[0]=tag;new DataView(b.buffer).setUint32(1,h.length,true);b.set(h,5);b.set(new Uint8Array(payload.buffer||payload,payload.byteOffset||0,payload.byteLength),5+h.length);
  E.ws.send(b);return true;}
function onEvent(ev){
  if(ev.type==="levels")E.levels=ev;
  else if(ev.type==="stats")E.stats=ev;
  else if(ev.type==="engine-restarted"){toast("The native engine started again after a problem. Setting it up again…",5000,"warn");E.map.clear();E.scene="";setup();}
  else if(ev.type==="log"&&ev.level!=="info"&&X.logEv)X.logEv("Engine: "+ev.message);
}
function setStatus(s){E.status=s;const e=$("#engStatus");if(e)e.textContent=s;}

/* ---------- the engine's small pictures in place of the page's cameras ---------- */
const PROXY=new Map();   // engine input id -> {c, x, stream}
function onBinary(b){
  if(b[0]!==2||b.length<5)return;
  const hl=new DataView(b.buffer,b.byteOffset+1,4).getUint32(0,true);let h;try{h=JSON.parse(new TextDecoder().decode(b.subarray(5,5+hl)));}catch{return;}
  const p=PROXY.get(String(h.src||"").replace(/^input:/,""));if(!p||p.busy)return;
  p.busy=true;createImageBitmap(new Blob([b.subarray(5+hl)],{type:"image/jpeg"})).then(img=>{p.busy=false;if(p.c.width!==img.width||p.c.height!==img.height){p.c.width=img.width;p.c.height=img.height;}p.x.drawImage(img,0,0);img.close();},()=>{p.busy=false;});
}
function proxyFor(eid){
  let p=PROXY.get(eid);if(p)return p;
  const c=document.createElement("canvas");c.width=480;c.height=270;const x=c.getContext("2d");x.fillStyle="#000";x.fillRect(0,0,480,270);
  p={c,x,stream:c.captureStream(15),busy:false};PROXY.set(eid,p);return p;
}
// what the engine can open itself, and how
function nativeSpec(inp){
  if(E.testMap&&E.testMap[inp.name])return E.testMap[inp.name];   // tests: a made-up camera stands for a real one
  if(inp.type==="camera"&&inp.stream){
    const tr=inp.stream.getVideoTracks()[0];const label=String((tr&&tr.label)||inp.orig||"").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i,"").trim();
    if(!label)return null;
    if(isWin)return {kind:"device",format:"dshow",url:"video="+label,opts:{rtbufsize:"200M"}};
    if(isMac)return {kind:"device",format:"avfoundation",url:label,opts:{framerate:"30"}};
    return null;
  }
  if(inp.type==="ndi"&&(inp.ndiName||inp.orig))return {kind:"ndi",url:inp.ndiName||inp.orig};
  return null;
}
// what the engine can't do yet stays with the page: moving framing (motion, light effects), following a person, chroma key
function plain(inp){if(!inp)return false;const F=X.frameOf(inp)||{},G=X.gradeOf(inp)||{};
  return !(F.mo&&F.mo!=="none")&&!(F.fx&&F.fx!=="none")&&!(inp._trk&&inp._trk.on)&&!G.key&&!inp._fl;}
/* each camera's look (turning, framing, colour) goes to the engine whenever it changes; LUTs go once */
const LUTSENT=new Set();
async function sendLooks(){
  if(!E.ready)return;
  for(const inp of X.inputs()){const m=E.map.get(inp.id);if(!m||!m.native||m.pending)continue;
    const F=X.frameOf(inp)||{},G=X.gradeOf(inp)||{};
    const look={orient:inp.orient||"normal",frame:{zoom:F.zoom,zx:F.zx??1,zy:F.zy??1,px:F.px,py:F.py,cl:F.cl,cr:F.cr,ct:F.ct,cb:F.cb,rot:F.rot,blur:F.blur,vig:F.vig,alpha:F.alpha??1},
      grade:{on:!!G.on,exp:G.exp,bri:G.bri,con:G.con,sat:G.sat,gam:G.gam,temp:G.temp,tint:G.tint,hue:G.hue,lift:G.lift,gain:G.gain,sharp:G.sharp,lut:G.lut||"",lutMix:G.lutMix??100}};
    const k=JSON.stringify(look);if(m.look===k)continue;
    if(look.grade.on&&look.grade.lut&&!LUTSENT.has(look.grade.lut)&&X.lutGet){
      try{const L=await X.lutGet(look.grade.lut);if(L&&L.n&&L.data){let b="";const d=L.data;for(let i=0;i<d.length;i+=0x8000)b+=String.fromCharCode.apply(null,d.subarray(i,i+0x8000));
        const r=await cmd({cmd:"lut.put",id:look.grade.lut,n:L.n,data:btoa(b)});if(r.ok)LUTSENT.add(look.grade.lut);}}catch{}}
    const r=await cmd({cmd:"input.look",id:m.eid,look});if(r.ok)m.look=k;}
}
/* the sound: the mixer's channel ("Microphone" in the app: the mixer input) and the master, with their volume, balance, mute and effects */
let sndKey="";
function sendSound(){
  if(!E.ready||!X.mixCfg)return;
  const ch=X.mixCfg("mic")||{},ms=X.mixCfg("master")||{},pure=X.pure();
  const st={ch:{v:ch.v,p:ch.p,m:!!ch.m,fx:X.fxOf("mic")},ms:{v:ms.v,m:!!ms.m,fx:X.fxOf("master")},pure};
  const k=JSON.stringify(st);if(k===sndKey)return;sndKey=k;
  const dB=v=>v>0?20*Math.log10(v/100):-90;
  cmd({cmd:"sound.set",id:"mixer",gainDb:dB(ch.v??100),pan:(ch.p||0)/100,mute:!!ch.m});
  cmd({cmd:"sound.fx",id:"mixer",fx:st.ch.fx,pure});
  cmd({cmd:"sound.master",gainDb:ms.m?-90:dB(ms.v??100)});
  cmd({cmd:"sound.fx",id:"master",fx:st.ms.fx,pure});
}
async function syncInputs(){
  if(!E.ready)return;
  const list=X.inputs(),seen=new Set();
  for(const inp of list){
    seen.add(inp.id);if(E.map.has(inp.id))continue;
    const sp=nativeSpec(inp);
    if(!sp){E.map.set(inp.id,{eid:"",native:false});continue;}
    const eid="in"+inp.id;
    E.map.set(inp.id,{eid,native:true,pending:true});
    // the page lets go of the camera first (on Windows only one program can have it), then the engine opens it
    if(inp.type==="camera"&&inp.stream&&!inp.engineOwned){
      inp.engineOwned=true;inp.engineSince=Date.now();inp.pageStream=inp.stream;
      for(const t of inp.stream.getTracks()){t.onended=null;t.stop();}
      const p=proxyFor(eid);inp.el.srcObject=p.stream;inp.el.play().catch(()=>{});
    }
    const r=await cmd({cmd:"input.add",id:eid,name:inp.name,audio:false,...sp});
    const m=E.map.get(inp.id);if(m)m.pending=false;
    if(!r.ok){toast(`The engine couldn't take “${inp.name}”: ${r.error}`,6000,"warn");if(m)m.native=false;}
  }
  for(const [id,m] of [...E.map])if(!seen.has(id)){E.map.delete(id);if(m.native&&m.eid){cmd({cmd:"input.remove",id:m.eid});PROXY.delete(m.eid);}}
  const ids=[...E.map.values()].filter(m=>m.native).map(m=>m.eid);
  const k=ids.join(",");if(k!==E.prevIds){E.prevIds=k;cmd({cmd:"preview",on:true,fps:15,program:false,preview:false,inputs:ids,tw:480,th:270,q:6});}
}

/* ---------- the sound ---------- */
// the sound input picked in the app (the mixer, or else the microphone); followed when it changes (the list fills in after start-up)
function soundPick(){const mix=$("#streamMixer"),s=$("#micSel"),o=s&&s.selectedOptions[0];return (mix&&mix.value||"")+"|"+(o&&o.value&&o.value!=="__ask"?o.textContent:"");}
let soundKey=null,soundOk=false;
async function setupSound(){
  soundKey=soundPick();
  const mix=$("#streamMixer"),dev=mix&&mix.value?mix.value:"";
  let id="",url="",format="";
  if(dev.startsWith("lavfi:")){format="lavfi";url=dev.slice(6);}
  else if(dev){url=isWin?"audio="+dev:isMac?":"+dev:dev;}
  else{   // no mixer picked: the microphone chosen in the app
    const s=$("#micSel"),o=s&&s.selectedOptions[0];const name=o&&o.value&&o.value!=="__ask"?String(o.textContent||"").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i,"").trim():"";
    if(name)url=isWin?"audio="+name:isMac?":"+name:name;
  }
  if(!url){soundOk=false;setTimeout(()=>{if(E.ready&&!soundOk)toast("The engine has no sound yet: pick the mixer input in Stream settings (or a microphone in the Mixer).",8000,"warn");},8000);return;}
  id="mixer";const r=await cmd({cmd:"sound.add",id,name:dev||"Microphone",url,...(format?{format}:{})});
  soundOk=!!r.ok;sndKey="";
  if(!r.ok)toast("The engine couldn't open the sound: "+r.error,7000,"warn");
}

/* ---------- the program: what is on air goes to the engine as a look ---------- */
function sceneFor(id){const inp=X.byId(id),m=E.map.get(id);if(m&&m.native&&!m.pending&&plain(inp))return {boxes:[{input:m.eid}]};return {boxes:[{input:"page"}]};}
function tick(){
  if(!E.ready)return;
  const tx=X.tx(),target=tx.active?tx.to:X.programId();
  const sc=sceneFor(target),key=JSON.stringify(sc);
  if(tx.active&&!E.txSent){E.txSent=true;E.scene=key;cmd({cmd:"transition",scene:sc,kind:tx.type==="cut"?"cut":"fade",ms:Math.max(100,tx.dur|0)});}
  else if(!tx.active){E.txSent=false;if(key!==E.scene){E.scene=key;cmd({cmd:"cut",scene:sc});}}
  E.pageOn=/"page"/.test(E.scene)||tx.active&&/"page"/.test(JSON.stringify(sceneFor(tx.from)));
}
// the page's program picture (without the overlays: the engine puts those on), only while a page-only source is on air
const PG={c:null,busy:false,last:0};
window.TRMWO_ENG_BASE=src=>{
  if(!E.on||!E.ready||!E.pageOn||PG.busy)return;const t=performance.now();if(t-PG.last<38)return;PG.last=t;   // up to about 25 a second
  if(!PG.c){PG.c=new OffscreenCanvas(src.width,src.height);PG.x=PG.c.getContext("2d",{alpha:false});}
  if(PG.c.width!==src.width||PG.c.height!==src.height){PG.c.width=src.width;PG.c.height=src.height;}
  PG.x.drawImage(src,0,0);PG.busy=true;
  PG.c.convertToBlob({type:"image/jpeg",quality:.9}).then(b=>b.arrayBuffer()).then(a=>{PG.busy=false;sendBin(3,{input:"page"},new Uint8Array(a));},()=>{PG.busy=false;});
};

/* ---------- overlays: drawn by the page on a see-through picture, sent when they change (only the part that changed) ---------- */
const OV={c:null,x:null,s:null,sx:null,prev:null,full:0,vis:false};
function overlays(){
  if(!E.ready)return;
  const W=X.pgm().width,H=X.pgm().height;
  if(!OV.c){OV.c=document.createElement("canvas");OV.x=OV.c.getContext("2d",{willReadFrequently:true});OV.s=document.createElement("canvas");OV.sx=OV.s.getContext("2d",{willReadFrequently:true});}
  if(OV.c.width!==W||OV.c.height!==H){OV.c.width=W;OV.c.height=H;OV.prev=null;}
  const sw=Math.ceil(W/8),sh=Math.ceil(H/8);if(OV.s.width!==sw||OV.s.height!==sh){OV.s.width=sw;OV.s.height=sh;OV.prev=null;}
  OV.x.clearRect(0,0,W,H);
  try{X.drawOverlays(OV.x,W,H);}catch(e){return;}
  OV.sx.clearRect(0,0,sw,sh);OV.sx.drawImage(OV.c,0,0,sw,sh);
  const cur=new Uint32Array(OV.sx.getImageData(0,0,sw,sh).data.buffer);
  let x0=sw,y0=sh,x1=-1,y1=-1,any=false;const prev=OV.prev;
  for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const i=y*sw+x,v=cur[i];if(v)any=true;if(!prev||prev[i]!==v){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}}
  const t=performance.now(),refresh=t-OV.full>3000&&(any||OV.vis);
  if(x1<0&&!refresh)return;
  let rx,ry,rw,rh;
  if(refresh||!prev){rx=0;ry=0;rw=W;rh=H;OV.full=t;}
  else{rx=Math.max(0,x0*8-8)&~1;ry=Math.max(0,y0*8-8)&~1;rw=Math.min(W,(x1+1)*8+8)-rx;rh=Math.min(H,(y1+1)*8+8)-ry;}
  const img=OV.x.getImageData(rx,ry,rw,rh);
  if(sendBin(1,{layer:"main",x:rx,y:ry,w:rw,h:rh,W,H,show:true},img.data))OV.prev=cur;   // not sent (busy line): tried again next time
  OV.vis=any;
}

/* ---------- Mark: the engine keeps the last seconds of the program ready, so a recording can start before the click ---------- */
const markSecs=()=>{const v=+store.get("markPre",30);return [0,10,30].includes(v)?v:30;};
let cfgKey="";
async function sendConfig(){
  if(!E.ready)return;
  const c={kbps:X.streamKbps?X.streamKbps():6000,enc:($("#streamEnc")&&$("#streamEnc").value)==="software"?"software":"auto",ak:+($("#streamAk")&&$("#streamAk").value)||160,secs:markSecs(),w:X.pgm().width,h:X.pgm().height};
  const k=JSON.stringify(c);if(k===cfgKey)return;cfgKey=k;
  await cmd({cmd:"stream.config",video:{kbps:c.kbps,encoder:c.enc},audio:{kbps:c.ak}});
  const r=await cmd({cmd:"preroll",on:c.secs>0,secs:c.secs});E.preroll=r.ok&&c.secs>0?c.secs:0;
}

/* ---------- start, stop ---------- */
let timers=[];
async function setup(){
  const pg=X.pgm();
  await cmd({cmd:"program.size",w:pg.width,h:pg.height,fps:+($("#streamFps")&&$("#streamFps").value)||30});
  await setupSound();
  await cmd({cmd:"input.add",id:"page",name:"This app's picture",kind:"page"});   // for sources only the page has
  E.map.clear();E.prevIds="";E.scene="";
  await syncInputs();
  await cmd({cmd:"overlay.show",id:"main",on:true,z:10});
  sndKey="";LUTSENT.clear();for(const m of E.map.values())m.look="";sendSound();
  cfgKey="";await sendConfig();
}
function start(){
  E.on=true;E.failed=false;connect();
  timers.forEach(clearInterval);timers=[setInterval(tick,33),setInterval(overlays,66),setInterval(syncInputs,2000),setInterval(()=>{sendLooks();if(E.ready&&soundKey!==null&&soundPick()!==soundKey)setupSound();sendSound();},500),setInterval(sendConfig,2000)];
}
function stop(){
  E.on=false;timers.forEach(clearInterval);timers=[];
  try{E.ws&&E.ws.readyState===1&&E.ws.send(JSON.stringify({type:"engine-quit"}));}catch{}
  try{E.ws&&E.ws.close();}catch{}E.ws=null;E.ready=false;setStatus("Off");
  // the cameras come back to the page with a reload (the engine has let go of them)
  if(X.inputs().some(i=>i.engineOwned)){toast("The engine is off. The app reloads in a moment to open the cameras itself again.",4000);setTimeout(()=>location.reload(),3500);}
}

/* ---------- the switch (Stream settings, under the sound route) ---------- */
function ui(){
  const after=$("#streamMixerRow");if(!after||$("#engRow"))return;
  const d=document.createElement("div");d.className="field";d.id="engRow";
  d.innerHTML=`<span>Native engine (test)</span><label class="check"><input type="checkbox" id="engOn"> Cameras, sound, mixing the program, encoding and sending in the native engine (lighter and steadier; the stream carries on even if this window reloads)</label><div class="hint" id="engStatus"></div>
    <label class="field" style="margin-top:6px"><span>Mark starts the recording</span><select class="inp" id="engMark"><option value="30">30 seconds before the click</option><option value="10">10 seconds before the click</option><option value="0">At the click</option></select></label>`;
  after.parentNode.insertBefore(d,after.nextSibling);
  const cb=$("#engOn");cb.checked=E.on;cb.onchange=()=>{E.explicit=true;store.set("engineOn",cb.checked);if(cb.checked){toast("Native engine on: the cameras move to the engine. Their pictures here come from it.",5000);start();}else stop();};
  const mk=$("#engMark");mk.value=String(markSecs());mk.onchange=()=>{store.set("markPre",+mk.value);sendConfig();};
  setStatus(E.on?E.status||"Starting…":"Off");
}
setTimeout(ui,1500);
if(E.on)setTimeout(start,2500);
const api={on:()=>E.on&&E.ready,preroll:()=>E.on&&E.ready?E.preroll||0:0,markSecs,inputStatus:id=>{const m=E.map.get(id);if(!m||!m.native||!E.stats)return null;return (E.stats.inputs||[]).find(x=>x.id===m.eid)||null;},state:()=>({on:E.on,ready:E.ready,status:E.status,map:[...E.map].map(([id,m])=>({id,...m})),scene:E.scene,pageOn:E.pageOn,stats:E.stats,levels:E.levels,hello:E.hello}),
  cmd,start,stop,_overlays:overlays,_tick:tick,_sendLooks:()=>sendLooks(),_testMap:m=>{E.testMap=m;}};
window.TRMWO_ENG=api;return api;
};
