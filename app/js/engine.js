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
// off by default: it is switched on under Stream settings → Advanced; a copy without it (or a computer where it can't start) quietly uses the page
if(!store.get("engOff1473",false)){store.set("engOff1473",true);store.set("engineOn",null);}   // 1.47.13: the engine starts switched off once for everyone (it is still there under Stream settings → Advanced)
const E={on:store.get("engineOn",false)===true,explicit:store.get("engineOn",null)!=null,ws:null,ready:false,hello:null,rid:0,wait:new Map(),map:new Map(),scene:"",txSent:false,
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
  else if(ev.type==="overlay-resync"){OV.prev=null;}
  else if(ev.type==="engine-restarted"){toast("The native engine started again after a problem. Setting it up again…",5000,"warn");E.map.clear();E.scene="";setup();}
  else if(ev.type==="log"&&ev.level!=="info"&&X.logEv)X.logEv("Engine: "+ev.message);
  if(ev.type==="log"&&/can't keep up encoding/.test(ev.message||""))toast("The computer can't encode this picture size fast enough. Use 1080p, or the sound may break up.",12000,"warn");
}
/* ---------- NDI out: with the engine on, the ENGINE sends its own program picture (program size) and the mixer's program sound ---------- */
// ndiOut(true,name) → {ok,error}; the page's own canvas path is used only when the engine is off (see ndiOutStart in index.html)
async function ndiOut(on,name){
  if(!on){const had=E.ndiWant;E.ndiWant=null;if(had&&E.ready)await cmd({cmd:"ndi.out",on:false});return {ok:true};}
  E.ndiWant={name};
  const r=await cmd({cmd:"ndi.out",on:true,name});
  if(!r.ok)E.ndiWant=null;   // the engine said why (for example NDI Tools is not installed); it keeps streaming without NDI
  return r;
}
function setStatus(s){E.status=s;const e=$("#engStatus");if(e)e.textContent=s;}

/* ---------- the engine's small pictures in place of the page's cameras ---------- */
const PROXY=new Map();   // engine input id -> {c, x, stream}
function onBinary(b){
  if(b[0]!==2||b.length<5)return;
  const hl=new DataView(b.buffer,b.byteOffset+1,4).getUint32(0,true);let h;try{h=JSON.parse(new TextDecoder().decode(b.subarray(5,5+hl)));}catch{return;}
  if(String(h.src||"").startsWith("screen:")){screenIn(String(h.src).slice(7),b.subarray(5+hl));return;}   // a full-size picture for a screen window
  const p=PROXY.get(String(h.src||"").replace(/^input:/,""));if(!p||p.busy)return;
  p.busy=true;createImageBitmap(new Blob([b.subarray(5+hl)],{type:"image/jpeg"})).then(img=>{p.busy=false;if(p.c.width!==img.width||p.c.height!==img.height){p.c.width=img.width;p.c.height=img.height;}p.x.drawImage(img,0,0);img.close();},()=>{p.busy=false;});
}
function proxyFor(eid){
  let p=PROXY.get(eid);if(p)return p;
  const c=document.createElement("canvas");c.width=480;c.height=270;const x=c.getContext("2d");x.fillStyle="#000";x.fillRect(0,0,480,270);
  p={c,x,stream:c.captureStream(15),busy:false};PROXY.set(eid,p);return p;
}
/* ---------- screen windows: full-size pictures from the engine, in place of the page's small ones ---------- */
// The engine sends the program (or one clean input) at full size to this page. Each screen window keeps one stable canvas:
// it shows the engine's picture while it is fresh, and the page's own picture if the engine's goes quiet (a screen never goes black).
const SCRF=new Map();   // feed id -> {bm, t, busy}
const SCR=new Map();    // picture key ("pgm", "in:3") -> {c, x, page, use, drawn}
function screenIn(fid,jpeg){
  let f=SCRF.get(fid);if(!f){f={bm:null,t:0,busy:false};SCRF.set(fid,f);}
  if(f.busy)return;f.busy=true;   // one picture decoded at a time; a newer one follows
  createImageBitmap(new Blob([jpeg],{type:"image/jpeg"})).then(bm=>{f.busy=false;const o=f.bm;f.bm=bm;f.t=performance.now();if(o)o.close();},()=>{f.busy=false;});
}
function screenFeedId(src){
  if(store.get("engScreens",false)!==true)return null;   // screens use the page's own picture unless this is switched on (the engine's JPEG copy made projectors stutter)
  if(src==="pgm")return "program";
  const m=/^in:(\d+)$/.exec(src||"");if(!m)return null;
  const mm=E.map.get(+m[1]);return mm&&mm.native&&!mm.pending?"input:"+mm.eid:null;
}
function screenDraw(s){
  const t=performance.now();if(t-s.drawn<6)return;s.drawn=t;
  const f=SCRF.get(s.fid);let src=s.page,w=0,h=0;
  if(f&&f.bm&&t-f.t<500){src=f.bm;w=f.bm.width;h=f.bm.height;}else{w=s.page.width;h=s.page.height;}
  if(!w||!h)return;
  if(s.c.width!==w||s.c.height!==h){s.c.width=w;s.c.height=h;}
  try{s.x.drawImage(src,0,0,w,h);}catch{}
}
function screenCanvas(key,page){
  const fid=E.on&&E.ready?screenFeedId(key):null;
  if(!fid)return page;   // the engine is off, or the page has the only copy: as before
  let s=SCR.get(key);
  if(!s){const c=document.createElement("canvas");c.width=page.width;c.height=page.height;const h=X.hold&&X.hold();if(h)h.appendChild(c);s={c,x:c.getContext("2d",{alpha:false}),page,fid,use:0,drawn:-1e9};SCR.set(key,s);}
  s.page=page;s.fid=fid;s.use=performance.now();screenDraw(s);return s.c;
}
function screenTick(){   // every frame, from the page's draw loop: the screens that are in use stay current (also the ones fed by a video stream)
  const t=performance.now();
  for(const s of SCR.values())if(t-s.use<3000){screenDraw(s);}
}
let screenKey="";
function screenSync(){   // tell the engine which pictures the open screens need, and how big (only when that changes)
  if(!E.ready)return;
  const want=new Map(),pw=X.pgm().width,ph=X.pgm().height;
  for(const o of (X.openScreens?X.openScreens():[])){
    const fid=screenFeedId(o.src);if(!fid)continue;
    const [w,h]=o.size==="src"||!o.size?[pw,ph]:String(o.size).split("x").map(Number);
    const a=want.get(fid)||{id:fid,w:0,h:0,fps:0,q:4};a.w=Math.max(a.w,w||pw);a.h=Math.max(a.h,h||ph);a.fps=Math.max(a.fps,o.fps||30);want.set(fid,a);
  }
  const feeds=[...want.values()],k=JSON.stringify(feeds);
  if(k===screenKey)return;screenKey=k;
  cmd({cmd:"screen.set",feeds}).then(r=>{if(!r.ok)screenKey="";});
}
// what the engine can open itself, and how
function nativeSpec(inp){
  if(inp.phoneName||String(inp.deviceId||"").startsWith("phone-"))return null;   // a phone camera comes over the network to this page: only the page has it
  if(inp.bmd)return {kind:"listen",url:`rtmp://0.0.0.0:${inp.bmd.port}/live/${inp.bmd.key}`,audio:false};   // the phone (Blackmagic Camera): the engine listens, its sound stays off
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
  return !(F.mo&&F.mo!=="none")&&!(F.fx&&F.fx!=="none")&&!(inp._trk&&inp._trk.on)&&!(window.TRMWO_FZ&&window.TRMWO_FZ.active(inp))&&!G.key&&!inp._fl;}   // (fixed zoom, js/fixedzoom.js, is drawn by the page too)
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
    if(inp.bmd){const p=proxyFor(eid);inp.el.srcObject=p.stream;inp.el.play().catch(()=>{});}   // the tile shows the engine's small copy, as a camera's does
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
function soundPick(){const mix=$("#streamMixer"),s=$("#micSel"),o=s&&s.selectedOptions[0];return store.get("sndRate","")+"/"+store.get("sndCh","")+"/"+store.get("sndBits","")+"|"+(mix&&mix.value||"")+"|"+(o&&o.value&&o.value!=="__ask"?o.textContent:"");}
let soundKey=null,soundOk=false;
/* Windows renames a USB device by port ("Microphone (UMC204HD 192k)", "(2- UMC204HD 192k)", "(5- …)") and the app's list keeps the name from when it was
 * plugged in: the engine must ask for the name Windows lists right now, or it can't open the device (I/O error). */
const dsKey=t=>String(t||"").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i,"").replace(/^(default|communications)\s*-\s*/i,"").replace(/\(\s*\d+\s*-\s*/,"(").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
async function dshowName(n){if(!isWin||!n)return n;try{const r=await fetch(X.helperHttp()+"/mixer-inputs",{cache:"no-store"}),j=r.ok?await r.json():null,L=((j&&j.inputs)||[]).map(x=>x.name),k=dsKey(n),hit=L.find(x=>dsKey(x)===k);if(hit&&hit!==n)console.log("engine sound: using Windows' current name",hit);return hit||n;}catch{return n;}}
async function setupSound(){
  soundKey=soundPick();
  const mix=$("#streamMixer"),dev=mix&&mix.value?mix.value:"";
  let id="",url="",format="";
  if(dev.startsWith("lavfi:")){format="lavfi";url=dev.slice(6);}
  else if(dev){const dn=await dshowName(dev);url=isWin?"audio="+dn:isMac?":"+dev:dev;}
  else{   // no mixer picked: the microphone chosen in the app
    const s=$("#micSel"),o=s&&s.selectedOptions[0];const name=o&&o.value&&o.value!=="__ask"?String(o.textContent||"").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i,"").trim():"";
    if(name){const dn=await dshowName(name);url=isWin?"audio="+dn:isMac?":"+name:name;}
  }
  if(!url){soundOk=false;setTimeout(()=>{if(E.ready&&!soundOk)toast("The engine has no sound yet: pick the mixer input in Stream settings (or a microphone in the Mixer).",8000,"warn");},8000);return;}
  id="mixer";const fo={},rt=+store.get("sndRate","")||0,ch=+store.get("sndCh","")||0,bt=+store.get("sndBits","")||0;if(!format&&isWin){if(rt)fo.sample_rate=String(rt);if(ch)fo.channels=String(ch);if(bt)fo.sample_size=String(bt);}
  const r=await cmd({cmd:"sound.add",id,name:dev||"Microphone",url,...(format?{format}:{}),...(Object.keys(fo).length?{opts:fo}:{})});
  soundOk=!!r.ok;sndKey="";
  if(!r.ok)toast("The engine couldn't open the sound: "+r.error,7000,"warn");
}

