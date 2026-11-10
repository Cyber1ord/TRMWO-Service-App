/* TRMWO image layers: automatic separation of a flat picture and a reader for layered files (PSD).
   Everything runs on this computer, no internet and no cloud service.
   Separation is best effort: it finds text blocks, people (using the bundled face detector as the starting point) and
   separate graphic shapes such as logos, then fills in the background behind them. A clean design separates well;
   a busy photo does not, so the original layered file (PSD) is the way to get perfect layers. */
(function(){
"use strict";
const mk=(w,h)=>{const c=document.createElement("canvas");c.width=Math.max(1,w|0);c.height=Math.max(1,h|0);return c;};
const clamp=(v,a,b)=>v<a?a:v>b?b:v;

/* ---------- small image helpers on typed arrays (work size) ---------- */
function boxBlurF(src,w,h,r){   // float32 plane, separable box blur
  if(r<1)return src.slice();const out=new Float32Array(w*h),tmp=new Float32Array(w*h),k=2*r+1;
  for(let y=0;y<h;y++){let a=0;const o=y*w;for(let x=-r;x<=r;x++)a+=src[o+clamp(x,0,w-1)];for(let x=0;x<w;x++){tmp[o+x]=a/k;a+=src[o+clamp(x+r+1,0,w-1)]-src[o+clamp(x-r,0,w-1)];}}
  for(let x=0;x<w;x++){let a=0;for(let y=-r;y<=r;y++)a+=tmp[clamp(y,0,h-1)*w+x];for(let y=0;y<h;y++){out[y*w+x]=a/k;a+=tmp[clamp(y+r+1,0,h-1)*w+x]-tmp[clamp(y-r,0,h-1)*w+x];}}
  return out;
}
function dilate(m,w,h,rx,ry){   // binary Uint8 plane
  const t=new Uint8Array(w*h),o=new Uint8Array(w*h);
  for(let y=0;y<h;y++){const row=y*w;let last=-1e9;for(let x=0;x<w;x++){if(m[row+x])last=x;t[row+x]=x-last<=rx?1:0;}last=1e9;for(let x=w-1;x>=0;x--){if(m[row+x])last=x;if(last-x<=rx)t[row+x]=1;}}
  for(let x=0;x<w;x++){let last=-1e9;for(let y=0;y<h;y++){if(t[y*w+x])last=y;o[y*w+x]=y-last<=ry?1:0;}last=1e9;for(let y=h-1;y>=0;y--){if(t[y*w+x])last=y;if(last-y<=ry)o[y*w+x]=1;}}
  return o;
}
function erode(m,w,h,r){const inv=new Uint8Array(w*h);for(let i=0;i<inv.length;i++)inv[i]=m[i]?0:1;const d=dilate(inv,w,h,r,r);for(let i=0;i<d.length;i++)d[i]=d[i]?0:1;return d;}
function components(m,w,h){   // 4-connected labels
  const lab=new Int32Array(w*h),comps=[];let n=0;const st=[];
  for(let i=0;i<w*h;i++){if(!m[i]||lab[i])continue;n++;let x0=w,y0=h,x1=0,y1=0,a=0;st.length=0;st.push(i);lab[i]=n;
    while(st.length){const p=st.pop(),x=p%w,y=(p-x)/w;a++;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
      if(x>0&&m[p-1]&&!lab[p-1]){lab[p-1]=n;st.push(p-1);}if(x<w-1&&m[p+1]&&!lab[p+1]){lab[p+1]=n;st.push(p+1);}
      if(y>0&&m[p-w]&&!lab[p-w]){lab[p-w]=n;st.push(p-w);}if(y<h-1&&m[p+w]&&!lab[p+w]){lab[p+w]=n;st.push(p+w);}}
    comps.push({id:n,x0,y0,x1,y1,a});}
  return {lab,comps};
}
function fillHoles(m,w,h){   // anything not reachable from the border becomes foreground
  const out=m.slice(),seen=new Uint8Array(w*h),st=[];
  const push=i=>{if(!m[i]&&!seen[i]){seen[i]=1;st.push(i);}};
  for(let x=0;x<w;x++){push(x);push((h-1)*w+x);}for(let y=0;y<h;y++){push(y*w);push(y*w+w-1);}
  while(st.length){const p=st.pop(),x=p%w,y=(p-x)/w;if(x>0)push(p-1);if(x<w-1)push(p+1);if(y>0)push(p-w);if(y<h-1)push(p+w);}
  for(let i=0;i<w*h;i++)if(!m[i]&&!seen[i])out[i]=1;return out;
}

/* ---------- background: fill the holes left by the extracted layers ---------- */
// a simpler, robust diffusion version (used): iteratively average the known neighbours, from coarse to fine
function fillBackground(rgb,hole,w,h){
  const out=new Float32Array(rgb);const known=new Uint8Array(w*h);for(let i=0;i<w*h;i++)known[i]=hole[i]?0:1;
  // multi-scale: solve on a quarter size first, then refine
  const sc=Math.max(1,Math.floor(Math.max(w,h)/96)),sw=Math.ceil(w/sc),sh=Math.ceil(h/sc);
  const sr=new Float32Array(sw*sh*3),sk=new Uint8Array(sw*sh),cnt=new Float32Array(sw*sh);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(!known[i])continue;const j=((y/sc)|0)*sw+((x/sc)|0);cnt[j]++;sr[j*3]+=rgb[i*3];sr[j*3+1]+=rgb[i*3+1];sr[j*3+2]+=rgb[i*3+2];}
  for(let j=0;j<sw*sh;j++)if(cnt[j]>0){sr[j*3]/=cnt[j];sr[j*3+1]/=cnt[j];sr[j*3+2]/=cnt[j];sk[j]=1;}
  let todo=sk.reduce((a,v)=>a+(v?0:1),0),guard=0;
  while(todo>0&&guard++<400){const nk=sk.slice(),nr=sr.slice();let ch=0;
    for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const j=y*sw+x;if(sk[j])continue;let n=0,r=0,g=0,b=0;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=sw||yy>=sh)continue;const q=yy*sw+xx;if(!sk[q])continue;n++;r+=sr[q*3];g+=sr[q*3+1];b+=sr[q*3+2];}
      if(n){nr[j*3]=r/n;nr[j*3+1]=g/n;nr[j*3+2]=b/n;nk[j]=1;ch++;}}
    sk.set(nk);sr.set(nr);todo-=ch;if(!ch)break;}
  // smooth the small fill so it blends, then paint it into the holes at full size (bilinear)
  for(let it=0;it<6;it++){const t=sr.slice();for(let y=1;y<sh-1;y++)for(let x=1;x<sw-1;x++){const j=y*sw+x;let r=0,g=0,b=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const q=(y+dy)*sw+x+dx;r+=t[q*3];g+=t[q*3+1];b+=t[q*3+2];}sr[j*3]=r/9;sr[j*3+1]=g/9;sr[j*3+2]=b/9;}
    for(let j=0;j<sw*sh;j++)if(cnt[j]>0){/* keep known colours fixed */}}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(known[i])continue;
    const fx=clamp(x/sc-.5,0,sw-1),fy=clamp(y/sc-.5,0,sh-1),x0=fx|0,y0=fy|0,x1=Math.min(sw-1,x0+1),y1=Math.min(sh-1,y0+1),ax=fx-x0,ay=fy-y0;
    for(let c=0;c<3;c++){const a=sr[(y0*sw+x0)*3+c],b=sr[(y0*sw+x1)*3+c],d=sr[(y1*sw+x0)*3+c],e=sr[(y1*sw+x1)*3+c];out[i*3+c]=(a*(1-ax)+b*ax)*(1-ay)+(d*(1-ax)+e*ax)*ay;}}
  return out;
}

