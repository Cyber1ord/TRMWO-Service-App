/* Revival Studio: follow a person (auto camera tracking)
 * Loaded before the app (see index.html). The app calls TRMWO_tracking() once.
 * The operator opens the person button on a camera, sees the live picture with a box round every face, and clicks the person to follow.
 * Two ways to follow, chosen per camera:
 *   Digital: the picture crops and pans smoothly so the person stays framed (works with any camera, nothing to install).
 *   PTZ: the stream helper turns a motorised camera (ONVIF or VISCA over the network) so the person stays framed.
 * People are found with the small offline face finder already used by Smart Clips (vendor/faceapi). Nobody is ever sent anywhere.
 * To tell two people apart the colour of the clothes under the face is remembered; if the person leaves the picture the camera holds,
 * then slowly widens, and picks the person up again only if the same face and clothes come back (it never jumps to a stranger).
 * drawFramed() in index.html asks live(inp) each frame for where to look. */
window.TRMWO_tracking=function(X){
const store=X.store,$=X.$,toast=(...a)=>X.toast(...a);
const MEM=store.get("trk",{});
const LEVEL={tight:.24,medium:.16,wide:.11},LEVELN={tight:"Close: head and shoulders",medium:"Medium: waist up",wide:"Wide: most of the body"};
const DEF={level:"medium",maxz:2.5,mode:"digital",light:"off",ptz:{proto:"onvif",host:"",port:"",user:"",pass:""}};
const cfgOf=i=>{const m=MEM[X.key(i)]||{};return {...DEF,...m,ptz:{...DEF.ptz,...(m.ptz||{})}};};
const cfgSave=(i,c)=>{MEM[X.key(i)]=c;store.set("trk",MEM);};
let fa=null,faState=0,cv=null,cx=null;
function load(){if(fa||faState===1)return;faState=1;
  const ready=async()=>{try{await faceapi.nets.tinyFaceDetector.loadFromUri("vendor/faceapi");fa=faceapi;cv=document.createElement("canvas");cx=cv.getContext("2d",{willReadFrequently:true});faState=2;}catch{faState=3;}};
  if(window.faceapi){ready();return;}
  const s=document.createElement("script");s.src="vendor/faceapi/face-api.js";s.onload=ready;s.onerror=()=>{faState=3;};document.head.appendChild(s);}
/* look for faces inside one region of the camera picture (x, y, width, height as 0..1 of the picture), drawn square at S pixels so a small
 * face in a wide shot is still big enough for the finder. Every face comes back as 0..1 of the whole picture, with the colour of the
 * clothes under it. */
let chain=Promise.resolve();
const DBG={start:0,end:0,ms:0,err:0,last:""};
function scan(...a){const r=chain.then(async()=>{DBG.start++;const t=performance.now();try{return await scan1(...a);}catch(e){DBG.err++;DBG.last=String(e&&e.message||e);throw e;}finally{DBG.end++;DBG.ms=Math.round(performance.now()-t);}});chain=r.catch(()=>{});return r;}   // one look at a time: they share one small canvas
async function scan1(v,rx,ry,rw,rh,S,sc){
  const vw=v.videoWidth,vh=v.videoHeight,pw=rw*vw,ph=rh*vh,k=S/Math.max(pw,ph),cw=Math.max(32,Math.round(pw*k)),ch=Math.max(32,Math.round(ph*k));
  if(!vw||!vh)return [];   // the camera was closed while this look was waiting its turn
  cv.width=cw;cv.height=ch;cx.drawImage(v,rx*vw,ry*vh,pw,ph,0,0,cw,ch);
  const det=await fa.detectAllFaces(cv,new fa.TinyFaceDetectorOptions({inputSize:Math.max(160,Math.min(512,Math.ceil(Math.max(cw,ch)/32)*32)),scoreThreshold:sc||.4}));
  const px=cx.getImageData(0,0,cw,ch).data;
  return det.map(d=>{const b=d.box,x0=Math.max(0,Math.floor(b.x)),x1=Math.min(cw-1,Math.ceil(b.x+b.width)),y0=Math.min(ch-2,Math.floor(b.y+b.height*1.25)),y1=Math.min(ch-1,Math.ceil(b.y+b.height*2.4));
    let r=0,g=0,bl=0,n=0;for(let y=y0;y<y1;y+=2)for(let x=x0;x<x1;x+=2){const q=(y*cw+x)*4;r+=px[q];g+=px[q+1];bl+=px[q+2];n++;}
    let L=0,m=0;const fx0=Math.max(0,Math.floor(b.x+b.width*.2)),fx1=Math.min(cw-1,Math.ceil(b.x+b.width*.8)),fy0=Math.max(0,Math.floor(b.y+b.height*.2)),fy1=Math.min(ch-1,Math.ceil(b.y+b.height*.8));
    for(let y=fy0;y<fy1;y+=2)for(let x=fx0;x<fx1;x+=2){const q=(y*cw+x)*4;L+=.2126*px[q]+.7152*px[q+1]+.0722*px[q+2];m++;}   // how bright the middle of the face is
    return {cx:rx+(b.x+b.width/2)/cw*rw,cy:ry+(b.y+b.height/2)/ch*rh,w:b.width/cw*rw,h:b.height/ch*rh,col:n?[r/n,g/n,bl/n]:null,lum:m?L/m/255:null};});
}
const okVid=inp=>{const v=inp.el;return fa&&v&&v.tagName==="VIDEO"&&v.readyState>=2&&v.videoWidth?v:null;};
/* the whole picture, in four overlapping squares, so a person far from the camera is still found (used to choose, and to find someone again) */
async function detect(inp,hint,quick,abort){const v=okVid(inp);if(!v)return null;DBG.det=(DBG.det||0)+1;const asp=v.videoWidth/v.videoHeight;let out=[];
  for(const rh of quick?[.62]:hint?[.62,Math.max(.3,Math.min(.5,hint*5))]:[.62,.38]){   /* when the size of the person is known, only squares of the right size are tried */   // first four big squares; if nobody is found, nine smaller ones (finds people far from the camera)
    const rw=Math.min(1,rh/asp),ys=rh>.5?[0,1-rh]:[0,(1-rh)/2,1-rh],xs=rw>=1?[0]:rh>.5?[0,1-rw]:[0,(1-rw)/2,1-rw];
    for(const ry of ys)for(const rx of xs){if(abort&&abort())return out;for(const f of await scan(v,rx,ry,rw,rh,448,rh>.5?.4:.25))
      if(!out.some(o=>Math.hypot(o.cx-f.cx,o.cy-f.cy)<Math.max(o.w,f.w)*.6))out.push(f);}
    if(out.length)break;}
  DBG.detEnd=(DBG.detEnd||0)+1;return out;}
/* just around the person being followed: much cheaper and sees them even when they are small */
async function detectNear(inp,s){const v=okVid(inp);if(!v)return null;const asp=v.videoWidth/v.videoHeight;
  const rh=Math.max(.3,Math.min(1,s.h*4.5)),rw=Math.min(1,rh/asp),rx=Math.max(0,Math.min(1-rw,s.cx-rw/2)),ry=Math.max(0,Math.min(1-rh,s.cy-rh/2));
  return scan(v,rx,ry,rw,rh,416,.25);}
const cd=(a,b)=>a&&b?Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]):15;
function match(T,faces){const lost=T.lostMs>3000,near=faces.filter(f=>Math.hypot(f.cx-T.s.cx,f.cy-T.s.cy)<.3);
  if(!lost&&near.length===1&&Math.abs(near[0].h/T.s.h-1)<.8)return near[0];   // only one face where the person was: that is them
  let best=null,bc=9;
  for(const f of lost?faces:near){const d=Math.hypot(f.cx-T.s.cx,f.cy-T.s.cy),col=cd(f.col,T.s.col);if(lost&&col>35)continue;   // after a long gap only the same clothes count
    const c=d/.25+Math.abs(f.h/T.s.h-1)*.8+Math.min(1.5,col/30);if(c<bc){bc=c;best=f;}}
  return bc<(lost?1.4:1.8)?best:null;}
