/* Revival Studio: the phone remote
 * Loaded before the app (see index.html). The app calls TRMWO_remote() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_remote=function(X){
const store=X.store,RL=X.RL,QT=X.QT,S=X.S,TM=X.TM,tx=X.tx,OV=X.OV,NM=X.NM,PSHOW=X.PSHOW,listen=X.listen,PERF=X.PERF,audio=X.audio,pgm=X.pgm,pvw=X.pvw,ORIENTS=X.ORIENTS;
const $=X.$,rlSend=(...a)=>X.rlSend(...a),toast=(...a)=>X.toast(...a),pcRender=(...a)=>X.pcRender(...a),rlRender=(...a)=>X.rlRender(...a),pcJoin=(...a)=>X.pcJoin(...a),pcSig=(...a)=>X.pcSig(...a),pcLeave=(...a)=>X.pcLeave(...a),pi=(...a)=>X.pi(...a),setTxt=(...a)=>X.setTxt(...a),byId=(...a)=>X.byId(...a),clearLive=(...a)=>X.clearLive(...a),cutTo=(...a)=>X.cutTo(...a),presetHide=(...a)=>X.presetHide(...a),presetToggle=(...a)=>X.presetToggle(...a),addSlideInput=(...a)=>X.addSlideInput(...a),setPreview=(...a)=>X.setPreview(...a),tmCur=(...a)=>X.tmCur(...a),points=(...a)=>X.points(...a),nmById=(...a)=>X.nmById(...a),tmFmt=(...a)=>X.tmFmt(...a),tmState=(...a)=>X.tmState(...a),fmtTime=(...a)=>X.fmtTime(...a),now=(...a)=>X.now(...a),mixCfg=(...a)=>X.mixCfg(...a),stepVerse=(...a)=>X.stepVerse(...a),showRef=(...a)=>X.showRef(...a),cut=(...a)=>X.cut(...a),secToggle=(...a)=>X.secToggle(...a),setOrient=(...a)=>X.setOrient(...a),auto=(...a)=>X.auto(...a),nmToggle=(...a)=>X.nmToggle(...a),toggleOv=(...a)=>X.toggleOv(...a),nmStep=(...a)=>X.nmStep(...a),gfxToggle=(...a)=>X.gfxToggle(...a),stopListening=(...a)=>X.stopListening(...a),startListening=(...a)=>X.startListening(...a),stepLyric=(...a)=>X.stepLyric(...a),stepPoint=(...a)=>X.stepPoint(...a),tmPlay=(...a)=>X.tmPlay(...a),tmGo=(...a)=>X.tmGo(...a),tmAdjust=(...a)=>X.tmAdjust(...a),mixToggleMute=(...a)=>X.mixToggleMute(...a),goLive=(...a)=>X.goLive(...a),endLive=(...a)=>X.endLive(...a),cgGo=(...a)=>X.cgGo(...a),clkSet=(...a)=>X.clkSet(...a),tmoSet=(...a)=>X.tmoSet(...a),hlNow=(...a)=>X.hlNow(...a),folSet=(...a)=>X.folSet(...a);
/* ---------- phone remote: link to the built-in server ---------- */
/* Minimal QR code encoder: byte mode, error correction level M, versions 1–6 (up to 106 characters).
 * Enough for a pairing link. Returns a 2D array of booleans (true = dark). */