/* ---------- cut-out model (U2-Net small, Apache-2.0) ---------- */
const MD={net:null,loading:null,tf:null};
function loadScript(src){return new Promise((res,rej)=>{if(document.querySelector('script[data-lyr="'+src+'"]'))return res();const s=document.createElement("script");s.src=src;s.dataset.lyr=src;s.onload=res;s.onerror=()=>rej(new Error("Could not load "+src));document.head.appendChild(s);});}
async function modelLoad(say){
  if(MD.net)return MD.net;
  if(MD.loading)return MD.loading;
  return MD.loading=(async()=>{
    if(say)say("Loading the cut-out model…");
    if(!window.faceapi||!window.faceapi.tf)await loadScript("vendor/faceapi/face-api.js");
    await loadScript("vendor/u2net/onnx-lite.js");
    const tf=window.faceapi.tf;await tf.ready();
    // the strong model (U2-Net human, half-precision pack, 88 MB) when there is a graphics card; the small fast one otherwise or if it can't load
    let net=null;
    if(tf.getBackend()==="webgl"&&!MD.noBig){
      try{if(say)say("Loading the cut-out model (88 MB, first time only)…");
        const r=await fetch("vendor/u2net/u2net_human_fp16.bin");if(!r.ok)throw new Error("missing");
        net=window.OnnxLite.build(window.OnnxLite.parsePacked(await r.arrayBuffer()),tf);MD.kind="strong";}catch(e){MD.noBig=true;net=null;}
    }
    if(!net){const r=await fetch("vendor/u2net/u2netp.onnx");if(!r.ok)throw new Error("cut-out model file missing");
      net=window.OnnxLite.build(window.OnnxLite.parse(await r.arrayBuffer()),tf);MD.kind="small";}
    MD.net=net;MD.tf=tf;return net;
  })().catch(e=>{MD.loading=null;throw e;});
}
async function modelProb(cv,say){   // 320x320 probability that each pixel belongs to the main subject(s)
  const net=await modelLoad(say),tf=MD.tf,S=320;
  const c=mk(S,S),x=c.getContext("2d");x.drawImage(cv,0,0,S,S);
  const px=x.getImageData(0,0,S,S).data,inp=new Float32Array(S*S*3),m=[.485,.456,.406],sd=[.229,.224,.225];
  for(let i=0;i<S*S;i++)for(let k=0;k<3;k++)inp[i*3+k]=(px[i*4+k]/255-m[k])/sd[k];
  if(say)say("Cutting out people and objects…");
  await new Promise(r=>setTimeout(r,30));
  const out=tf.tidy(()=>net.run(tf.tensor4d(inp,[1,S,S,3]))[0]);
  const d=await out.data();out.dispose();
  let lo=1e9,hi=-1e9;for(let i=0;i<d.length;i++){if(d[i]<lo)lo=d[i];if(d[i]>hi)hi=d[i];}
  const P=new Float32Array(d.length),k=hi-lo>1e-6?1/(hi-lo):1;for(let i=0;i<d.length;i++)P[i]=(d[i]-lo)*k;
  return P;
}
function upBilinear(src,sw,sh,dw,dh){
  const out=new Float32Array(dw*dh),ry=sh/dh,rx=sw/dw;
  for(let y=0;y<dh;y++){const fy=clamp((y+.5)*ry-.5,0,sh-1),y0=fy|0,y1=Math.min(sh-1,y0+1),ay=fy-y0;
    for(let x=0;x<dw;x++){const fx=clamp((x+.5)*rx-.5,0,sw-1),x0=fx|0,x1=Math.min(sw-1,x0+1),ax=fx-x0;
      out[y*dw+x]=(src[y0*sw+x0]*(1-ax)+src[y0*sw+x1]*ax)*(1-ay)+(src[y1*sw+x0]*(1-ax)+src[y1*sw+x1]*ax)*ay;}}
  return out;
}
function guided(I,p,w,h,r,eps){   // edge-aware smoothing: snaps the soft cut-out to the real picture edges
  const N=w*h,Ip=new Float32Array(N),II=new Float32Array(N);for(let i=0;i<N;i++){Ip[i]=I[i]*p[i];II[i]=I[i]*I[i];}
  const mI=boxBlurF(I,w,h,r),mp=boxBlurF(p,w,h,r),cIp=boxBlurF(Ip,w,h,r),cII=boxBlurF(II,w,h,r),a=new Float32Array(N),b=new Float32Array(N);
  for(let i=0;i<N;i++){const v=cII[i]-mI[i]*mI[i],c=cIp[i]-mI[i]*mp[i];a[i]=c/(v+eps);b[i]=mp[i]-a[i]*mI[i];}
  const ma=boxBlurF(a,w,h,r),mb=boxBlurF(b,w,h,r),q=new Float32Array(N);for(let i=0;i<N;i++)q[i]=clamp(ma[i]*I[i]+mb[i],0,1);
  return q;
}
const sstep=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
function matte(P,mw,mh,gray01,thr,soft){   // soft 0..1 = edge softness
  const pu=upBilinear(P,320,320,mw,mh),N=mw*mh,a0=new Float32Array(N),lo=thr-.08-.1*soft,hi=thr+.08+.1*soft;
  for(let i=0;i<N;i++)a0[i]=sstep((pu[i]-lo)/(hi-lo));
  const r=Math.max(3,Math.round(Math.max(mw,mh)*.0035*(1+soft))),q=guided(gray01,a0,mw,mh,r,8e-4*(1+soft*3)),al=new Float32Array(N);
  const g=1.4+(1-soft)*.8;for(let i=0;i<N;i++)al[i]=clamp((q[i]-.5)*g+.5,0,1);
  return al;
}