/* where the picture should look, eased so it moves like a careful camera operator */
function ease(T,dt){const k=(t)=>1-Math.exp(-dt/t);
  const dead=.035/Math.max(1,T.z);
  if(Math.abs(T.tu-T.u)>dead||T.moving){T.u+=(T.tu-T.u)*k(.7);T.moving=Math.abs(T.tu-T.u)>dead*.3;}
  if(Math.abs(T.tv-T.v)>dead||T.movingV){T.v+=(T.tv-T.v)*k(.7);T.movingV=Math.abs(T.tv-T.v)>dead*.3;}
  T.z+=(T.tz-T.z)*k(1.3);}
function live(inp){const T=inp._trk;if(!T||!T.on||T.mode!=="digital"||!T.s)return null;
  const t=X.now(),dt=Math.min(.2,Math.max(0,(t-(T.t0||t))/1000));T.t0=t;ease(T,dt);return {u:T.u,v:T.v,z:T.z,ty:T.ty||.5};}
/* PTZ: send the helper a turning speed from how far the person is from the framing spot */
const sent={};
function ptzSend(inp,c,pan,tilt,zoom){const key=X.key(inp),s=JSON.stringify([pan,tilt,zoom]);const now=Date.now(),old=sent[key]||{s:"",t:0};
  if(old.s===s&&now-old.t<1500)return;if(old.s!==s&&now-old.t<180)return;sent[key]={s,t:now};
  fetch("/ptz",{method:"POST",headers:{"content-type":"application/json","x-trmwo":"ptz"},body:JSON.stringify({...c.ptz,pan,tilt,zoom})}).then(r=>r.json()).then(j=>{if(j&&j.error&&!sent[key].err){sent[key].err=1;toast("The camera did not answer: "+j.error,7000);}}).catch(()=>{});}