function qrMatrix(text){
  const data=Array.from(new TextEncoder().encode(text));
  const V=[null,[26,10,1],[44,16,1],[70,26,1],[100,18,2],[134,24,2],[172,16,4]];   // total codewords, EC per block, blocks
  const ALIGN=[null,[],[6,18],[6,22],[6,26],[6,30],[6,34]];
  let ver=0;for(let v=1;v<=6;v++){const [tot,ec,bl]=V[v];if(data.length+2<=tot-ec*bl){ver=v;break;}}
  if(!ver)throw new Error("text too long for a QR code");
  const [tot,ecLen,blocks]=V[ver],dataLen=tot-ecLen*blocks,size=ver*4+17;
  // bit stream: mode 0100, 8-bit length, bytes, terminator, padding
  const bits=[];const put=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push((v>>>i)&1);};
  put(4,4);put(data.length,8);data.forEach(b=>put(b,8));
  put(0,Math.min(4,dataLen*8-bits.length));while(bits.length%8)bits.push(0);
  const cw=[];for(let i=0;i<bits.length;i+=8)cw.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));
  for(let p=0xEC;cw.length<dataLen;p^=0xEC^0x11)cw.push(p);
  // Reed–Solomon over GF(256), polynomial 0x11D
  const EXP=new Array(512),LOG=new Array(256);for(let i=0,x=1;i<255;i++){EXP[i]=x;LOG[x]=i;x<<=1;if(x&256)x^=0x11D;}for(let i=255;i<512;i++)EXP[i]=EXP[i-255];
  const mul=(a,b)=>a&&b?EXP[LOG[a]+LOG[b]]:0;
  let gen=[1];for(let i=0;i<ecLen;i++){const n=new Array(gen.length+1).fill(0);for(let j=0;j<gen.length;j++){n[j]^=gen[j];n[j+1]^=mul(gen[j],EXP[i]);}gen=n;}
  const rs=d=>{const r=new Array(ecLen).fill(0);for(const b of d){const f=b^r.shift();r.push(0);for(let i=0;i<ecLen;i++)r[i]^=mul(gen[i+1],f);}return r;};
  const per=dataLen/blocks,dBlocks=[],eBlocks=[];for(let b=0;b<blocks;b++){const d=cw.slice(b*per,(b+1)*per);dBlocks.push(d);eBlocks.push(rs(d));}
  const all=[];for(let i=0;i<per;i++)dBlocks.forEach(d=>all.push(d[i]));for(let i=0;i<ecLen;i++)eBlocks.forEach(e=>all.push(e[i]));
  // matrix
  const M=Array.from({length:size},()=>new Array(size).fill(false)),F=Array.from({length:size},()=>new Array(size).fill(false));
  const set=(x,y,d)=>{M[y][x]=d;F[y][x]=true;};
  for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
  for(const [cx,cy] of [[3,3],[size-4,3],[3,size-4]])for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const x=cx+dx,y=cy+dy;if(x<0||y<0||x>=size||y>=size)continue;const d=Math.max(Math.abs(dx),Math.abs(dy));set(x,y,d!==2&&d!==4);}
  const al=ALIGN[ver];for(const ax of al)for(const ay of al){if((ax===6&&ay===6)||(ax===6&&ay===size-7)||(ax===size-7&&ay===6))continue;
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(ax+dx,ay+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);}
  const format=mask=>{const d=(0<<3)|mask;let r=d;for(let i=0;i<10;i++)r=(r<<1)^((r>>>9)*0x537);const b=((d<<10)|r)^0x5412,g=i=>((b>>>i)&1)===1;
    for(let i=0;i<=5;i++)set(8,i,g(i));set(8,7,g(6));set(8,8,g(7));set(7,8,g(8));for(let i=9;i<15;i++)set(14-i,8,g(i));
    for(let i=0;i<8;i++)set(size-1-i,8,g(i));for(let i=8;i<15;i++)set(8,size-15+i,g(i));set(8,size-8,true);};
  format(0);
  let k=0;for(let right=size-1;right>=1;right-=2){if(right===6)right=5;
    for(let v=0;v<size;v++)for(let j=0;j<2;j++){const x=right-j,up=((right+1)&2)===0,y=up?size-1-v:v;
      if(!F[y][x]&&k<all.length*8){M[y][x]=((all[k>>>3]>>>(7-(k&7)))&1)===1;k++;}}}
  const maskFn=[(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,(x,y)=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,(x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];
  const apply=m=>{for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(!F[y][x]&&maskFn[m](x,y))M[y][x]=!M[y][x];};
  const penalty=()=>{let p=0,dark=0;
    for(let a=0;a<2;a++)for(let i=0;i<size;i++){let run=1;for(let j=1;j<size;j++){const c=a?M[j][i]:M[i][j],pr=a?M[j-1][i]:M[i][j-1];if(c===pr){run++;if(run===5)p+=3;else if(run>5)p++;}else run=1;}}
    for(let y=0;y<size-1;y++)for(let x=0;x<size-1;x++){const c=M[y][x];if(c===M[y][x+1]&&c===M[y+1][x]&&c===M[y+1][x+1])p+=3;}
    // rule 3: shapes that look like the corner markers (dark-light-dark×3-light-dark next to 4 light)
    const P1=[1,0,1,1,1,0,1,0,0,0,0],P2=[0,0,0,0,1,0,1,1,1,0,1];
    for(let a=0;a<2;a++)for(let i=0;i<size;i++)for(let j=0;j+11<=size;j++){let m1=true,m2=true;
      for(let k=0;k<11;k++){const c=(a?M[j+k][i]:M[i][j+k])?1:0;if(c!==P1[k])m1=false;if(c!==P2[k])m2=false;if(!m1&&!m2)break;}
      if(m1)p+=40;if(m2)p+=40;}
    for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(M[y][x])dark++;
    return p+Math.floor(Math.abs(dark*20-size*size*10)/(size*size))*10;};
  let best=0,bp=Infinity;for(let m=0;m<8;m++){apply(m);format(m);const p=penalty();if(p<bp){bp=p;best=m;}apply(m);}
  apply(best);format(best);
  return M;
}
const RM={ws:null,info:null,count:0,want:store.get("rmOn",false),ext:false,extLast:"",extLastAt:0,retry:null,lastState:"",lastStateAt:0,replaced:false};
// opened through the built-in server: talk to that same server; otherwise use the stream helper address
function rmBase(){if(location.protocol==="http:"&&/^(localhost|127\.0\.0\.1)$/.test(location.hostname))return "ws://"+location.host;return ($("#relayUrl").value.trim()||"ws://localhost:8090").replace(/\/+$/,"");}
function rmConnect(){
  clearTimeout(RM.retry);if(RM.replaced)return;
  if(RM.ws&&RM.ws.readyState<2)return;
  let ws;try{ws=new WebSocket(rmBase()+"/ctl");}catch{RM.retry=setTimeout(rmConnect,8000);return;}
  RM.ws=ws;
  ws.onopen=()=>{if(RM.want)ws.send(JSON.stringify({type:"remote",on:true}));if(RM.ext)ws.send(JSON.stringify({type:"ext",on:true}));if(X.PC().on)ws.send(JSON.stringify({type:"cam",on:true}));if(RL.on)rlSend();if(GSX.on)gsPush();rmSend({type:"ext",on:false});rlSend();rmRender();};
  ws.onmessage=e=>{let m;try{m=JSON.parse(e.data);}catch{return;}
    if(m.type==="remote-info"){RM.info=m;RM.count=m.count||0;if(m.joined)toast(`Phone remote connected (${m.joined}).`,2200);rmRender();}
    else if(m.type==="cmd"){if(m.ext){if(!RM.ext)return;dtCommand(m.action,m.arg);}else rmCommand(m.action,m.arg);}
    else if(m.type==="gs"){gsMsg(m);}
    else if(m.type==="gs-ev"){gsEv(m);}
    else if(m.type==="cam-info"){X.PC().info=m;pcRender();}
    else if(m.type==="relay-info"){if(RM.info)RM.info.relay=m;rlRender();}
    else if(m.type==="cam-join")pcJoin(m);else if(m.type==="cam-sig")pcSig(m);else if(m.type==="cam-leave")pcLeave(m);
    else if(m.type==="replaced"){RM.replaced=true;RM.info=null;rmRender();}};
  ws.onclose=()=>{RM.ws=null;RM.count=0;rmRender();RM.retry=setTimeout(rmConnect,6000);};
  ws.onerror=()=>{};
}
function rmSend(o){if(RM.ws&&RM.ws.readyState===1&&RM.ws.bufferedAmount<1e6)RM.ws.send(JSON.stringify(o));}
function rmLink(){const i=RM.info;if(!i||!i.on)return "";const ip=$("#rmIp").value||i.ips[0];return ip?`https://${ip}:${i.port}/#${i.code}`:"";}   // encrypted: the phone asks once to accept this computer's own certificate
function drawQr(text,sel){
  const c=$(sel||"#rmQr"),x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);if(!text)return;
  let M;try{M=qrMatrix(text);}catch{return;}
  const n=M.length,q=4,s=Math.floor(c.width/(n+q*2)),off=Math.floor((c.width-s*n)/2);x.fillStyle="#000";
  for(let y=0;y<n;y++)for(let i=0;i<n;i++)if(M[y][i])x.fillRect(off+i*s,off+y*s,s,s);
}
function rmRender(){
  const pill=$("#rmPill");pill.hidden=!RM.count;if(pill._t!=="n"+RM.count){pill._t="n"+RM.count;pill.innerHTML=pi("phone",13)+" "+RM.count;}
  const rb=$('.rail [data-open="remote"]');rb.querySelector(".dot")?.remove();if(RM.info&&RM.info.on)rb.insertAdjacentHTML("beforeend",'<span class="dot" style="background:var(--info)" aria-label="remote on"></span>');
  if($("#drawer").hidden||X.drawerKey()!=="remote")return;
  dtRender();pcRender();rlRender();
  const on=$("#rmOn"),msg=$("#rmMsg"),body=$("#rmBody");on.checked=RM.want;
  const connected=RM.ws&&RM.ws.readyState===1;
  let note="";
  if(RM.replaced)note="The remote is being run by another TRMWO window on this computer.";
  else if(!connected)note=location.protocol==="file:"?"The phone remote works when the app is opened through the stream helper (http://localhost:8090) or the desktop app.":"Connecting to the built-in server…";
  else if(RM.info&&RM.info.error)note=RM.info.error;
  else if(RM.want&&RM.info&&RM.info.on&&!RM.info.ips.length)note="This computer isn't connected to a network. Join the church Wi-Fi (or plug in a network cable), then turn the remote off and on.";
  msg.hidden=!note;msg.textContent=note;
  const show=!!(connected&&RM.want&&RM.info&&RM.info.on&&RM.info.ips.length);body.hidden=!show;
  if(!show)return;
  const sel=$("#rmIp"),ips=RM.info.ips;
  if(sel.dataset.ips!==ips.join(",")){sel.dataset.ips=ips.join(",");const keep=sel.value;sel.innerHTML=ips.map(ip=>`<option value="${ip}">${ip}</option>`).join("");if(ips.includes(keep))sel.value=keep;}
  $("#rmIpWrap").hidden=ips.length<2;
  const link=rmLink();if($("#rmUrl").textContent!==link){$("#rmUrl").textContent=link;drawQr(link);}
  setTxt($("#rmCode"),RM.info.code);
  setTxt($("#rmCount"),RM.count?`${RM.count} phone${RM.count>1?"s":""} connected.`:"No phones connected.");
}
/* optional Duet / Companion control: off until switched on; commands arrive from the helper's /ext address */
function dtCommand(a,arg){
  let label=a+(arg!==undefined&&arg!==""?" "+arg:"");
  if(a==="take"||a==="preview"){const n=parseInt(arg,10),inp=X.inputs()[n-1];if(!inp){RM.extLast=`Ignored: no input number ${arg}`;RM.extLastAt=Date.now();dtRender();return;}
    rmCommand(a,String(inp.id));label+=` (${inp.name})`;}
  else rmCommand(a,arg);
  RM.extLast="Received: "+label;RM.extLastAt=Date.now();toast("Duet: "+label,1500);dtRender();
}
function dtLink(ex){const i=RM.info;if(!i||!i.ext||!i.ips.length)return "";return `http://${i.ips[0]}:${i.port}/ext/${ex}?key=${i.code}`;}
function dtRender(){
  const on=$("#dtOn");if(!on)return;on.checked=RM.ext;
  const connected=RM.ws&&RM.ws.readyState===1,body=$("#dtBody");
  body.hidden=!(RM.ext&&connected);if(body.hidden)return;
  const ok=RM.info&&RM.info.ext,l=dtLink("take/2");
  setTxt($("#dtInfo"),!ok?"Starting…":!RM.info.ips.length?"This computer isn't on a network. Join the church network, then switch this off and on.":"Example address Companion can call:");
  setTxt($("#dtUrl"),l);
  setTxt($("#dtLast"),RM.extLast?`${RM.extLast} (${Math.max(0,Math.round((Date.now()-RM.extLastAt)/1000))} s ago)`:"Nothing received from the Duet yet.");
}
const {GSX,gsEv,gsMsg,gsPush}=window.TRMWO_duet({$,store,RM,QT,KEY_ACTIONS:()=>X.KEY_ACTIONS(),programId:()=>X.programId(),previewId:()=>X.previewId(),inputs:()=>X.inputs(),SD_LIST:()=>X.SD_LIST(),
  byId:(...a)=>byId(...a),clearLive:(...a)=>clearLive(...a),cutTo:(...a)=>cutTo(...a),presetHide:(...a)=>presetHide(...a),presetToggle:(...a)=>presetToggle(...a),addSlideInput:(...a)=>addSlideInput(...a),showQuote:(...a)=>X.showQuote()(...a),rmConnect:(...a)=>rmConnect(...a),rmSend:(...a)=>rmSend(...a),setPreview:(...a)=>setPreview(...a),setTxt:(...a)=>setTxt(...a),toast:(...a)=>toast(...a)});