/* ---------- analyse: find the parts (does not change anything yet) ---------- */
// opts: {faces:[{x,y,w,h}] source pixels, onProgress, preset:"auto"|"flyer"|"photo"|"text", sens:0..1, soft:0..1, useModel:true}
async function analyse(img,opts){
  opts=opts||{};const say=opts.onProgress||(()=>{});const preset=opts.preset||"auto";
  const W=img.naturalWidth||img.videoWidth||img.width,H=img.naturalHeight||img.videoHeight||img.height;
  const full=mk(W,H),fx=full.getContext("2d");fx.drawImage(img,0,0,W,H);
  const S=Math.min(1,520/Math.max(W,H)),w=Math.round(W*S),h=Math.round(H*S);
  const wk=mk(w,h),wx=wk.getContext("2d");wx.drawImage(full,0,0,w,h);const px=wx.getImageData(0,0,w,h).data;
  const N=w*h,rgb=new Float32Array(N*3),gray=new Float32Array(N);
  for(let i=0;i<N;i++){const r=px[i*4],g=px[i*4+1],b=px[i*4+2];rgb[i*3]=r;rgb[i*3+1]=g;rgb[i*3+2]=b;gray[i]=.299*r+.587*g+.114*b;}
  const A={W,H,S,w,h,N,rgb,gray,full,cands:[],preset,sens:opts.sens==null?.75:opts.sens,soft:opts.soft==null?.35:opts.soft,model:false,faces:opts.faces||[]};
  say("Finding edges…");
  const gb=boxBlurF(gray,w,h,1),mag=new Float32Array(N);let sum=0;
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x,gx=-gb[i-w-1]-2*gb[i-1]-gb[i+w-1]+gb[i-w+1]+2*gb[i+1]+gb[i+w+1],gy=-gb[i-w-1]-2*gb[i-w]-gb[i-w+1]+gb[i+w-1]+2*gb[i+w]+gb[i+w+1];const m=Math.hypot(gx,gy);mag[i]=m;sum+=m;}
  const mean=sum/N,thr=Math.max(40,mean*2.2);
  const E=new Uint8Array(N);for(let i=0;i<N;i++)E[i]=mag[i]>thr?1:0;
  A.E=E;
  const taken=new Uint8Array(N),layers=A.cands;   // pixels already given to a part
  const bbox=(mask)=>{let x0=w,y0=h,x1=-1,y1=-1;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}return x1<0?null:{x0,y0,x1,y1};};
  A.bbox=bbox;

  /* text: edge clusters that form lines */
  say("Finding text…");
  if(preset!=="photo")
  {
    const boxes=[];
    for(const rxK of [.028,.012]){   // wide gaps first, then tighter lines (headlines next to other edges)
    const d=dilate(E,w,h,Math.round(h*rxK),Math.max(1,Math.round(h*.006)));
    const cc=components(d,w,h);
    for(const c of cc.comps){const bw=c.x1-c.x0+1,bh=c.y1-c.y0+1;if(bh<h*.018||bh>h*.3||bw<w*.05)continue;if(bw/bh<1.6)continue;
      let e=0;for(let y=c.y0;y<=c.y1;y++)for(let x=c.x0;x<=c.x1;x++){const i=y*w+x;if(cc.lab[i]===c.id&&E[i])e++;}
      const dens=e/(bw*bh);if(dens<.04||dens>.8)continue;
      let overlap=0;for(let y=c.y0;y<=c.y1;y+=2)for(let x=c.x0;x<=c.x1;x+=2)if(taken[y*w+x])overlap++;if(overlap>(bw*bh/4)*.5)continue;
      let dup=false;for(const b of boxes){const ix=Math.max(0,Math.min(b.x1,c.x1)-Math.max(b.x0,c.x0)),iy=Math.max(0,Math.min(b.y1,c.y1)-Math.max(b.y0,c.y0));if(ix*iy>.3*Math.min(bw*bh,(b.x1-b.x0+1)*(b.y1-b.y0+1))){dup=true;break;}}
      if(!dup)boxes.push(c);}
    }
    let ti=0;
    for(const c of boxes.slice(0,12)){
      const pad=Math.max(2,Math.round(h*.006)),x0=Math.max(0,c.x0-pad),y0=Math.max(0,c.y0-pad),x1=Math.min(w-1,c.x1+pad),y1=Math.min(h-1,c.y1+pad),bw=x1-x0+1,bh=y1-y0+1;
      // two colours inside the block: the background and the lettering
      let lo=1e9,hi=-1,li=0,hiI=0;for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const i=y*w+x;if(gray[i]<lo){lo=gray[i];li=i;}if(gray[i]>hi){hi=gray[i];hiI=i;}}
      let c1=[rgb[li*3],rgb[li*3+1],rgb[li*3+2]],c2=[rgb[hiI*3],rgb[hiI*3+1],rgb[hiI*3+2]];
      for(let it=0;it<5;it++){const s1=[0,0,0],s2=[0,0,0];let n1=0,n2=0;for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const i=y*w+x,d1=(rgb[i*3]-c1[0])**2+(rgb[i*3+1]-c1[1])**2+(rgb[i*3+2]-c1[2])**2,d2=(rgb[i*3]-c2[0])**2+(rgb[i*3+1]-c2[1])**2+(rgb[i*3+2]-c2[2])**2;
        if(d1<d2){s1[0]+=rgb[i*3];s1[1]+=rgb[i*3+1];s1[2]+=rgb[i*3+2];n1++;}else{s2[0]+=rgb[i*3];s2[1]+=rgb[i*3+1];s2[2]+=rgb[i*3+2];n2++;}}
        if(n1)c1=s1.map(v=>v/n1);if(n2)c2=s2.map(v=>v/n2);}
      // the lettering is the colour found on the block's edge pixels more often than on the border of the block
      let e1=0,e2=0;for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const i=y*w+x;if(!E[i])continue;const d1=(rgb[i*3]-c1[0])**2+(rgb[i*3+1]-c1[1])**2+(rgb[i*3+2]-c1[2])**2,d2=(rgb[i*3]-c2[0])**2+(rgb[i*3+1]-c2[1])**2+(rgb[i*3+2]-c2[2])**2;if(d1<d2)e1++;else e2++;}
      let bgc=c1,fgc=c2,n1=0;for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const i=y*w+x;const d1=(rgb[i*3]-c1[0])**2+(rgb[i*3+1]-c1[1])**2+(rgb[i*3+2]-c1[2])**2,d2=(rgb[i*3]-c2[0])**2+(rgb[i*3+1]-c2[1])**2+(rgb[i*3+2]-c2[2])**2;if(d1<d2)n1++;}
      if(n1<bw*bh*.5){bgc=c2;fgc=c1;}   // the smaller group is the lettering
      const ax=[fgc[0]-bgc[0],fgc[1]-bgc[1],fgc[2]-bgc[2]],al=ax[0]*ax[0]+ax[1]*ax[1]+ax[2]*ax[2];if(al<900)continue;
      const mask=new Uint8Array(N),soft=new Float32Array(N);let cnt=0;
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const i=y*w+x;let t=((rgb[i*3]-bgc[0])*ax[0]+(rgb[i*3+1]-bgc[1])*ax[1]+(rgb[i*3+2]-bgc[2])*ax[2])/al;t=clamp((t-.25)/.5,0,1);if(t>.02){soft[i]=t;if(t>.5){mask[i]=1;cnt++;}}}
      if(cnt<bw*bh*.04||cnt>bw*bh*.7)continue;
      for(let i=0;i<N;i++)if(mask[i])taken[i]=1;layers.push({kind:"text",name:"Text "+(++ti),mask:dilate(mask,w,h,1,1),soft,fg:fgc,box:{x0,y0,x1,y1}});
    }
  }


  A.textTaken=taken.slice();A.textDil=dilate(taken,w,h,3,3);

  /* people and objects: the cut-out model (falls back to the face-colour method if it can't run) */
  let P=null;
  if(opts.useModel!==false&&preset!=="text"){try{P=opts.P||await modelProb(full,say);A.model=true;}catch(e){A.modelError=e&&e.message||String(e);}}
  if(P){
    A.P=P;
    const Sm=Math.min(1,1400/Math.max(W,H)),mw=Math.max(1,Math.round(W*Sm)),mh=Math.max(1,Math.round(H*Sm));
    A.Sm=Sm;A.mw=mw;A.mh=mh;
    const mf=mk(mw,mh),mx=mf.getContext("2d");mx.imageSmoothingQuality="high";mx.drawImage(full,0,0,mw,mh);A.mfull=mf;A.mpx=mx.getImageData(0,0,mw,mh).data;
    const g01=new Float32Array(mw*mh);for(let i=0;i<mw*mh;i++)g01[i]=(.299*A.mpx[i*4]+.587*A.mpx[i*4+1]+.114*A.mpx[i*4+2])/255;A.g01=g01;
    subjects(A,say);
    for(const c of layers)if(c.kind!=="text"&&c.mask)for(let i=0;i<N;i++)if(c.mask[i])taken[i]=1;
  } else {
  /* people: start from each face, grow with colour models */
  const faces=(opts.faces||[]).map(f=>({x:f.x*S,y:f.y*S,w:f.w*S,h:f.h*S}));
  let pi=0;
  for(const f of faces){
    say("Cutting out person "+(++pi)+"…");
    if(taken[clamp(Math.round(f.y+f.h/2),0,h-1)*w+clamp(Math.round(f.x+f.w/2),0,w-1)])continue;   // this face is already inside another cut-out
    const cx=f.x+f.w/2,rx0=Math.max(0,cx-f.w*2.4),rx1=Math.min(w-1,cx+f.w*2.4),ry0=Math.max(0,f.y-f.h*.7),ry1=Math.min(h-1,f.y+f.h*6);
    const hist=(sel)=>{const hh=new Float32Array(512);let n=0;for(let i=0;i<N;i++){if(!sel(i))continue;hh[((rgb[i*3]>>5)<<6)|((rgb[i*3+1]>>5)<<3)|(rgb[i*3+2]>>5)]++;n++;}for(let k=0;k<512;k++)hh[k]=(hh[k]+.3)/(n+150);return hh;};
    const inR=i=>{const x=i%w,y=(i/w)|0;return x>=rx0&&x<=rx1&&y>=ry0&&y<=ry1&&!taken[i];};
    const nearEdge=i=>{const x=i%w,y=(i/w)|0;return x<rx0+3||x>rx1-3||y>ry1-3;};
    const fgPrior=i=>{const x=i%w,y=(i/w)|0,dx=Math.abs(x-cx);const faceY=f.y+f.h/2;if(y<f.y-f.h*.1||y>ry1)return 0;
      if(y>f.y+f.h*3.4||taken[i])return 0;const half=y<f.y+f.h*1.1?f.w*.62:Math.min(f.w*1.5,f.w*.62+(y-(f.y+f.h*1.1))*.4);return dx<half*.75&&y>=f.y?1:0;};
    let fgSel=fgPrior,bgSel=i=>(!inR(i)||nearEdge(i))&&taken[i]===0;
    let prob=new Float32Array(N);
    for(let it=0;it<3;it++){
      const hf=hist(fgSel),hb=hist(bgSel);
      for(let i=0;i<N;i++){if(!inR(i)){prob[i]=0;continue;}const k=((rgb[i*3]>>5)<<6)|((rgb[i*3+1]>>5)<<3)|(rgb[i*3+2]>>5);prob[i]=hf[k]/(hf[k]+hb[k]);}
      const pb=boxBlurF(prob,w,h,2);let m=new Uint8Array(N);for(let i=0;i<N;i++)m[i]=pb[i]>.5&&inR(i)?1:0;
      for(let i=0;i<N;i++)if(fgPrior(i)&&pb[i]>.28)m[i]=1;
      m=erode(dilate(m,w,h,2,2),w,h,2);m=dilate(erode(m,w,h,1),w,h,1,1);m=fillHoles(m,w,h);
      const cc=components(m,w,h),fi=((f.y+f.h/2)|0)*w+(cx|0),keep=cc.lab[fi]||(cc.comps.sort((a,b)=>b.a-a.a)[0]||{}).id;
      const nm=new Uint8Array(N);if(keep)for(let i=0;i<N;i++)if(cc.lab[i]===keep)nm[i]=1;
      fgSel=i=>nm[i]===1;bgSel=i=>!nm[i]&&taken[i]===0&&(!inR(i)||pb[i]<.25);prob=pb;fgSel.mask=nm;
    }
    const m=fgSel.mask;if(!m)continue;let a=0;for(let i=0;i<N;i++)a+=m[i];if(a<N*.01)continue;
    for(let i=0;i<N;i++)if(m[i])taken[i]=1;layers.push({kind:"person",name:"Person "+pi,mask:m,on:true});
  }

  {   // two faces in the same photo give one overlapping cut-out: keep the bigger one
    const ps=layers.filter(l=>l.kind==="person");
    for(let a=0;a<ps.length;a++)for(let b=a+1;b<ps.length;b++){if(!ps[a]||!ps[b]||ps[a].dead||ps[b].dead)continue;let ia=0,na=0,nb=0;for(let i=0;i<N;i++){const x=ps[a].mask[i],y=ps[b].mask[i];if(x)na++;if(y)nb++;if(x&&y)ia++;}
      if(ia>.4*Math.min(na,nb)){const keep=na>=nb?ps[a]:ps[b],drop=keep===ps[a]?ps[b]:ps[a];for(let i=0;i<N;i++)if(drop.mask[i])keep.mask[i]=1;drop.dead=true;}}
    for(let k=layers.length-1;k>=0;k--)if(layers[k].dead)layers.splice(k,1);
    let n=0;for(const l of layers)if(l.kind==="person")l.name="Person "+(++n);
  }

  }
  A.taken=taken;
  /* graphic shapes (logos, badges, pictures) that are separate from everything else */
  if(preset!=="photo"&&preset!=="text")
  say("Finding logos and shapes…");
  {
    const tk=dilate(taken,w,h,3,3),rest=new Uint8Array(N);for(let i=0;i<N;i++)rest[i]=E[i]&&!tk[i]?1:0;
    let d=dilate(rest,w,h,Math.max(2,Math.round(h*.008)),Math.max(2,Math.round(h*.008)));d=fillHoles(d,w,h);d=erode(d,w,h,Math.max(2,Math.round(h*.007)));
    const cc=components(d,w,h);let gi=0;
    const list=cc.comps.filter(c=>c.a>N*.008&&c.a<N*.6&&(c.x1-c.x0)<w*.9&&(c.y1-c.y0)<h*.9).sort((a,b)=>b.a-a.a).slice(0,8);
    for(const c of list){const m=new Uint8Array(N);let n=0;for(let i=0;i<N;i++)if(cc.lab[i]===c.id&&!tk[i]){m[i]=1;n++;}if(n<N*.006)continue;
      const cx=(c.x0+c.x1)/2/w,cy=(c.y0+c.y1)/2/h,corner=(cx<.25||cx>.75)&&(cy<.25||cy>.75);
      for(let i=0;i<N;i++)if(m[i])taken[i]=1;layers.push({kind:"shape",name:(corner?"Logo ":"Graphic ")+(++gi),mask:m});}
  }


  for(const c of layers){if(c.on===undefined)c.on=true;c.id=c.id||(c.kind+"-"+Math.random().toString(36).slice(2,7));}
  say("Done looking.");
  return A;
}
// (re)find the people/objects from the saved model result: cheap, used by the sensitivity slider
function subjects(A,say){
  const {mw,mh,P,g01,W,H,w,h,N}=A;
  A.cands=A.cands.filter(c=>c.kind!=="person"&&c.kind!=="subject");
  const thr=.62-A.sens*.4;   // sens 0 (strict) .. 1 (generous)
  const al=matte(P,mw,mh,g01,thr,A.soft);A.alpha=al;
  const bin=new Uint8Array(mw*mh);for(let i=0;i<bin.length;i++)bin[i]=al[i]>.5?1:0;
  const cc=components(bin,mw*1,mh),keep=cc.comps.filter(c=>c.a>mw*mh*.012&&c.a<mw*mh*.93).sort((a,b)=>b.a-a.a).slice(0,6);
  A.lab=cc.lab;let pn=0,sn=0;const out=[];
  const faces=(A.faces||[]).map(f=>({x:(f.x+f.w/2)*A.Sm,y:(f.y+f.h/2)*A.Sm}));
  for(const c of keep){
    let nf=0;for(const f of faces){const ix=Math.round(f.x),iy=Math.round(f.y);if(ix>=0&&iy>=0&&ix<mw&&iy<mh&&cc.lab[iy*mw+ix]===c.id)nf++;}
    const mask=new Uint8Array(N);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const mx=Math.min(mw-1,Math.round((x+.5)/A.S*A.Sm)),my=Math.min(mh-1,Math.round((y+.5)/A.S*A.Sm));if(cc.lab[my*mw+mx]===c.id)mask[y*w+x]=1;}
    let area=0,inTxt=0;for(let i=0;i<N;i++)if(mask[i]){area++;if(A.textDil&&A.textDil[i])inTxt++;}
    if(!nf&&area&&inTxt>area*.35)continue;   // this is just the lettering or logo again
    out.push({id:"s"+c.id,kind:nf?"person":"subject",name:nf>1?"People "+(++pn):nf?"Person "+(++pn):"Object "+(++sn),comp:c.id,mask,on:nf>0||area>N*.04,faces:nf});
  }
  A.cands.unshift(...out);
}