function ptzStop(inp){const c=cfgOf(inp);if(c.mode==="ptz"&&c.ptz.host){sent[X.key(inp)]={s:"",t:0};fetch("/ptz",{method:"POST",keepalive:true,headers:{"content-type":"application/json","x-trmwo":"ptz"},body:JSON.stringify({...c.ptz,pan:0,tilt:0,zoom:0})}).catch(()=>{});}}
function ptzStep(inp,T,c){const sp=(e,dz,k)=>Math.abs(e)<dz?0:Math.max(-1,Math.min(1,(e-Math.sign(e)*dz)*k));
  const q=v=>Math.round(v*20)/20,ty=.38,pan=q(sp(T.s.cx-.5,.06,3.2)),tilt=q(-sp(T.s.cy-ty,.07,3.2)),want=LEVEL[c.level],zoom=q(sp(want-T.s.h,.025,10));   /* steps of 0.05 so the camera is not sent a new number every time */
  if(T.lostMs>1500)return ptzSend(inp,c,0,0,0);ptzSend(inp,c,pan,tilt,zoom);}
/* ---------- keep the face well lit ----------
 * The brightness of the face is measured on the camera picture as it arrives (before any grading), so the change never feeds back on itself.
 * Only a face that is clearly too dark is lifted: darker than a floor, or much darker than the rest of the picture (a preacher in front of a
 * bright screen or window). A face that is simply dark-skinned and well lit is left alone. The lift is a mid-tone (gamma) lift, so black stays
 * black and a bright screen behind does not turn white. */
const LIGHT={gentle:{floor:.22,ratio:.5,max:45},normal:{floor:.28,ratio:.6,max:70},strong:{floor:.34,ratio:.7,max:100}};
const LIGHTN={off:"Off",gentle:"Gentle",normal:"Normal",strong:"Strong"};
let lc=null,lx=null;
function frameLum(v){if(!lc){lc=document.createElement("canvas");lc.width=32;lc.height=18;lx=lc.getContext("2d",{willReadFrequently:true});}
  try{const d=window.TRMWO_BAL?window.TRMWO_BAL.tiny(v,32,18):(lx.drawImage(v,0,0,32,18),lx.getImageData(0,0,32,18).data);let L=0;for(let i=0;i<d.length;i+=4)L+=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];return L/(d.length/4)/255;}catch{return null;}}