/* ---------- RS's own sound (videos, songs, sound effects) as an extra sound input. Off by default; the mixer's input is not touched ---------- */
// The page's own media goes to a side bus (audio.pcBus), after each fader and "follows program" gate; it never reaches the page's master.
// A small worklet turns it into 20 ms blocks, resampled to 48 kHz, sent to the engine as binary type 4. The engine locks its own clock to it.
const pcOn=()=>store.get("engPc",false)===true;
const PC_CODE=`class P extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2*1024);this.n=0;}
process(i){const x=i[0];if(!x||!x.length)return true;const l=x[0],r=x[1]||x[0];
  for(let k=0;k<l.length;k++){this.b[2*this.n]=l[k];this.b[2*this.n+1]=r[k];if(++this.n>=this.b.length/2){this.port.postMessage(this.b.slice(0));this.n=0;}}return true;}}
registerProcessor("trmwo-pcbus",P);`;
const PC={node:null,mute:null,ctx:null,added:false,rate:48000,prev:[0,0],pos:0,sent:0,starting:false};
function pcSend(o){if(o.length&&E.ready)sendBin(4,{id:"pc",rate:48000},o);}
function pcFeed(buf){   // interleaved stereo at the page's rate -> 48 kHz (a straight-line fit between neighbours is plenty for effects and videos)
  const R=PC.rate;if(R===48000){pcSend(buf);return;}
  const n=buf.length/2,step=R/48000,o=new Float32Array(Math.ceil((n+1)/step)*2+4);let p=PC.pos,k=0;
  while(p<n-1){const i=Math.floor(p),f=p-i,a0=i<0?PC.prev[0]:buf[2*i],a1=i<0?PC.prev[1]:buf[2*i+1],b0=buf[2*(i+1)],b1=buf[2*(i+1)+1];o[k++]=a0+(b0-a0)*f;o[k++]=a1+(b1-a1)*f;p+=step;}
  PC.prev=[buf[2*n-2],buf[2*n-1]];PC.pos=p-n;pcSend(o.subarray(0,k));
}
async function pcStart(){
  if(PC.node||PC.starting)return;
  try{X.ensureAudio();}catch{}
  const A=X.audio&&X.audio();if(!A||!A.ctx||!A.pcBus||!A.ctx.audioWorklet)return;
  PC.starting=true;
  try{
    const ctx=A.ctx;PC.rate=Math.round(ctx.sampleRate)||48000;
    if(PC.ctx!==ctx){const url=URL.createObjectURL(new Blob([PC_CODE],{type:"text/javascript"}));try{await ctx.audioWorklet.addModule(url);PC.ctx=ctx;}finally{URL.revokeObjectURL(url);}}
    const node=new AudioWorkletNode(ctx,"trmwo-pcbus",{numberOfInputs:1,numberOfOutputs:1,channelCount:2,channelCountMode:"explicit",outputChannelCount:[1]});
    const mute=ctx.createGain();mute.gain.value=0;
    node.port.onmessage=e=>pcFeed(new Float32Array(e.data));
    A.pcBus.connect(node);node.connect(mute);mute.connect(ctx.destination);
    PC.node=node;PC.mute=mute;PC.pos=0;PC.prev=[0,0];
  }catch(e){console.warn(e);}finally{PC.starting=false;}
}
function pcStop(){
  const A=X.audio&&X.audio();
  if(PC.node){try{PC.node.port.onmessage=null;A&&A.pcBus&&A.pcBus.disconnect(PC.node);PC.node.disconnect();PC.mute.disconnect();}catch{}PC.node=null;PC.mute=null;}
  if(PC.added){PC.added=false;if(E.ready)cmd({cmd:"sound.remove",id:"pc"});}
}
// a live sound input that is the same device the engine captures itself (the stream mixer, or the microphone chosen in the app) is kept off the side bus
const nm=t=>String(t||"").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i,"").replace(/^(default|communications)\s*-\s*/i,"").replace(/\(\s*\d+\s*-\s*/,"(").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
function pcGates(){
  const mix=$("#streamMixer"),mic=$("#micSel"),mo=mic&&mic.selectedOptions[0];
  const mine=[mix&&mix.value&&!mix.value.startsWith("lavfi:")?mix.selectedOptions[0]&&mix.selectedOptions[0].textContent:"",mo&&mo.value&&mo.value!=="__ask"?mo.textContent:""].map(nm).filter(x=>x.length>2);
  for(const inp of X.inputs?X.inputs():[]){
    if(!inp.pcg||inp.type!=="audioin")continue;
    const l=nm(inp.devLabel||inp.name),same=mine.some(m=>l&&(l.includes(m)||m.includes(l)));
    const g=same?0:1;if(inp.pcg.gain.value!==g)inp.pcg.gain.value=g;
  }
}
async function pcSync(){   // every half second: follows the tick box, and is set up again when the engine starts again
  if(!E.ready||!E.on)return;
  try{pcGates();}catch{}
  if(!pcOn()){if(PC.node||PC.added)pcStop();return;}
  if(!PC.added){const r=await cmd({cmd:"sound.add",id:"pc",kind:"page",name:"RS media"});if(!r.ok)return;PC.added=true;}
  if(!PC.node)await pcStart();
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
// "live" (the default): the seconds are only kept while the stream is going out, where they cost nothing extra (the stream's own encode is shared).
// "always": kept from the start, which keeps one more encode running all the time (heavy on a computer without a graphics chip).
const markWhen=()=>store.get("markWhen","live")==="always"?"always":"live";
const progFps=()=>+($("#streamFps")&&$("#streamFps").value)||30;
let cfgKey="",sizeKey="",preKey="";
async function sendConfig(){
  if(!E.ready)return;
  const live=!!(X.isLive&&X.isLive());
  bigCheck(live);
  const c={kbps:X.streamKbps?X.streamKbps():6000,enc:($("#streamEnc")&&$("#streamEnc").value)==="software"?"software":"auto",ak:192,w:X.pgm().width,h:X.pgm().height,fps:progFps()};
  const sz=c.w+"x"+c.h+"@"+c.fps;
  if(sz!==sizeKey&&!live){sizeKey=sz;await cmd({cmd:"program.size",w:c.w,h:c.h,fps:c.fps});}   // a size chosen after the engine started (not while live: the stream keeps its size)
  const k=JSON.stringify(c);
  if(k!==cfgKey){cfgKey=k;await cmd({cmd:"stream.config",video:{kbps:c.kbps,encoder:c.enc},audio:{kbps:c.ak}});}
  // the kept seconds are asked for after the stream's settings, so they share the stream's encoder
  const secs=markSecs(),want=secs>0&&(markWhen()==="always"||live)?secs:0,pk=want+"|"+k+"|"+sizeKey;
  if(pk!==preKey){preKey=pk;const r=await cmd({cmd:"preroll",on:want>0,secs:want});E.preroll=r.ok&&want>0?want:0;E.preEnc=r.ok&&want>0?r.encoder:"";markNote();}
}
// a picture bigger than 1080p with no graphics encoder: the processor has to do it, and it may fall behind (and spoil the sound)
function bigWarn(){
  const hw=E.hello&&E.hello.encoders&&E.hello.encoders.hw,h=X.pgm().height;
  return E.ready&&h>1080&&!hw?"This computer has no graphics encoder. A picture bigger than 1080p on the processor can fall behind and spoil the sound. Use 1080p.":"";
}
let bigToldAt=0;
function bigCheck(live){
  const w=bigWarn(),e=$("#engWarn");if(e)e.textContent=w;
  if(w&&live&&Date.now()-bigToldAt>600000){bigToldAt=Date.now();toast(w,12000,"warn");}
}
// what the kept seconds cost, in plain words, next to the Mark setting
function markNote(){
  const e=$("#engMarkNote");if(!e)return;const secs=markSecs(),hw=E.hello&&E.hello.encoders&&E.hello.encoders.hw;
  const cost=hw?"It uses the graphics chip ("+hw+"), so it is light.":"This computer has no graphics encoder, so it uses the processor.";
  e.textContent=secs<=0?"Mark starts the recording at the click.":markWhen()==="always"?"The last "+secs+" s are always kept ready. "+cost:"The last "+secs+" s are kept while you are live. If you press Mark before going live, the recording starts at the click.";
}

/* ---------- start, stop ---------- */
let timers=[];
async function setup(){
  const pg=X.pgm();
  sizeKey=pg.width+"x"+pg.height+"@"+progFps();await cmd({cmd:"program.size",w:pg.width,h:pg.height,fps:progFps()});
  await setupSound();
  await cmd({cmd:"input.add",id:"page",name:"This app's picture",kind:"page"});   // for sources only the page has
  E.map.clear();E.prevIds="";E.scene="";
  await syncInputs();
  await cmd({cmd:"overlay.show",id:"main",on:true,z:10});
  if(E.ndiWant)cmd({cmd:"ndi.out",on:true,name:E.ndiWant.name});   // the engine started again: NDI goes on again
  sndKey="";LUTSENT.clear();for(const m of E.map.values())m.look="";sendSound();
  cfgKey="";preKey="";screenKey="";PC.added=false;await sendConfig();screenSync();
}
function start(){
  E.on=true;E.failed=false;connect();
  timers.forEach(clearInterval);timers=[setInterval(tick,33),setInterval(overlays,66),setInterval(syncInputs,2000),setInterval(()=>{sendLooks();if(E.ready&&soundKey!==null&&soundPick()!==soundKey)setupSound();sendSound();},500),setInterval(sendConfig,2000),setInterval(screenSync,1000),setInterval(pcSync,500)];
}
function stop(){
  E.on=false;if(E.ndiWant){E.ndiWant=null;const c=$("#ndiOutPgm");if(c&&c.checked){c.checked=false;toast("The engine is off, so its NDI output is off. Tick NDI Program again to send from the app.",6000,"warn");}}
  pcStop();timers.forEach(clearInterval);timers=[];
  try{E.ws&&E.ws.readyState===1&&E.ws.send(JSON.stringify({type:"engine-quit"}));}catch{}
  try{E.ws&&E.ws.close();}catch{}E.ws=null;E.ready=false;setStatus("Off");
  // the cameras come back to the page with a reload (the engine has let go of them)
  if(X.inputs().some(i=>i.engineOwned)){toast("The engine is off. The app reloads in a moment to open the cameras itself again.",4000);setTimeout(()=>location.reload(),3500);}
}

/* ---------- the switch (Stream settings, under the sound route) ---------- */
function ui(){
  const after=$("#advEngineSlot");if(!after||$("#engRow"))return;
  const d=document.createElement("div");d.className="field";d.id="engRow";
  d.innerHTML=`<span>Native engine (test)</span><label class="check"><input type="checkbox" id="engOn"> Cameras, sound, mixing the program, encoding and sending in the native engine (lighter and steadier; the stream carries on even if this window reloads)</label><div class="hint" id="engStatus"></div><div class="hint" id="engWarn" style="color:var(--bad)"></div>
    <label class="field" style="margin-top:6px"><span>Mark starts the recording</span><select class="inp" id="engMark"><option value="30">30 seconds before the click</option><option value="10">10 seconds before the click</option><option value="0">At the click</option></select></label><div class="hint" id="engMarkNote"></div>
    <label class="check" style="margin-top:6px"><input type="checkbox" id="engPc"> Also put the sound of RS's cameras, videos, NDI, screens, songs, sound effects and extra sound inputs on the engine's master clock</label><div class="hint">Off by default. If this computer's own sound already goes into the mixer by a cable, it will be heard twice. Leave this off then.</div>`;
  after.parentNode.insertBefore(d,after.nextSibling);
  const cb=$("#engOn");cb.checked=E.on;cb.onchange=()=>{E.explicit=true;store.set("engineOn",cb.checked);if(cb.checked){toast("Native engine on: the cameras move to the engine. Their pictures here come from it.",5000);start();}else stop();};
  const mk=$("#engMark");mk.value=String(markSecs());mk.onchange=()=>{store.set("markPre",+mk.value);sendConfig();markNote();};
  const pcb=$("#engPc");pcb.checked=pcOn();pcb.onchange=()=>{store.set("engPc",pcb.checked);pcSync();};
  markNote();
  setStatus(E.on?E.status||"Starting…":"Off");
}
setTimeout(ui,1500);
if(E.on)setTimeout(start,2500);
const api={release:async id=>{const m=E.map.get(id);if(!m||!m.native||!m.eid)return;E.map.delete(id);PROXY.delete(m.eid);if(E.ready)await cmd({cmd:"input.remove",id:m.eid});},pcGates,on:()=>E.on&&E.ready,ndiOut,ndiOn:()=>!!E.ndiWant,preroll:()=>E.on&&E.ready?E.preroll||0:0,markSecs,inputStatus:id=>{const m=E.map.get(id);if(!m||!m.native||!E.stats)return null;return (E.stats.inputs||[]).find(x=>x.id===m.eid)||null;},state:()=>({on:E.on,ready:E.ready,status:E.status,map:[...E.map].map(([id,m])=>({id,...m})),scene:E.scene,pageOn:E.pageOn,stats:E.stats,levels:E.levels,hello:E.hello}),
  screenCanvas,screenTick,screenInfo:()=>[...SCRF].map(([k,f])=>({id:k,w:f.bm?f.bm.width:0,age:Math.round(performance.now()-f.t)})),cmd,start,stop,_overlays:overlays,_tick:tick,_sendLooks:()=>sendLooks(),_testMap:m=>{E.testMap=m;}};
window.TRMWO_ENG=api;return api;
};