/* ---------- build the layers from the parts that are ticked ---------- */
async function build(A,say){
  say=say||(()=>{});
  const {W,H,S,w,h,N,rgb,full}=A,layers=A.cands.filter(c=>c.on);
  const bbox=A.bbox,taken=new Uint8Array(N);
  for(const L of layers)for(let i=0;i<N;i++)if(L.mask[i])taken[i]=1;
  say("Filling in the background…");
  const hole=dilate(taken,w,h,2,2),bgSmall=fillBackground(rgb,hole,w,h);
  say("Building the layers…");
  const items=[];
  const bgc=mk(W,H),bgx=bgc.getContext("2d");
  {const sm=mk(w,h),sx=sm.getContext("2d"),id=sx.createImageData(w,h);for(let i=0;i<N;i++){id.data[i*4]=bgSmall[i*3];id.data[i*4+1]=bgSmall[i*3+1];id.data[i*4+2]=bgSmall[i*3+2];id.data[i*4+3]=255;}sx.putImageData(id,0,0);
   bgx.imageSmoothingQuality="high";bgx.drawImage(sm,0,0,W,H);
   const hm=mk(w,h),hx=hm.getContext("2d"),hd=hx.createImageData(w,h);for(let i=0;i<N;i++){hd.data[i*4]=hd.data[i*4+1]=hd.data[i*4+2]=255;hd.data[i*4+3]=hole[i]?0:255;}hx.putImageData(hd,0,0);
   const keep=mk(W,H),kx=keep.getContext("2d");kx.drawImage(full,0,0);kx.globalCompositeOperation="destination-in";const hq=mk(W,H),hqx=hq.getContext("2d");hqx.filter="blur("+Math.max(0.5,1/S*.6)+"px)";hqx.drawImage(hm,0,0,W,H);kx.drawImage(hq,0,0);
   bgx.drawImage(keep,0,0);}
  items.push({name:"Background",kind:"background",cv:bgc,x:0,y:0});
  const order={shape:0,person:1,subject:1,text:2};layers.sort((a,b)=>order[a.kind]-order[b.kind]);
  const textSel=new Uint8Array(N);for(const L of layers)if(L.kind==="text")for(let i=0;i<N;i++)if(L.mask[i])textSel[i]=1;
  for(const L of layers){
    if(L.kind==="person"||L.kind==="subject"){if(L.comp!=null&&A.alpha){const it=subjectLayer(A,L,textSel);if(it)items.push(it);continue;}}
    const bb=bbox(L.mask);if(!bb)continue;const pad=Math.round(3);
    const X0=Math.max(0,Math.floor((bb.x0-pad)/S)),Y0=Math.max(0,Math.floor((bb.y0-pad)/S)),X1=Math.min(W,Math.ceil((bb.x1+pad+1)/S)),Y1=Math.min(H,Math.ceil((bb.y1+pad+1)/S)),lw=X1-X0,lh=Y1-Y0;if(lw<4||lh<4)continue;
    const mc=mk(w,h),mx=mc.getContext("2d"),md=mx.createImageData(w,h);
    if(L.kind==="text"){for(let i=0;i<N;i++){const v=L.soft[i]>0&&L.mask[i]?Math.max(L.soft[i],.0):0;md.data[i*4]=md.data[i*4+1]=md.data[i*4+2]=255;md.data[i*4+3]=Math.round(clamp(v*1.1,0,1)*255);}}
    else{const sm=boxBlurF(Float32Array.from(L.mask),w,h,1);for(let i=0;i<N;i++){md.data[i*4]=md.data[i*4+1]=md.data[i*4+2]=255;md.data[i*4+3]=Math.round(clamp((sm[i]-.15)/.7,0,1)*255);}}
    mx.putImageData(md,0,0);
    const lc=mk(lw,lh),lx=lc.getContext("2d");lx.drawImage(full,X0,Y0,lw,lh,0,0,lw,lh);lx.globalCompositeOperation="destination-in";lx.imageSmoothingQuality="high";lx.drawImage(mc,X0*S,Y0*S,lw*S,lh*S,0,0,lw,lh);
    items.push({name:L.name,kind:L.kind,cv:lc,x:X0,y:Y0});
  }
  say("Done.");
  return {W,H,items};
}
// one cut-out layer at the matte resolution: soft edge, background colour pulled out of the edge, and the picture under any text filled in
function subjectLayer(A,L,textSel){
  const {mw,mh,Sm,W,H,w,h,S,N}=A,lab=A.lab,al=A.alpha,mpx=A.mpx;
  const comp=new Uint8Array(mw*mh);let x0=mw,y0=mh,x1=-1,y1=-1;
  for(let y=0;y<mh;y++)for(let x=0;x<mw;x++)if(lab[y*mw+x]===L.comp){comp[y*mw+x]=1;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}
  if(x1<0)return null;
  const pad=8;x0=Math.max(0,x0-pad);y0=Math.max(0,y0-pad);x1=Math.min(mw-1,x1+pad);y1=Math.min(mh-1,y1+pad);
  const cw=x1-x0+1,ch=y1-y0+1,reg=dilate(comp,mw,mh,5,5);
  const a=new Float32Array(cw*ch),solid=new Float32Array(cw*ch);
  for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){const i=(y+y0)*mw+x+x0,j=y*cw+x;const v=reg[i]?al[i]:0;a[j]=v;solid[j]=v>.93?1:0;}
  // pull colour from inside the object into the see-through edge, so no halo of the old background shows
  const r=Math.max(2,Math.round(Math.max(mw,mh)*.003)),ws=boxBlurF(solid,cw,ch,r),cs=[0,1,2].map(k=>{const t=new Float32Array(cw*ch);for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){const j=y*cw+x;if(solid[j])t[j]=mpx[((y+y0)*mw+x+x0)*4+k];}return boxBlurF(t,cw,ch,r);});
  // text that sits on this object: take it out of the cut-out and paint the object's own colours there
  let tHole=null,fillUp=null;
  {let any=false;const tw=new Float32Array(N);for(let i=0;i<N;i++)if(textSel[i]&&L.mask[i]){tw[i]=1;any=true;}
   if(any){const hm=dilate(Uint8Array.from(tw,v=>v?1:0),w,h,2,2),hole=new Uint8Array(N);for(let i=0;i<N;i++)hole[i]=(!L.mask[i]||hm[i])?1:0;
     const f=fillBackground(A.rgb,hole,w,h),fc=mk(w,h),fx=fc.getContext("2d"),id=fx.createImageData(w,h);for(let i=0;i<N;i++){id.data[i*4]=f[i*3];id.data[i*4+1]=f[i*3+1];id.data[i*4+2]=f[i*3+2];id.data[i*4+3]=255;}fx.putImageData(id,0,0);
     const up=mk(cw,ch),ux=up.getContext("2d");ux.imageSmoothingQuality="high";ux.drawImage(fc,x0*S/Sm,y0*S/Sm,cw*S/Sm,ch*S/Sm,0,0,cw,ch);fillUp=ux.getImageData(0,0,cw,ch).data;
     const sm=boxBlurF(Float32Array.from(hm),w,h,1),tc=mk(w,h),tx=tc.getContext("2d"),td=tx.createImageData(w,h);for(let i=0;i<N;i++){td.data[i*4+3]=Math.round(clamp(sm[i]*1.2,0,1)*255);}tx.putImageData(td,0,0);
     const tu=mk(cw,ch),tux=tu.getContext("2d");tux.imageSmoothingQuality="high";tux.drawImage(tc,x0*S/Sm,y0*S/Sm,cw*S/Sm,ch*S/Sm,0,0,cw,ch);const tdd=tux.getImageData(0,0,cw,ch).data;tHole=new Float32Array(cw*ch);for(let j=0;j<cw*ch;j++)tHole[j]=tdd[j*4+3]/255;
   }}
  const lc=mk(cw,ch),lx=lc.getContext("2d"),id=lx.createImageData(cw,ch);
  for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){const j=y*cw+x,i=((y+y0)*mw+x+x0)*4;let R=mpx[i],G=mpx[i+1],B=mpx[i+2],aa=a[j];
    if(aa<.93&&ws[j]>.02){const t=sstep((aa-.15)/.7),k=1/ws[j];R=cs[0][j]*k*(1-t)+R*t;G=cs[1][j]*k*(1-t)+G*t;B=cs[2][j]*k*(1-t)+B*t;}
    if(tHole&&tHole[j]>0){const t=tHole[j];R=R*(1-t)+fillUp[j*4]*t;G=G*(1-t)+fillUp[j*4+1]*t;B=B*(1-t)+fillUp[j*4+2]*t;}
    id.data[j*4]=R;id.data[j*4+1]=G;id.data[j*4+2]=B;id.data[j*4+3]=Math.round(aa*255);}
  lx.putImageData(id,0,0);
  let cv=lc,X=Math.round(x0/Sm),Y=Math.round(y0/Sm);
  if(Sm<1){const fw=Math.round(cw/Sm),fh=Math.round(ch/Sm);cv=mk(fw,fh);const c2=cv.getContext("2d");c2.imageSmoothingQuality="high";c2.drawImage(lc,0,0,fw,fh);}
  return {name:L.name,kind:"person",cv,x:X,y:Y};
}
async function separate(img,opts){const A=await analyse(img,opts);return build(A,(opts&&opts.onProgress)||(()=>{}));}