function lightFrom(inp,face){const c=cfgOf(inp),P=LIGHT[c.light];const S=inp._fl||(inp._fl={gam:0,tg:0,t0:0});
  if(!P){S.tg=0;return;}
  if(!face||face.lum==null){if(Date.now()-(S.seen||0)>4000)S.tg=0;return;}
  S.seen=Date.now();const v=inp.el,fl=v?frameLum(v):null,L=Math.max(.02,Math.min(.98,face.lum));
  const want=Math.min(.5,Math.max(P.floor,fl!=null?fl*P.ratio:0));
  if(L>=want-.015){S.tg=0;S.faceL=L;S.want=want;return;}
  const ga=Math.log2(Math.log(L)/Math.log(want));   // the mid-tone lift that brings the face to the level wanted
  S.tg=Math.max(0,Math.min(P.max,ga*100));S.faceL=L;S.want=want;}
function light(inp){const S=inp._fl;if(!S)return 0;const t=X.now(),dt=Math.min(.2,Math.max(0,(t-(S.t0||t))/1000));S.t0=t;
  S.gam+=(S.tg-S.gam)*(1-Math.exp(-dt/1.2));if(Math.abs(S.gam)<.5&&S.tg===0)S.gam=0;return S.gam;}
function lightTick(){if(faState!==2)return;
  for(const inp of X.inputs()){const c=cfgOf(inp);if(c.light==="off"||!LIGHT[c.light]){if(inp._fl)inp._fl.tg=0;continue;}   // switched off: ease back to the plain picture
    if(!(inp.id===X.programId()||inp.id===X.previewId()))continue;
    const T=inp._trk;if(T&&T.on)continue;   // while following, the follower measures the face it follows
    const S=inp._fl||(inp._fl={gam:0,tg:0,t0:0});if(S.busy||Date.now()-(S.at||0)<1000)continue;S.busy=true;S.at=Date.now();
    detect(inp,S.h).then(fs=>{S.busy=false;if(!fs)return;const big=fs.sort((a,b)=>b.h-a.h)[0];if(big)S.h=big.h;lightFrom(inp,big||null);}).catch(()=>{S.busy=false;});}
}
setInterval(lightTick,500);
/* the finder loop */
function tick(){if(faState!==2)return;
  for(const inp of X.inputs()){const T=inp._trk;if(!T||!T.on||T.busy)continue;
    if(!(inp.id===X.programId()||inp.id===X.previewId()||T.mode==="ptz"))continue;
    T.busy=true;const near=T.s&&(T.lostMs||0)<1500;if(!near&&Date.now()-(T.fullAt||0)<1200){T.busy=false;continue;}T.fullAt=Date.now();
    (near?detectNear(inp,T.s):detect(inp,T.s&&T.s.h)).then(faces=>{T.busy=false;if(!faces||!T.on)return;const t=Date.now(),dt=T.last?t-T.last:0;T.last=t;
      const f=T.s?match(T,faces):null;
      if(f){T.s={cx:T.s.cx*.45+f.cx*.55,cy:T.s.cy*.45+f.cy*.55,h:T.s.h*.6+f.h*.4,col:f.col&&T.s.col?T.s.col.map((x,i)=>x*.9+f.col[i]*.1):T.s.col||f.col};T.lostMs=0;T.seenAt=Date.now();T.warned=false;
        const c=cfgOf(inp);T.tz=Math.max(1,Math.min(+c.maxz,LEVEL[c.level]/Math.max(.03,T.s.h)));
        T.tu=T.s.cx;T.tv=T.s.cy;if(T.mode==="digital"){const k=Math.min(1,(T.tz-1)/.5);T.tv=T.s.cy;T.ty=.5-.14*k;}
        if(T.mode==="ptz")ptzStep(inp,T,c);lightFrom(inp,f);}
      else{lightFrom(inp,null);T.lostMs=Date.now()-(T.seenAt||t);
        if(T.lostMs>8000){T.tz=1;T.tu=.5;T.tv=.5;T.ty=.5;}   // gone for a while: widen out to the whole picture
        if(T.lostMs>1500&&!T.warned){T.warned=true;toast("Lost the person on "+inp.name+": holding, and picking them up again if they come back.",4500);}
        if(T.mode==="ptz")ptzStep(inp,T,cfgOf(inp));}
    }).catch(()=>{T.busy=false;});}
}
setInterval(tick,150);
/* the person picker (dialog) */
let dlg=null,cur=null,timer=0,faces=[],busy=false;
function css(){if(document.getElementById("trkCss"))return;const s=document.createElement("style");s.id="trkCss";s.textContent=
".tile .trk{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;width:24px;height:22px;padding:0;background:#000;border:1px solid var(--line-2);border-radius:5px;color:#c9d1dc;cursor:pointer;font-size:12px}"+
".tile .trk:hover{color:var(--fg);border-color:var(--muted)}.tile .trk.on{color:var(--gold);border-color:#f2b134aa}.tile.mini .trk{display:none}"+
"#dlgTrk{width:min(720px,calc(100vw - 24px));background:var(--panel);color:var(--fg);border:1px solid var(--line-2);border-radius:12px;padding:16px}#dlgTrk::backdrop{background:#000a}"+
"#dlgTrk h3{margin:0 0 4px}#dlgTrk .cvw{position:relative;background:#000;border-radius:8px;overflow:hidden;margin:8px 0}#dlgTrk canvas{width:100%;display:block;cursor:crosshair}"+
"#dlgTrk .row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:8px 0}#dlgTrk label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted)}"+
"#dlgTrk .ptzf{border-top:1px solid var(--line);padding-top:8px}";document.head.appendChild(s);}
function build(){if(dlg)return;css();dlg=document.createElement("dialog");dlg.id="dlgTrk";
  dlg.innerHTML=`<h3>Follow a person · face brightness</h3><div class="hint" id="trkSub"></div>
  <div class="cvw"><canvas id="trkCv" width="640" height="360"></canvas></div>
  <div class="hint" id="trkMsg" role="status"></div>
  <div class="row"><label>How to follow<select class="inp" id="trkMode"><option value="digital">Digital: the picture crops and pans (any camera)</option><option value="ptz">Move a PTZ camera (ONVIF or VISCA)</option></select></label>
  <label>Framing<select class="inp" id="trkLevel"></select></label><label>Most it may zoom in <span id="trkMaxV"></span><input type="range" id="trkMax" min="1.2" max="3.5" step="0.1"></label></div>
  <div class="row"><label>Keep the face well lit<select class="inp" id="trkLight">${Object.keys(LIGHTN).map(k=>`<option value="${k}">${LIGHTN[k]}</option>`).join("")}</select></label>
  <span class="hint" style="flex:1;min-width:220px">Lifts a face that is too dark, for example a preacher in front of a bright screen or window. Works with or without following. A well-lit face is left as it is.</span></div>
  <div class="ptzf" id="trkPtz" hidden><div class="row"><label>Camera type<select class="inp" id="trkProto"><option value="onvif">ONVIF (most network PTZ cameras)</option><option value="visca-udp">VISCA over IP (UDP 52381)</option><option value="visca-tcp">VISCA over IP (TCP 5678)</option></select></label>
  <label>Camera address<input class="inp" id="trkHost" placeholder="192.168.1.50"></label><label>Port (blank = usual)<input class="inp" id="trkPort" style="width:90px"></label>
  <label>User name<input class="inp" id="trkUser" style="width:120px" autocomplete="off"></label><label>Password<input class="inp" id="trkPass" type="password" style="width:120px" autocomplete="off"></label>
  <button class="btn sm" id="trkTest" type="button">Test: nudge right and back</button></div></div>
  <div class="row"><button class="btn primary" id="trkStop" type="button">Stop following</button><span style="flex:1"></span><button class="btn" id="trkClose" type="button">Close</button></div>`;
  document.body.appendChild(dlg);
  $("#trkLevel").innerHTML=Object.keys(LEVELN).map(k=>`<option value="${k}">${LEVELN[k]}</option>`).join("");
  const save=()=>{if(!cur)return;const c=cfgOf(cur);c.mode=$("#trkMode").value;c.light=$("#trkLight").value;if(c.light!=="off")load();c.level=$("#trkLevel").value;c.maxz=+$("#trkMax").value;c.ptz={proto:$("#trkProto").value,host:$("#trkHost").value.trim(),port:$("#trkPort").value.trim(),user:$("#trkUser").value,pass:$("#trkPass").value};
    cfgSave(cur,c);badge(cur);$("#trkMaxV").textContent=c.maxz+"×";$("#trkPtz").hidden=c.mode!=="ptz";if(cur._trk){if(cur._trk.mode!==c.mode)ptzStop(cur);cur._trk.mode=c.mode;if(c.mode==="digital")ptzStop(cur);}};
  dlg.addEventListener("input",save);dlg.addEventListener("change",save);
  $("#trkClose").onclick=()=>dlg.close();dlg.addEventListener("close",()=>{clearInterval(timer);timer=0;});
  $("#trkStop").onclick=()=>{if(cur)stop(cur);paint();};
  $("#trkTest").onclick=async()=>{if(!cur)return;save();const c=cfgOf(cur),send=(p)=>fetch("/ptz",{method:"POST",headers:{"content-type":"application/json","x-trmwo":"ptz"},body:JSON.stringify({...c.ptz,...p})}).then(r=>r.json());
    $("#trkMsg").textContent="Testing the camera…";try{let j=await send({pan:.3,tilt:0,zoom:0});if(j.error)throw new Error(j.error);await new Promise(r=>setTimeout(r,700));await send({pan:0,tilt:0,zoom:0});await send({pan:-.3,tilt:0,zoom:0});await new Promise(r=>setTimeout(r,700));await send({pan:0,tilt:0,zoom:0});$("#trkMsg").textContent="The camera answered: it should have turned a little right and then back.";}
    catch(e){$("#trkMsg").textContent="The camera did not answer: "+e.message;}};
  const cv2=$("#trkCv");cv2.addEventListener("click",e=>{if(!cur||!faces.length){$("#trkMsg").textContent="No face found yet. Ask the person to face the camera.";return;}
    const r=cv2.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
    let best=null,bd=9;for(const f of faces){const inside=Math.abs(x-f.cx)<f.w*.9&&Math.abs(y-f.cy)<f.h*2.4,d=Math.hypot(x-f.cx,y-f.cy)-(inside?1:0);if(d<bd){bd=d;best=f;}}
    if(best)start(cur,best);});}