$("#dtOn").onchange=e=>{RM.ext=e.target.checked;store.set("dtOn",RM.ext);rmSend({type:"ext",on:RM.ext});if(!RM.ext&&RM.info)RM.info.ext=false;RM.extLast="";dtRender();if(RM.ext&&!(RM.ws&&RM.ws.readyState===1))rmConnect();};
$("#dtCopy").onclick=async()=>{const l=dtLink("take/2");if(!l)return;try{await navigator.clipboard.writeText(l);toast("Example link copied.",1500);}catch{toast(l,6000);}};
/* a new pairing code (if the old one may have been shared too widely): asks once more first, as phones are disconnected */
{const b=$("#rmNewCode");let armed=0;if(b)b.onclick=()=>{if(!armed){armed=setTimeout(()=>{armed=0;b.textContent="New code";},4000);b.textContent="Sure? Phones disconnect";return;}
  clearTimeout(armed);armed=0;b.textContent="New code";rmSend({type:"pair-new"});toast("New pairing code made. Phones and Companion need the new code.",5000);};}
$("#rmOn").onchange=e=>{RM.want=e.target.checked;store.set("rmOn",RM.want);rmSend({type:"remote",on:RM.want});if(!RM.want){RM.info&&(RM.info.on=false);}rmRender();
  if(RM.want&&!(RM.ws&&RM.ws.readyState===1))rmConnect();};
