/* Revival Studio: the system status board (one picture of everything going on, drawn for any screen or as an input)
 * Loaded before the app (see index.html). The app calls TRMWO_status() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_status=function(X){
const SYS=X.SYS,PERF=X.PERF,NET=X.NET,AP=X.AP,SND=X.SND,S=X.S,strips=X.strips,EVT=X.EVT;
const fmtTime=(...a)=>X.fmtTime(...a),now=(...a)=>X.now(...a),fmtBytes=(...a)=>X.fmtBytes(...a),streamKbps=(...a)=>X.streamKbps(...a),$=X.$,gb=(...a)=>X.gb(...a),hm=(...a)=>X.hm(...a),byId=(...a)=>X.byId(...a),fmtRate=(...a)=>X.fmtRate(...a),renderSrc=(...a)=>X.renderSrc(...a);
/* ---------- system status board: one picture of everything going on, for any screen or as an input ---------- */
const dbPos=d=>{d=Math.max(-60,Math.min(0,d));return d<-40?(d+60)/20*.2:d<-20?.2+(d+40)/20*.3:d<-6?.5+(d+20)/14*.35:.85+(d+6)/6*.15;};
function statGather(){
  const g={},j=SYS.ok?SYS.j:null;
  g.live=X.live().state==="live";g.liveTxt=X.live().state==="live"?"LIVE "+fmtTime((now()-X.live().start)/1000):X.live().state==="off"?"OFF AIR":String(X.live().state).toUpperCase();
  g.kbps=X.live().kbps||0;g.dests=X.dests?X.dests():[];g.drops=Math.round((PERF.drops||[]).reduce((a,b)=>a+b,0));
  g.rec=!!X.rec().mr;g.recTxt=X.rec().mr?fmtTime((now()-X.rec().start)/1000):"not recording";g.recSize=X.rec().mr&&X.rec().bytes?fmtBytes(X.rec().bytes):"";
  if(j&&j.disk){const kb=(streamKbps?streamKbps():6000)+192,left=j.disk.free*8/1000/kb;g.disk=gb(j.disk.free)+" free";g.left=hm(left);g.diskC=left<1200?"bad":left<3600?"warn":"ok";}
  g.up=NET.up||0;g.dn=NET.dn||0;const c=navigator.connection||{};g.ping=c.rtt||0;g.online=navigator.onLine;
  g.cpu=j&&j.cpu!=null?Math.round(j.cpu):null;g.ram=j&&j.mem?Math.round(100*(1-j.mem.free/j.mem.total)):null;g.fps=PERF.fps||0;g.temp=j&&j.gpu&&j.gpu.temp?j.gpu.temp:null;
  g.pgm=byId(X.programId())?.name||"—";g.pvw=byId(X.previewId())?.name||"—";
  g.ap=AP.on?AP.left:null;g.lufs=SND.lufs;g.gr=SND.gr;g.agc=!!X.AGC().on;g.agcDb=+X.AGC().db||0;
  g.verse=S.live&&S.slides[S.slide]?S.slides[S.slide].label:"";g.listen=!!X.listen().on;
  g.dots=[["Helper",!!j],["Cameras "+X.inputs().filter(i=>i.type==="camera").length,X.inputs().some(i=>i.type==="camera")],["Mics "+(strips.size?[...strips.values()].filter(s=>s.kind==="mic").length||strips.size:0),strips.size>0],["Projector",!!(X.outWin().projector&&!X.outWin().projector.closed)],["Phone remote "+(X.RM().count||0),!!X.RM().count]];
  return g;
}
const STF={c:null,busy:0};
function drawStatus(ctx,W,H,t){
  const k=W/1920,F=getComputedStyle(document.body).fontFamily,M='"JetBrains Mono",ui-monospace,monospace',g=statGather();
  ctx.fillStyle="#0a0e15";ctx.fillRect(0,0,W,H);ctx.textBaseline="alphabetic";
  const tx=(s,x,y,sz,col,w=600,al="left",f=F)=>{ctx.font=`${w} ${sz*k}px ${f}`;ctx.fillStyle=col;ctx.textAlign=al;ctx.fillText(s,x*k,y*k);};
  const G="#2fbf71",A="#f2c14e",R="#ff5a4f",D="#8b97a8",C=lv=>lv==="bad"?R:lv==="warn"?A:G;
  tx("TRMWO",40,62,34,"#f2c14e",800);tx("SYSTEM STATUS",200,62,26,"#cbd5e1",600);
  tx(new Date().toLocaleTimeString([],{hour12:false}),1880,62,38,"#fff",600,"right",M);
  {const sp=SND.splV,cal=!!SND.splCal;tx("SPL",1040,62,22,D,700,"right");tx(sp==null?"-- dB":sp.toFixed(1)+(cal?" dB(A)":" dBFS(A)"),1060,62,38,sp==null||!cal?D:sp>=100?R:sp>=90?A:G,700,"left",M);if(!cal)tx("not set",1060+(sp==null?150:260),62,18,A,600);}   // SPL: green under 90, amber 90-100, red over 100; grey until set from a real meter
  // tiles
  const cols=4,tw=330,th=170,gx=16,x0=40,y0=100;
  const tiles=[
   ["STREAM",g.liveTxt,g.live?G:D,g.live?`${g.kbps} kbps · dropped ${g.drops}`:"not streaming",g.drops>30?R:D],
   ["RECORDING",g.recTxt,g.rec?R:D,g.rec?(g.recSize+" saved"):"",D,g.disk?`${g.disk} · about ${g.left} left`:"",C(g.diskC)],
   ["INTERNET",g.online?"↑ "+fmtRate(g.up):"OFFLINE",g.online?G:R,"↓ "+fmtRate(g.dn)+(g.ping?" · ping "+g.ping+" ms":""),D],
   ["COMPUTER",(g.cpu==null?"CPU --":"CPU "+g.cpu+"%"),g.cpu>85?R:g.cpu>70?A:G,(g.ram==null?"":"RAM "+g.ram+"% · ")+g.fps+" fps"+(g.temp?" · "+g.temp+" °C":""),D],
   ["PROGRAM",g.pgm,"#ff6b6b","Preview: "+g.pvw,"#7ef0ad"],
   ["AUTO-PILOT",g.ap==null?"OFF":"ON · next in "+g.ap+" s",g.ap==null?D:G,g.ap==null?"manual switching":"steps through the ticked inputs",D],
   ["SOUND",g.lufs<=-69?"-- LUFS":g.lufs.toFixed(1)+" LUFS",g.lufs<=-69?D:g.lufs>-12?R:g.lufs>=-17?G:A,g.gr<-.3?"limiter working "+g.gr.toFixed(1)+" dB":"limiter idle · target −14 to −16",g.gr<-.3?A:D,g.agc?"● AUTO GAIN ON · "+(g.agcDb>=0?"+":"")+g.agcDb.toFixed(1)+" dB":"AUTO GAIN OFF",g.agc?G:D],
   ["BIBLE",g.verse||"no verse on screen",g.verse?"#fff":D,g.listen?"● listening":"listening off",g.listen?G:D]];
  tiles.forEach((T,i)=>{const cx=x0+(i%cols)*(tw+gx),cy=y0+Math.floor(i/cols)*(th+gx);
    ctx.fillStyle="#131a26";ctx.beginPath();ctx.roundRect(cx*k,cy*k,tw*k,th*k,14*k);ctx.fill();
    ctx.fillStyle=T[2];ctx.fillRect(cx*k,(cy+18)*k,5*k,40*k);
    tx(T[0],cx+24,cy+38,18,D,700);
    let v=T[1],sz=44;ctx.font=`700 ${sz*k}px ${F}`;while(ctx.measureText(v).width>(tw-48)*k&&sz>20){sz-=2;ctx.font=`700 ${sz*k}px ${F}`;}
    tx(v,cx+24,cy+92,sz,T[2],700);
    const ln=(str,y,col,w=500)=>{let z=21;ctx.font=`${w} ${z*k}px ${F}`;while(ctx.measureText(str).width>(tw-40)*k&&z>12){z-=1;ctx.font=`${w} ${z*k}px ${F}`;}tx(str,cx+24,y,z,col,w);};
    ln(T[3]||"",cy+126,T[4]||D);if(T[5])ln(T[5],cy+154,T[6]||D,T[0]==="SOUND"?700:500);});
  // live program feed (what the audience sees)
  {const fx=1424,fy=100,fw=456,fh=256,pw=Math.round(fw*k),ph=Math.round(fh*k);
   if(!STF.c)STF.c=document.createElement("canvas");if(STF.c.width!==pw||STF.c.height!==ph){STF.c.width=pw;STF.c.height=ph;}
   const fc=STF.c.getContext("2d"),pin=byId(X.programId());fc.fillStyle="#000";fc.fillRect(0,0,pw,ph);
   if(pin&&pin.type!=="status"&&!STF.busy){STF.busy=1;try{renderSrc("inx:"+pin.id,fc,pw,ph,t);}catch{}STF.busy=0;}
   ctx.save();ctx.beginPath();ctx.roundRect(fx*k,fy*k,fw*k,fh*k,12*k);ctx.clip();ctx.drawImage(STF.c,fx*k,fy*k,pw,ph);ctx.restore();
   ctx.strokeStyle=g.live?"#ff5a4f":"#2a3445";ctx.lineWidth=3*k;ctx.beginPath();ctx.roundRect(fx*k,fy*k,fw*k,fh*k,12*k);ctx.stroke();
   ctx.fillStyle="#d23a3a";ctx.beginPath();ctx.roundRect((fx+12)*k,(fy+12)*k,92*k,30*k,6*k);ctx.fill();tx("ON AIR",fx+58,fy+34,18,"#fff",800,"center");
   tx("PROGRAM FEED · live picture, "+Math.round(g.fps)+" fps",fx,fy+fh+34,20,"#cbd5e1",600);
   tx("Preview: "+g.pvw,fx,fy+fh+62,20,"#7ef0ad",500);}
  // dots + last event
  let dx=40;const dy=y0+2*(th+gx)+10;
  for(const [n,ok] of g.dots){ctx.fillStyle=ok?G:"#4a5566";ctx.beginPath();ctx.arc((dx+9)*k,(dy+8)*k,9*k,0,7);ctx.fill();tx(n,dx+28,dy+16,22,ok?"#e2e8f0":D,600);ctx.font=`600 ${22*k}px ${F}`;dx+=44+ctx.measureText(n).width/k+30;}
  const ev=EVT.msg&&now()-EVT.at<600000?EVT.msg:"";{let es=ev?"Last event · "+ev:"No problems reported";ctx.font=`500 ${22*k}px ${F}`;while(es.length>10&&ctx.measureText(es).width>1560*k)es=es.slice(0,-2);if(ev&&es.length<("Last event · "+ev).length)es=es.trimEnd()+"…";tx(es,40,dy+62,22,ev?A:D,500);}
  tx(g.agc?"AUTO GAIN ON · "+(g.agcDb>=0?"+":"")+g.agcDb.toFixed(1)+" dB":"AUTO GAIN OFF",1880,dy+62,20,g.agc?G:D,700,"right");
  // sound bitrates: what comes in from each source, what the encoder makes, and what goes to each platform (badges in each platform's colour)
  {const fy=dy+112,sn=SYS.ok&&SYS.j?SYS.j.snd:null,sr=X.sampleRate?X.sampleRate():48000;let fx=40;
   const kbs=v=>v>=1000?(v/1000).toFixed(1)+" Mbps":Math.round(v)+" kbps";
   const badge=(txt,col)=>{ctx.font=`800 ${18*k}px ${F}`;const w=Math.max(46,ctx.measureText(txt).width/k+20);ctx.fillStyle=col;ctx.beginPath();ctx.roundRect(fx*k,(fy-25)*k,w*k,34*k,8*k);ctx.fill();tx(txt,fx+w/2,fy-2,18,"#fff",800,"center");fx+=w+10;};
   const num=(v,col)=>{ctx.font=`700 ${26*k}px ${M}`;tx(v,fx,fy,26,col,700,"left",M);fx+=ctx.measureText(v).width/k+30;};
   const sep=s=>{tx(s,fx,fy,26,D,700);ctx.font=`700 ${26*k}px ${F}`;fx+=ctx.measureText(s).width/k+22;};
   tx("SOUND",fx,fy,18,D,700);fx+=92;
   const ins=SND.strips.filter(s=>s.key!=="master");
   for(const s of ins.slice(0,4)){const kind=(strips.get(s.key)||{}).kind,nm=String(s.name||s.key);
     badge(kind==="mic"||/mic/i.test(nm)?"MIC":/cam|phone/i.test(nm)?"CAM":nm.slice(0,4).toUpperCase(),"#3b4a63");num(s.db<=-59?"silent":kbs(sr*2*16/1000),s.db<=-59?D:"#e2e8f0");}
   if(!ins.length){tx("no sound source",fx,fy,22,D,600);fx+=200;}
   sep("→");
   if(sn){badge("ENC","#5b4bb7");num(kbs(sn.aKbps),"#e2e8f0");
     if(sn.dests.length)sep("→");
     for(const d of sn.dests){const n=d.name||"",col=/youtube/i.test(n)?"#e0262b":/facebook/i.test(n)?"#2f6fe0":/twitch/i.test(n)?"#8a4fe0":/network/i.test(n)?"#2f8f6b":"#5c6b80",
       ab=/youtube/i.test(n)?"YT":/facebook/i.test(n)?"FB":/twitch/i.test(n)?"TW":/network/i.test(n)?"NET":"RTMP";
       badge(ab,col);num(kbs(d.akbps||sn.aKbps),d.state==="live"?G:d.state==="falling behind"?A:D);}}
   else if(g.live&&g.dests.length){badge("ENC","#5b4bb7");num(g.kbps?kbs(g.kbps):"…",G);tx("(native engine)",fx,fy,20,D,600);}   // the engine makes the sound: no figures from the helper's own encoder
   else{badge("ENC","#3b4a63");num(g.live?"…":"off air",D);}}
  // streams: one light per destination (green running well, amber connecting or weak, red failed or can't keep up)
  {const fy=dy+212;let fx=40;tx("STREAMS",fx,fy,18,D,700);fx+=120;
   if(!g.dests.length)tx(g.live?"…":"none running",fx,fy,22,D,600);
   for(const d of g.dests.slice(0,5)){const col=d.light==="good"?G:d.light==="weak"?A:d.light==="bad"?R:"#4a5566";
     ctx.fillStyle=col;ctx.beginPath();ctx.arc((fx+9)*k,(fy-8)*k,9*k,0,7);ctx.fill();
     const lab=d.name+" · "+d.text+(d.kbps?" · "+Math.round(d.kbps)+" kbps":"")+(d.note&&d.light!=="good"?" · "+d.note:"");
     ctx.font=`600 ${22*k}px ${F}`;let l=lab;while(l.length>8&&ctx.measureText(l).width/k>330)l=l.slice(0,-2);
     tx(l,fx+28,fy,22,d.light==="good"?"#e2e8f0":col,600);fx+=44+Math.min(330,ctx.measureText(l).width/k)+26;}}
  // internet: each connection with its delay, the one the stream uses marked, and the Wi-Fi network and signal
  {const fy=dy+162,nt=SYS.ok&&SYS.j?SYS.j.net:null;let fx=40;
   const badge=(txt,col)=>{ctx.font=`800 ${18*k}px ${F}`;const w=Math.max(46,ctx.measureText(txt).width/k+20);ctx.fillStyle=col;ctx.beginPath();ctx.roundRect(fx*k,(fy-25)*k,w*k,34*k,8*k);ctx.fill();tx(txt,fx+w/2,fy-2,18,"#fff",800,"center");fx+=w+10;};
   const num=(v,col)=>{ctx.font=`700 ${26*k}px ${M}`;tx(v,fx,fy,26,col,700,"left",M);fx+=ctx.measureText(v).width/k+30;};
   tx("INTERNET",fx,fy,18,D,700);fx+=120;
   if(!nt||!nt.ifs.length){tx(nt?"no connection":"…",fx,fy,22,D,600);}
   else for(const i of nt.ifs){const use=i.name===nt.path,lab=(i.kind==="wifi"?"WIFI":"LAN")+(use?" ●":"");
     badge(lab,i.down?"#b3261e":use?"#1f7a4d":"#3b4a63");
     if(i.kind==="wifi"&&nt.wlan&&nt.wlan.ssid){ctx.font=`600 ${22*k}px ${F}`;const ss=String(nt.wlan.ssid).slice(0,18)+(nt.wlan.signal?" "+nt.wlan.signal+"%":"");tx(ss,fx,fy,22,"#cbd5e1",600);fx+=ctx.measureText(ss).width/k+14;}
     num(i.down?"no internet":i.ms>=0?i.ms+" ms":"testing…",i.down?R:i.testing?A:i.ms>=0?G:D);}
   if(nt&&nt.ev&&Date.now()-nt.ev.at<120000){ctx.font=`600 ${20*k}px ${F}`;tx(nt.ev.text.slice(0,90),fx,fy,20,nt.ev.kind==="warn"?A:"#e2e8f0",600);}}
  // sound meters, edge to edge across the bottom
  const rows=[{n:"MASTER L",db:SND.L,pk:SND.pkL,big:1},{n:"MASTER R",db:SND.R,pk:SND.pkR,big:1}];
  for(const s of SND.strips)if(s.key!=="master")rows.push({n:String(s.name||s.key).toUpperCase().slice(0,14),db:s.db,pk:s.pk});
  const top=(dy+242)*k,bot=H-8*k,avail=bot-top,scaleH=26*k,lab=175*k,end=96*k;
  let units=0;rows.forEach(r=>units+=r.big?2:1);const un=Math.min(110*k,(avail-scaleH)/Math.max(1,units)),mx0=lab,mx1=W-end;
  let y=top;
  rows.forEach(r=>{const h=un*(r.big?2:1),bh=Math.max(4*k,h-6*k);
    ctx.font=`700 ${Math.min(20*k,bh*.8)}px ${F}`;ctx.fillStyle="#9fb0c6";ctx.textAlign="left";ctx.textBaseline="middle";ctx.fillText(r.n,16*k,y+bh/2);
    const w=mx1-mx0;ctx.fillStyle="#18202d";ctx.fillRect(mx0,y,w,bh);
    const gr=ctx.createLinearGradient(mx0,0,mx1,0);gr.addColorStop(0,"#2fbf71");gr.addColorStop(dbPos(-20),"#2fbf71");gr.addColorStop(dbPos(-12),"#e2c13a");gr.addColorStop(dbPos(-6),"#f2a03a");gr.addColorStop(dbPos(-3),"#ff5a4f");gr.addColorStop(1,"#ff3b30");
    const lvl=dbPos(r.db);ctx.fillStyle=gr;ctx.save();ctx.beginPath();ctx.rect(mx0,y,w*lvl,bh);ctx.clip();ctx.fillRect(mx0,y,w,bh);ctx.restore();
    if(r.pk>-59){ctx.fillStyle="#fff";ctx.fillRect(mx0+w*dbPos(r.pk)-2*k,y,3*k,bh);}
    ctx.font=`600 ${Math.min(22*k,bh*.8)}px ${M}`;ctx.fillStyle=r.db>-3?R:"#cbd5e1";ctx.textAlign="right";ctx.fillText(r.db<=-59?"-∞":r.db.toFixed(0),W-14*k,y+bh/2);
    y+=h;});
  ctx.textBaseline="alphabetic";
  for(const d of [-60,-50,-40,-30,-20,-12,-6,-3,0]){const px=mx0+(mx1-mx0)*dbPos(d);ctx.fillStyle="#2a3445";ctx.fillRect(px,top,1*k,y-top);ctx.font=`500 ${17*k}px ${M}`;ctx.fillStyle=D;ctx.textAlign="center";ctx.fillText(String(d),px,y+20*k);}
}
return {dbPos,drawStatus,statGather};
};