function start(inp,f){const c=cfgOf(inp);const T=inp._trk&&inp._trk.s?inp._trk:(inp._trk={});
  Object.assign(T,{on:true,seenAt:Date.now(),mode:c.mode,s:{cx:f.cx,cy:f.cy,h:f.h,col:f.col},lostMs:0,u:T.u!=null&&T.on?T.u:.5,v:T.v!=null&&T.on?T.v:.5,z:T.z!=null&&T.on?T.z:1,warned:false,ty:.5,t0:X.now(),last:0});
  T.tu=f.cx;T.tv=f.cy;T.tz=Math.max(1,Math.min(+c.maxz,LEVEL[c.level]/Math.max(.03,f.h)));badge(inp);
  $("#trkMsg").textContent="Following the person you chose. The picture "+(c.mode==="ptz"?"is kept framed by turning the camera.":"crops and pans to keep them framed.");}
function stop(inp){const T=inp._trk;if(T){T.on=false;ptzStop(inp);}badge(inp);$("#trkMsg").textContent="Stopped. The picture is back to normal.";}
function badge(inp){const b=document.querySelector(`.tile[data-id="${inp.id}"] .trk`);if(b)b.classList.toggle("on",!!(inp._trk&&inp._trk.on)||!!LIGHT[cfgOf(inp).light]);}
async function paint(){if(!dlg||!dlg.open||!cur||busy)return;busy=true;
  try{const v=cur.el,c=$("#trkCv");if(v&&v.videoWidth){c.height=Math.round(640*v.videoHeight/v.videoWidth);const g=c.getContext("2d");g.drawImage(v,0,0,c.width,c.height);
    if(faState===2&&Date.now()-(paint.at||0)>(faces.length?900:2500)){paint.at=Date.now();const d=await detect(cur,null,(paint.n=(paint.n||0)+1)%3!==1,()=>!dlg.open);faces=d||[];}
    const T=cur._trk,sel=T&&T.on&&T.s;
    faces.forEach(f=>{const x=(f.cx-f.w/2)*c.width,y=(f.cy-f.h/2)*c.height,w=f.w*c.width,h=f.h*c.height,me=sel&&Math.hypot(f.cx-T.s.cx,f.cy-T.s.cy)<.08;
      g.lineWidth=me?4:2;g.strokeStyle=me?"#f2b134":"#5aa9ff";g.strokeRect(x,y,w,h);g.fillStyle=g.strokeStyle;g.font="bold 15px system-ui";g.fillText(me?"Following":"Click to follow",x,Math.max(14,y-6));});
    if(faState===3)$("#trkMsg").textContent="The face finder could not start.";else if(faState===1)$("#trkMsg").textContent="Starting the face finder…";
    else if(!faces.length&&!(T&&T.on))$("#trkMsg").textContent="Looking for people… ask the person to face the camera.";else if(!(T&&T.on))$("#trkMsg").textContent="Click the person you want to follow.";}
    else $("#trkMsg").textContent="This camera has no picture yet.";
  }catch{}busy=false;}