$("#rmIp").onchange=()=>{$("#rmUrl").textContent="";rmRender();};
$("#rmNew").onclick=()=>{rmSend({type:"newcode"});$("#rmUrl").textContent="";toast("New pairing code made. Phones must scan the new QR code.",3000);};
$("#rmCopy").onclick=async()=>{const l=rmLink();try{await navigator.clipboard.writeText(l);toast("Link copied.",1500);}catch{toast(l,6000);}};

// what the phone shows: sent a few times a second while a phone is connected
function rmState(){
  const sl=S.live?S.slides[S.slide]:null,c=tmCur(),nx=X.tmSections()[TM.idx+1],ly=X.LY().slides[X.LY().idx],lyn=X.LY().slides[X.LY().idx+1],pts=points();
  return {type:"state",
    inputs:X.inputs().map((i,n)=>({id:i.id,n:n+1,name:i.name,type:i.type,cam:i.type==="camera",o:i.orient||"normal"})),pgm:X.programId(),pvw:X.previewId(),sec:X.SEC().s!=null,tx:tx.active,
    ov:{lt:OV.lt.on,tp:OV.tp.on,pt:OV.pt.on,tk:OV.tk.on,ly:OV.ly.on},names:{lt:(nmById(NM.drawId)&&OV.lt.on?nmById(NM.drawId).name:X.NMS().list[NM.ptr]?.name)||"",tp:$("#tpText").value,tk:$("#tkText").value},
    gfx:X.gfx().map((g,i)=>({i,name:g.name||"Graphic "+(i+1),on:X.gfxRt()[i].on,ok:!!(g.has&&X.gfxRt()[i].img)})).filter(g=>g.ok),
    presets:X.PR_KINDS().filter(x=>x[0]==="frame").map(([k,n])=>({k,name:n,on:!!(PSHOW.on&&PSHOW.kind===k)})),
    verse:sl?{label:sl.label,text:sl.text||"",ver:X.translation().toUpperCase(),slide:S.slide+1,slides:S.slides.length}:null,
    detected:X.detected().map((r,k)=>({k,r})).filter(x=>x.r.kind!=="story"&&x.r.kind!=="topic").slice(0,6).map(({k,r})=>({k,label:Bible.label(r.bi,r.c,r.vs,r.ve)})),
    queue:X.queue().slice(0,12).map((r,k)=>({k,label:Bible.label(r.bi,r.c,r.vs,r.ve)})),
    autoShow:$("#optAuto").checked,listening:listen.on,hearing:X.LM().state||"",
    lyrics:X.LY().song?{title:X.LY().song.title,label:ly?.label||"",pos:X.LY().idx+1,count:X.LY().slides.length,lines:ly?ly.lines:[],next:lyn?lyn.lines[0]:""}:null,
    points:{n:pts.length,pos:Math.min(OV.pt.idx+1,pts.length),text:pts[OV.pt.idx]||""},
    timer:c?{sec:c.name,time:tmFmt(TM.remain),state:tmState(),running:TM.running,next:nx?nx.name:"",idx:TM.idx+1,total:X.tmSections().length}:null,
    live:{state:X.live().state,time:X.live().state==="live"?fmtTime((now()-X.live().start)/1000):""},rec:{on:!!X.rec().mr,time:X.rec().mr?fmtTime((now()-X.rec().start)/1000):""},
    pgmToProj:X.pgmToProj(),fps:PERF.fps,mic:{on:!!audio.mic,muted:!!mixCfg("mic").m},snd:X.snd().map((g,i)=>({i,name:g.name||"Sound "+(i+1),on:X.sndRt()[i].on,ok:!!(g.has&&X.sndRt()[i].el)})).filter(g=>g.ok),vu:[Math.round(X.VU().L.lvl),Math.round(X.VU().R.lvl)]};
}
const rmThumbC=document.createElement("canvas"),rmThumbX=rmThumbC.getContext("2d",{alpha:false});
function rmThumb(src,w,h){rmThumbC.width=w;rmThumbC.height=h;rmThumbX.drawImage(src,0,0,w,h);return rmThumbC.toDataURL("image/jpeg",.6);}
setInterval(()=>{
  if(!RM.count||!RM.ws||RM.ws.readyState!==1)return;
  const s=JSON.stringify(rmState()),t=performance.now();
  if(s!==RM.lastState||t-RM.lastStateAt>2000){RM.lastState=s;RM.lastStateAt=t;RM.ws.send(s);}
},250);
setInterval(()=>{
  if(!RM.count||!RM.ws||RM.ws.readyState!==1||RM.ws.bufferedAmount>4e5)return;
  rmSend({type:"thumb",pgm:rmThumb(pgm,480,270),pvw:rmThumb(pvw,320,180)});
},450);