/* ---------- editing tools: click-to-cut, box cut, fill the hole a cut leaves ---------- */
// colour-based selection: everything connected to the clicked point that looks about the same (tol = how different is still "the same")
function wandAlpha(cv,sx,sy,tol){
  const w=cv.width,h=cv.height,d=cv.getContext("2d").getImageData(0,0,w,h).data;sx=clamp(sx|0,0,w-1);sy=clamp(sy|0,0,h-1);
  if(d[(sy*w+sx)*4+3]<20)return null;
  let r=0,g=0,b=0,n=0;for(let y=Math.max(0,sy-2);y<=Math.min(h-1,sy+2);y++)for(let x=Math.max(0,sx-2);x<=Math.min(w-1,sx+2);x++){const i=(y*w+x)*4;if(d[i+3]<20)continue;r+=d[i];g+=d[i+1];b+=d[i+2];n++;}
  r/=n;g/=n;b/=n;const t2=tol*tol,m=new Uint8Array(w*h),st=[sy*w+sx];m[sy*w+sx]=1;
  while(st.length){const p=st.pop(),x=p%w,y=(p-x)/w;
    for(const q of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1]){if(q<0||m[q])continue;const i=q*4;if(d[i+3]<20)continue;const dr=d[i]-r,dg=d[i+1]-g,db=d[i+2]-b;if(dr*dr+dg*dg+db*db<=t2){m[q]=1;st.push(q);}}}
  const f=Float32Array.from(m),sm=boxBlurF(dilate(m,w,h,1,1).map(v=>v),w,h,1);for(let i=0;i<f.length;i++)f[i]=clamp((sm[i]-.15)/.7,0,1)*(d[i*4+3]/255);
  return f;
}
// smart cut: the user draws a box around a person or object; the model finds the outline inside the box
async function boxAlpha(cv,rect,say){
  const w=cv.width,h=cv.height;let {x0,y0,x1,y1}=rect;x0=clamp(Math.floor(x0),0,w-1);y0=clamp(Math.floor(y0),0,h-1);x1=clamp(Math.ceil(x1),x0+8,w);y1=clamp(Math.ceil(y1),y0+8,h);
  const bw=x1-x0,bh=y1-y0,padx=Math.round(bw*.1),pady=Math.round(bh*.1),cx0=Math.max(0,x0-padx),cy0=Math.max(0,y0-pady),cx1=Math.min(w,x1+padx),cy1=Math.min(h,y1+pady),cw=cx1-cx0,ch=cy1-cy0;
  const sc=Math.min(1,900/Math.max(cw,ch)),mw=Math.max(8,Math.round(cw*sc)),mh=Math.max(8,Math.round(ch*sc));
  const cc=mk(mw,mh),cx=cc.getContext("2d");cx.fillStyle="#808080";cx.fillRect(0,0,mw,mh);cx.imageSmoothingQuality="high";cx.drawImage(cv,cx0,cy0,cw,ch,0,0,mw,mh);
  const P=await modelProb(cc,say),px=cx.getImageData(0,0,mw,mh).data,g01=new Float32Array(mw*mh);
  const src=cv.getContext("2d").getImageData(cx0,cy0,cw,ch).data,al0=mk(mw,mh).getContext("2d");
  for(let i=0;i<mw*mh;i++)g01[i]=(.299*px[i*4]+.587*px[i*4+1]+.114*px[i*4+2])/255;
  const a=matte(P,mw,mh,g01,.5,.35);
  // stay inside the box, keep the biggest piece
  const rx0=(x0-cx0)*sc,ry0=(y0-cy0)*sc,rx1=(x1-cx0)*sc,ry1=(y1-cy0)*sc,bin=new Uint8Array(mw*mh);
  for(let y=0;y<mh;y++)for(let x=0;x<mw;x++){if(x>=rx0&&x<=rx1&&y>=ry0&&y<=ry1&&a[y*mw+x]>.5)bin[y*mw+x]=1;}
  const k=components(bin,mw,mh);if(!k.comps.length)return null;const big=k.comps.sort((p,q)=>q.a-p.a)[0].id;
  const keep=new Uint8Array(mw*mh);for(let i=0;i<keep.length;i++)keep[i]=k.lab[i]===big?1:0;const kd=dilate(fillHoles(keep,mw,mh),mw,mh,4,4);
  const aa=mk(mw,mh),ax=aa.getContext("2d"),id=ax.createImageData(mw,mh);for(let i=0;i<mw*mh;i++){id.data[i*4]=id.data[i*4+1]=id.data[i*4+2]=255;id.data[i*4+3]=Math.round((kd[i]?a[i]:0)*255);}ax.putImageData(id,0,0);
  const up=mk(cw,ch),ux=up.getContext("2d");ux.imageSmoothingQuality="high";ux.drawImage(aa,0,0,cw,ch);const ud=ux.getImageData(0,0,cw,ch).data,out=new Float32Array(w*h);
  for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){const v=ud[(y*cw+x)*4+3]/255;if(v>0)out[(y+cy0)*w+x+cx0]=v*(src[(y*cw+x)*4+3]/255);}
  return out;
}
// paint over the area of a cut so the layer underneath has no hole (smooth colour grown in from the sides)
function inpaintCanvas(cv,alpha){
  const W=cv.width,H=cv.height,S=Math.min(1,520/Math.max(W,H)),w=Math.max(1,Math.round(W*S)),h=Math.max(1,Math.round(H*S)),N=w*h;
  const sc=mk(w,h),sx=sc.getContext("2d");sx.drawImage(cv,0,0,w,h);const px=sx.getImageData(0,0,w,h).data,rgb=new Float32Array(N*3),m=new Uint8Array(N);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,a=alpha[Math.min(H-1,Math.round(y/S))*W+Math.min(W-1,Math.round(x/S))];rgb[i*3]=px[i*4];rgb[i*3+1]=px[i*4+1];rgb[i*3+2]=px[i*4+2];m[i]=a>.04?1:0;}
  const hole=dilate(m,w,h,2,2),f=fillBackground(rgb,hole,w,h),fc=mk(w,h),fx=fc.getContext("2d"),id=fx.createImageData(w,h);
  for(let i=0;i<N;i++){id.data[i*4]=f[i*3];id.data[i*4+1]=f[i*3+1];id.data[i*4+2]=f[i*3+2];id.data[i*4+3]=hole[i]?255:0;}fx.putImageData(id,0,0);
  const out=mk(W,H),ox=out.getContext("2d");ox.drawImage(cv,0,0);
  const hm=mk(W,H),hx=hm.getContext("2d");hx.imageSmoothingQuality="high";hx.filter="blur("+Math.max(.5,.6/S)+"px)";hx.drawImage(fc,0,0,W,H);
  ox.drawImage(hm,0,0);return out;
}