function open(inp){build();load();cur=inp;faces=[];const c=cfgOf(inp);
  $("#trkSub").textContent=inp.name+": click the person the camera should follow.";
  $("#trkMode").value=c.mode;$("#trkLight").value=LIGHT[c.light]?c.light:"off";$("#trkLevel").value=c.level;$("#trkMax").value=c.maxz;$("#trkMaxV").textContent=c.maxz+"×";
  $("#trkProto").value=c.ptz.proto;$("#trkHost").value=c.ptz.host;$("#trkPort").value=c.ptz.port;$("#trkUser").value=c.ptz.user;$("#trkPass").value=c.ptz.pass;$("#trkPtz").hidden=c.mode!=="ptz";
  $("#trkMsg").textContent="";dlg.showModal();clearInterval(timer);timer=setInterval(paint,400);paint();}
function attach(tile,inp){if(!(inp.el&&inp.el.tagName==="VIDEO"))return;if(tile.querySelector(".trk"))return;css();
  const b=document.createElement("button");b.type="button";b.className="trk";b.title="Follow a person and keep their face well lit";b.setAttribute("aria-label","Follow a person and face brightness");b.innerHTML="&#128100;";
  const anchor=tile.querySelector(".cg")||tile.querySelector(".cfg")||tile.querySelector(".x");anchor.parentNode.insertBefore(b,anchor.nextSibling);
  b.onclick=()=>open(inp);badge(inp);if(LIGHT[cfgOf(inp).light])load();}
addEventListener("pagehide",()=>{for(const i of X.inputs())if(i._trk&&i._trk.on&&i._trk.mode==="ptz")ptzStop(i);});   // never leave a camera turning
window.TRMWO_TRK={live,light,open,attach,stop,cfgOf};
return {live,light,lightFrom,open,attach,stop,cfgOf,load,detect,detectNear,start,debug:()=>({fa:faState,...DBG})};
};