// commands from phones
function rmNote(text){rmSend({type:"note",text});}
/* a spoken command from the phone: "John 3:16", "next verse", "clear" go straight to the program */
function rmSay(raw){
  const text=raw.replace(/\s+/g," ").trim().slice(0,300);if(!text)return;
  const low=text.toLowerCase().replace(/[.,!?]/g,"");
  if(/^(next|forward)( verse)?$/.test(low)){stepVerse(1);rmNote("Next verse");return;}
  if(/^(previous|back|last)( verse)?$/.test(low)){stepVerse(-1);rmNote("Previous verse");return;}
  if(/^(clear|hide|remove|close)( the)?( verse| screen| bible)?$/.test(low)){clearLive();rmNote("Cleared");return;}
  let refs=[];try{refs=detectRefs(applyLearned(text),{final:true,last:S.last}).filter(r=>r.bi!=null&&r.c);}catch{}
  if(!refs.length){try{refs=detectRefs(text,{final:true,last:S.last}).filter(r=>r.bi!=null&&r.c);}catch{}}
  const r=refs[0];
  if(!r){rmNote("Didn't catch a verse in \u201c"+text+"\u201d. Try \u201cJohn 3:16\u201d.");toast("Phone said: \u201c"+text+"\u201d (no verse found)",2600);return;}
  const ok=showRef({...r,kind:"phone"},{silent:true});
  const label=Bible.label(r.bi,r.c,r.vs||1,r.ve||r.vs||1);
  rmNote(ok?"Showing "+label:label+" isn't in "+X.translation().toUpperCase());
  if(ok)toast("Phone: "+label+" is on the program.",2200);
}
function rmCommand(a,arg){
  const id=+arg;
  switch(a){
    case "cut":cut();break;
    case "section":secToggle();break;
    case "rotate":{const t=byId(+(arg&&arg.id));if(t&&t.el){const o=t.orient||"normal";setOrient(t,arg.m==="mirror"?(o==="mirror"?"normal":"mirror"):({normal:"rot90",rot90:"rot180",rot180:"rot270",rot270:"normal"})[o]||"rot90");toast(`${t.name}: ${ORIENTS[t.orient][0]}`,1800);}break;}
    case "auto":auto();break;
    case "preview":if(byId(id))setPreview(id);break;
    case "take":if(byId(id))cutTo(id);break;
    case "ov":if(arg==="lt")nmToggle();else if(["tp","pt","tk","ly"].includes(arg))toggleOv(arg);break;
    case "preset":if(X.SDT()[arg]){const si=addSlideInput(arg);if(si)setPreview(si.id);}else if(X.PR_KINDS().some(x=>x[0]===arg))presetToggle(arg);else if(arg==="hide")presetHide();break;
    case "nmNext":nmStep(1);break;
    case "nmPrev":nmStep(-1);break;
    case "fadeAll":$("#btnFadeAll").click();break;
    case "gfx":if(X.gfx()[id]&&X.gfxRt()[id].img)gfxToggle(id);break;
    case "snd":if(X.snd()[id]&&X.snd()[id].has)X.sndToggle()(id);break;
    case "verseNext":stepVerse(1);break;
    case "versePrev":stepVerse(-1);break;
    case "verseClear":clearLive();break;
    case "showDetected":if(X.detected()[id]&&X.detected()[id].kind!=="story"&&X.detected()[id].kind!=="topic")showRef(X.detected()[id]);break;
    case "showQueue":if(X.queue()[id])showRef(X.queue()[id]);break;
    case "autoShow":{const el=$("#optAuto");el.checked=!!arg;el.dispatchEvent(new Event("change"));break;}
    case "listen":listen.on?stopListening():startListening();break;
    case "lyNext":stepLyric(1);break;
    case "lyPrev":stepLyric(-1);break;
    case "ptNext":stepPoint(1);break;
    case "ptPrev":stepPoint(-1);break;
    case "tmPlay":tmPlay();break;
    case "tmReset":tmGo(TM.idx,false);break;
    case "tmNext":tmGo(TM.idx+1,TM.running);break;
    case "tmPrev":tmGo(TM.idx-1,TM.running);break;
    case "tmPlus":tmAdjust(60000);break;
    case "tmMinus":tmAdjust(-60000);break;
    case "mic":if(audio.mic)mixToggleMute("mic");else rmNote("No microphone is chosen on the computer (Audio panel).");break;
    case "goLive":if(X.live().state==="off")goLive();break;
    case "endLive":if(X.live().state==="live")endLive();break;
    case "rec":$("#btnRec").click();break;
    case "congregation":cgGo();break;
    case "clock":clkSet();break;
    case "timerOnScreen":tmoSet();break;
    case "clip":hlNow();break;
    case "follow":folSet(!X.FOL().on);break;
    case "say":rmSay(String(arg||""));break;
    default:return;
  }
  RM.lastState="";      // send the new state straight away
}
rmConnect();

return {RM,rmConnect,rmSend,drawQr,rmRender,rmState,rmCommand};
};
