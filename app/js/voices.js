/* Revival Studio: knowing who is speaking (voice prints for Autopilot)
 * Loaded before the app. Autopilot calls TRMWO_voices() once.
 * Each person is taught once (about 30 s of their talking, live or from a recording). From that RS keeps a small voice print: the shape of
 * their voice (MFCC: how the sound's energy spreads over pitch bands, the way voices differ) summed up as a mix of 8 bell curves (a GMM).
 * The recording itself is not kept. While Autopilot watches, the last 3 seconds of speech are compared with each print every second; the
 * closest one wins if it is close enough, otherwise the voice is "unknown". Plain maths, no download, very light on the computer.
 * Prints stay on this computer only (in the app's own storage). */
window.TRMWO_voices=function(X){
const store=X.store;
const N=1024,NM=26,NC=12,K=8;                       // frame, mel bands, coefficients kept (c1..c12), bell curves per voice
let VOICES=(store.get("apVoices",[])||[]).filter(v=>v&&v.name&&(v.model||v.face));   // people: a voice print, a face print (faces.js), or both
const saveV=()=>store.set("apVoices",VOICES);

/* ---------- sound -> voice features (MFCC) ---------- */
const HANN=new Float32Array(N).map((_,i)=>.5-.5*Math.cos(2*Math.PI*i/(N-1)));
function fft(re,im){   // in place, radix 2
  const n=re.length;for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
  for(let len=2;len<=n;len<<=1){const a=-2*Math.PI/len,wr=Math.cos(a),wi=Math.sin(a);
    for(let i=0;i<n;i+=len){let cr=1,ci=0;for(let k=0;k<len/2;k++){const ur=re[i+k],ui=im[i+k],vr=re[i+k+len/2]*cr-im[i+k+len/2]*ci,vi=re[i+k+len/2]*ci+im[i+k+len/2]*cr;
      re[i+k]=ur+vr;im[i+k]=ui+vi;re[i+k+len/2]=ur-vr;im[i+k+len/2]=ui-vi;const t=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=t;}}}
}
const MEL={};
function melBank(sr){
  if(MEL[sr])return MEL[sr];
  const mel=f=>2595*Math.log10(1+f/700),inv=m=>700*(Math.pow(10,m/2595)-1),lo=mel(100),hi=mel(Math.min(7000,sr/2-100));
  const pts=[];for(let i=0;i<NM+2;i++)pts.push(Math.floor(inv(lo+(hi-lo)*i/(NM+1))*N/sr));
  const bank=[];for(let m=1;m<=NM;m++){const f=[];for(let k=pts[m-1];k<=pts[m+1];k++){const w=k<pts[m]?(k-pts[m-1])/Math.max(1,pts[m]-pts[m-1]):(pts[m+1]-k)/Math.max(1,pts[m+1]-pts[m]);if(w>0)f.push([k,w]);}bank.push(f);}
  const dct=[];for(let c=1;c<=NC;c++){const r=new Float32Array(NM);for(let m=0;m<NM;m++)r[m]=Math.cos(Math.PI*c*(m+.5)/NM);dct.push(r);}
  return MEL[sr]={bank,dct};
}
const re=new Float32Array(N),im=new Float32Array(N),lm=new Float32Array(NM);
function mfcc(td,sr){
  let e=0;for(let i=0;i<N;i++){re[i]=td[i]*HANN[i];im[i]=0;e+=td[i]*td[i];}
  if(Math.sqrt(e/N)<.003)return null;   // too quiet to say anything about the voice
  fft(re,im);const {bank,dct}=melBank(sr);
  for(let m=0;m<NM;m++){let s=0;for(const [k,w] of bank[m])s+=w*(re[k]*re[k]+im[k]*im[k]);lm[m]=Math.log(s+1e-10);}
  const out=new Float32Array(NC);for(let c=0;c<NC;c++){let s=0;const r=dct[c];for(let m=0;m<NM;m++)s+=r[m]*lm[m];out[c]=s;}
  return out;
}
/* features from a recording: the same 1024-sample pieces, one every 50 ms (as the live check takes them) */
async function fileFeatures(file,sr){
  const ac=new OfflineAudioContext(1,1,sr),buf=await ac.decodeAudioData(await file.arrayBuffer());
  const len=Math.ceil(buf.duration*sr),oc=new OfflineAudioContext(1,len,sr),src=oc.createBufferSource();src.buffer=buf;src.connect(oc.destination);src.start();
  const x=(await oc.startRendering()).getChannelData(0),hop=Math.round(sr*.05),F=[];
  for(let i=0;i+N<=x.length&&F.length<4000;i+=hop){const f=mfcc(x.subarray(i,i+N),sr);if(f)F.push(f);}
  return F;
}
/* ---------- the voice print: 8 bell curves (diagonal GMM) ---------- */
function train(F){
  const D=NC,n=F.length;let seed=12345;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
  const gm=new Float64Array(D),gv=new Float64Array(D);for(const f of F)for(let d=0;d<D;d++)gm[d]+=f[d]/n;for(const f of F)for(let d=0;d<D;d++)gv[d]+=(f[d]-gm[d])**2/n;
  const floor=gv.map(v=>Math.max(1e-3,v*.01));
  // start: k-means++ then a few rounds of k-means
  let mu=[F[Math.floor(rnd()*n)].slice()];
  while(mu.length<K){const d2=F.map(f=>Math.min(...mu.map(m=>{let s=0;for(let d=0;d<D;d++)s+=(f[d]-m[d])**2;return s;})));const tot=d2.reduce((a,b)=>a+b,0);let r=rnd()*tot,i=0;for(;i<n-1&&r>d2[i];i++)r-=d2[i];mu.push(F[i].slice());}
  for(let it=0;it<6;it++){const sum=mu.map(()=>new Float64Array(D)),cnt=new Array(K).fill(0);
    for(const f of F){let b=0,bd=1e30;for(let k=0;k<K;k++){let s=0;for(let d=0;d<D;d++)s+=(f[d]-mu[k][d])**2;if(s<bd){bd=s;b=k;}}cnt[b]++;for(let d=0;d<D;d++)sum[b][d]+=f[d];}
    mu=mu.map((m,k)=>cnt[k]?Array.from(sum[k],v=>v/cnt[k]):m);}
  let w=new Array(K).fill(1/K),va=mu.map(()=>Array.from(gv));
  for(let it=0;it<8;it++){   // EM
    const W=new Array(K).fill(0),M=mu.map(()=>new Float64Array(D)),V=mu.map(()=>new Float64Array(D)),r=new Float64Array(K);
    for(const f of F){let mx=-1e300;for(let k=0;k<K;k++){r[k]=comp(f,w[k],mu[k],va[k]);if(r[k]>mx)mx=r[k];}let s=0;for(let k=0;k<K;k++){r[k]=Math.exp(r[k]-mx);s+=r[k];}
      for(let k=0;k<K;k++){const g=r[k]/s;W[k]+=g;for(let d=0;d<D;d++){M[k][d]+=g*f[d];V[k][d]+=g*f[d]*f[d];}}}
    for(let k=0;k<K;k++){if(W[k]<1e-6)continue;w[k]=W[k]/n;for(let d=0;d<D;d++){const m=M[k][d]/W[k];mu[k][d]=m;va[k][d]=Math.max(floor[d],V[k][d]/W[k]-m*m);}}
  }
  return {w,mu:mu.map(m=>Array.from(m,v=>+v.toFixed(4))),va:va.map(v=>Array.from(v,x=>+x.toFixed(5)))};
}
function comp(f,w,m,v){let s=Math.log(w+1e-12);for(let d=0;d<f.length;d++){s-=.5*(Math.log(2*Math.PI*v[d])+(f[d]-m[d])**2/v[d]);}return s;}
function ll(f,M){let mx=-1e300;const a=[];for(let k=0;k<M.w.length;k++){const c=comp(f,M.w[k],M.mu[k],M.va[k]);a.push(c);if(c>mx)mx=c;}let s=0;for(const c of a)s+=Math.exp(c-mx);return mx+Math.log(s);}
const avgLL=(F,M)=>F.reduce((a,f)=>a+ll(f,M),0)/F.length;
/* teach a voice: 70% to build the print, 30% to learn how close this voice scores against its own print (the "close enough" line) */
function teach(name,role,cam,F){
  if(F.length<150)throw new Error("Not enough speech: about "+Math.round(F.length/20)+" s heard. Record at least 10 seconds of talking (30 s is better).");
  const cut=Math.floor(F.length*.7),M=train(F.slice(0,cut)),val=F.slice(cut),wins=[];
  for(let i=0;i+40<=val.length;i+=20)wins.push(avgLL(val.slice(i,i+40),M));
  if(!wins.length)wins.push(avgLL(val,M));
  const mean=wins.reduce((a,b)=>a+b,0)/wins.length,sd=Math.sqrt(wins.reduce((a,b)=>a+(b-mean)**2,0)/wins.length);
  const old=VOICES.find(x=>x.name.toLowerCase()===String(name).slice(0,40).toLowerCase());
  const v=Object.assign(old||{id:"v"+Date.now().toString(36)},{name:String(name).slice(0,40),role,model:M,thr:+(mean-Math.max(3*sd,2.5)).toFixed(3),n:F.length,at:Date.now()});
  if(cam||!old)v.cam=cam||"";if(!old)VOICES.push(v);saveV();return v;
}
/* ---------- live: who is speaking now ---------- */
const LIVE=[];   // the last 3 s of voice features
function feed(td,sr){const f=mfcc(td,sr);if(f){LIVE.push(f);}else LIVE.push(null);if(LIVE.length>60)LIVE.shift();}
function who(){
  const F=LIVE.filter(Boolean);if(F.length<25)return null;
  const VV=VOICES.filter(v=>v.model);if(!VV.length)return null;
  const sc=VV.map(v=>({v,s:avgLL(F,v.model)})).sort((a,b)=>b.s-a.s),b=sc[0],second=sc[1];
  const margin=second?b.s-second.s:9;
  if(b.s<b.v.thr||margin<.4)return {v:null,score:b.s,margin};
  return {v:b.v,score:b.s,margin,sure:Math.max(0,Math.min(1,(b.s-b.v.thr)/4+.5))};
}
/* recording a voice live: features are gathered for a set time from the same sound Autopilot hears */
let REC=null;
function recStart(secs){REC={F:[],until:performance.now()+secs*1000};}
function recFeed(td,sr){if(!REC)return;const f=mfcc(td,sr);if(f)REC.F.push(f);}
function recState(){return REC?{left:Math.max(0,(REC.until-performance.now())/1000),n:REC.F.length}:null;}
function recTake(){const F=REC?REC.F:[];REC=null;return F;}
return {feed,who,teach,fileFeatures,recStart,recFeed,recState,recTake,list:()=>VOICES,remove:id=>{VOICES=VOICES.filter(v=>v.id!==id);saveV();},
  setCam:(id,cam)=>{const v=VOICES.find(x=>x.id===id);if(v){v.cam=cam;saveV();}},addPerson:(name,role,cam)=>{name=String(name).trim().slice(0,40);if(!name)throw new Error("Type the person's name first.");let v=VOICES.find(x=>x.name.toLowerCase()===name.toLowerCase());if(!v){v={id:"v"+Date.now().toString(36),name,role,cam:cam||""};VOICES.push(v);}saveV();return v;},
  setFace:(id,face)=>{const v=VOICES.find(x=>x.id===id);if(v){v.face=face;saveV();}},
  setNm:(id,nm)=>{const v=VOICES.find(x=>x.id===id);if(v){v.nm=nm;saveV();}},clearLive:()=>{LIVE.length=0;}};
};