/* ---------- PSD reader (8-bit and 16-bit RGB, raw and RLE channels) ---------- */
function readPsd(buf){
  const dv=new DataView(buf),u8=new Uint8Array(buf);let p=0;
  const i16=()=>{const v=dv.getInt16(p);p+=2;return v;},u16=()=>{const v=dv.getUint16(p);p+=2;return v;},i32=()=>{const v=dv.getInt32(p);p+=4;return v;},u32=()=>{const v=dv.getUint32(p);p+=4;return v;};
  const str=n=>{let s="";for(let i=0;i<n;i++)s+=String.fromCharCode(u8[p+i]);p+=n;return s;};
  if(str(4)!=="8BPS")throw new Error("This is not a Photoshop (PSD) file.");
  const ver=u16();if(ver!==1)throw new Error("Large PSB files are not supported. Save as a normal PSD.");p+=6;
  const nch=u16(),H=u32(),W=u32(),depth=u16(),mode=u16();
  if(mode!==3&&mode!==1&&mode!==4)throw new Error("Only RGB or grey PSD files are supported (colour mode "+mode+"). In Photoshop: Image → Mode → RGB Color.");
  if(depth!==8&&depth!==16)throw new Error("Only 8-bit or 16-bit PSD files are supported.");
  {let n=u32();p+=n;n=u32();p+=n;}   // colour mode data, image resources
  const liLen=u32(),liEnd=p+liLen;if(!liLen)throw new Error("This PSD has no layers (it is a flat picture).");
  const infoLen=u32(),infoEnd=p+infoLen;let count=i16();count=Math.abs(count);
  const recs=[];
  for(let n=0;n<count;n++){
    const top=i32(),left=i32(),bottom=i32(),right=i32(),nc=u16(),chans=[];for(let c=0;c<nc;c++){chans.push({id:i16(),len:u32()});}
    str(4);str(4);const opacity=u8[p++];p++;const flags=u8[p++];p++;const exLen=u32(),exEnd=p+exLen;
    let mrect=null;const mlen=u32();if(mlen>=16){mrect={top:dv.getInt32(p),left:dv.getInt32(p+4),bottom:dv.getInt32(p+8),right:dv.getInt32(p+12)};}p+=mlen;
    {const n=u32();p+=n;}   // blending ranges
    const nl=u8[p],name=str(1+nl);p+=(4-((1+nl)%4))%4;let uname="";
    while(p+12<=exEnd){const sig=str(4),key=str(4),len=u32(),e=p+len;if(key==="luni"){const l=u32();let s="";for(let k=0;k<l;k++)s+=String.fromCharCode(dv.getUint16(p+4+k*2)&0xffff);uname=s;}p=e+(len%2?1:0);}
    p=exEnd;recs.push({top,left,bottom,right,chans,opacity,flags,name:uname||name,mrect});
  }
  const bytes=depth/8,items=[];
  const unpack=(pos,w,h,comp)=>{   // returns Uint8Array w*h (8-bit values) and the position after
    const out=new Uint8Array(w*h);
    if(comp===0){for(let i=0;i<w*h;i++)out[i]=u8[pos+i*bytes];return [out,pos+w*h*bytes];}
    if(comp===1){let q=pos+h*2*(1);const rows=[];for(let y=0;y<h;y++)rows.push(dv.getUint16(pos+y*2));q=pos+h*2;
      for(let y=0;y<h;y++){const row=new Uint8Array(w*bytes);let o=0,e=q+rows[y],a=q;while(a<e&&o<row.length){const n=dv.getInt8(a++);if(n>=0){for(let k=0;k<=n&&o<row.length;k++)row[o++]=u8[a++];}else if(n!==-128){const v=u8[a++];for(let k=0;k<1-n&&o<row.length;k++)row[o++]=v;}}
        for(let x=0;x<w;x++)out[y*w+x]=row[x*bytes];q=e;}return [out,q];}
    throw new Error("This PSD uses ZIP-compressed layers. In Photoshop use Save As → Photoshop with Maximize Compatibility, or export the layers as PNG files.");
  };
  for(const r of recs){
    const w=Math.max(0,r.right-r.left),h=Math.max(0,r.bottom-r.top),planes={};
    for(const ch of r.chans){
      const start=p,comp=u16();let cw=w,chh=h;
      if(ch.id===-2||ch.id===-3){if(r.mrect){cw=Math.max(0,r.mrect.right-r.mrect.left);chh=Math.max(0,r.mrect.bottom-r.mrect.top);}else{cw=0;chh=0;}}
      if(cw>0&&chh>0&&ch.id>=-1){const [pl]=unpack(p,cw,chh,comp);planes[ch.id]=pl;}
      p=start+ch.len;
    }
    if(!w||!h)continue;const cv=mk(w,h),cx=cv.getContext("2d"),id=cx.createImageData(w,h);
    const R=planes[0],G=planes[1],B=planes[2],A=planes[-1];
    if(mode===1||mode===4){}
    for(let i=0;i<w*h;i++){id.data[i*4]=R?R[i]:(G?G[i]:0);id.data[i*4+1]=G?G[i]:(R?R[i]:0);id.data[i*4+2]=B?B[i]:(R?R[i]:0);id.data[i*4+3]=A?A[i]:255;}
    cx.putImageData(id,0,0);
    items.push({name:r.name||"Layer",kind:"layer",cv,x:r.left,y:r.top,vis:!(r.flags&2),opacity:r.opacity/255});
  }
  return {W,H,items:items.filter(i=>i.cv.width>0)};
}

window.TRMWO_SEP={get modelKind(){return MD.kind;},separate,analyse,build,subjects,readPsd,modelProb,modelLoad,fillBackground,wandAlpha,boxAlpha,inpaintCanvas};
})();
