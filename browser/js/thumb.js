/* Revival Studio: the automatic thumbnail
 * Loaded before the app (see index.html). The app calls TRMWO_thumb() once.
 * After the service the helper takes about two dozen pictures spread through the recording. Each one is scored for the preacher: a face
 * that is big enough, sharp (not mid-movement), well lit and not at the very edge. The best four are offered; the best is chosen for you.
 * The thumbnail is 1280×720 (what YouTube asks for): the picture, zoomed toward the face when the face is small, with the sermon title and
 * the preacher's name on the side away from the face, in the church colours and font from Overlays → Style, and the logo in a corner.
 * Saved as Thumbnail.jpg in the sermon pack folder (and offered as a download in the browser copy).
 * Used inside the Sermon pack dialog (mount) and on its own from Find (open). */
window.TRMWO_thumb=function(X){
const $=X.$,toast=(...a)=>X.toast(...a),sty=()=>X.sty(),oFont=(...a)=>X.oFont(...a);
const T={src:"",frames:[],best:[],pick:0,full:null,title:"",sub:"",look:"auto",busy:false,polling:0,host:null,gen:0};
const http=p=>X.helperHttp()+p;
const post=(p,b)=>fetch(http(p),{method:"POST",headers:{"content-type":"application/json","x-trmwo":"clip"},body:JSON.stringify(b||{})}).then(r=>r.json());
const img=u=>new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=u;});
/* the face finder (same small offline model as Smart Clips and Follow a person) */
let fa=null;async function finder(){if(fa)return fa;if(!window.faceapi)await new Promise((res,rej)=>{const s=document.createElement("script");s.src="vendor/faceapi/face-api.js";s.onload=res;s.onerror=rej;document.head.appendChild(s);});
  await faceapi.nets.tinyFaceDetector.loadFromUri("vendor/faceapi");fa=faceapi;return fa;}
/* how good a picture of the preacher is it? */
async function score(im){const c=document.createElement("canvas");c.width=im.width;c.height=im.height;const g=c.getContext("2d",{willReadFrequently:true});g.drawImage(im,0,0);
  let det=[];try{det=await fa.detectAllFaces(c,new fa.TinyFaceDetectorOptions({inputSize:416,scoreThreshold:.45}));}catch{}
  if(!det.length)return {s:0,face:null};
  const d=det.sort((a,b)=>b.box.height-a.box.height)[0],b=d.box,W=c.width,H=c.height,h=b.height/H,cx=(b.x+b.width/2)/W,cy=(b.y+b.height/2)/H;
  // sharpness: how much the face's edges change (a blurred, moving face scores low)
  const x0=Math.max(1,Math.floor(b.x)),y0=Math.max(1,Math.floor(b.y)),x1=Math.min(W-2,Math.ceil(b.x+b.width)),y1=Math.min(H-2,Math.ceil(b.y+b.height)),px=g.getImageData(0,0,W,H).data;
  const L=(x,y)=>{const q=(y*W+x)*4;return .3*px[q]+.59*px[q+1]+.11*px[q+2];};let sum=0,sq=0,n=0,lum=0;
  for(let y=y0;y<y1;y+=2)for(let x=x0;x<x1;x+=2){const v=4*L(x,y)-L(x-1,y)-L(x+1,y)-L(x,y-1)-L(x,y+1);sum+=v;sq+=v*v;n++;lum+=L(x,y);}
  const sharp=n?Math.sqrt(sq/n-(sum/n)**2):0,lit=n?lum/n/255:0;
  const sz=h<.06?h/.06*.5:h<.12?.5+(h-.06)/.06*.5:h<.45?1:.7,edge=Math.min(cx,1-cx)<.12?.5:1,light=lit<.2?.5:lit>.85?.7:1,sh=Math.min(1,sharp/14);
  return {s:Math.round(100*d.score*sz*edge*light*(.35+.65*sh)),face:{cx,cy,h,w:b.width/W},sharp:Math.round(sharp),lit};}
/* take the pictures and score them */
async function load(src,onProgress){T.src=src;T.frames=[];T.best=[];T.pick=0;T.full=null;const gen=++T.gen;
  let r;try{r=await post("/thumb-frames",{src,n:24});}catch{r={error:"The thumbnail needs the app's helper (the installed app)."};}
  if(r.error){onProgress&&onProgress({err:r.error});return;}
  try{await finder();}catch{onProgress&&onProgress({err:"The face finder could not start."});return;}
  const seen=new Set();
  for(;;){if(gen!==T.gen)return;let st;try{st=(await (await fetch(http("/thumb-state"),{cache:"no-store"})).json()).job;}catch{}
    if(!st){onProgress&&onProgress({err:"The pictures could not be taken."});return;}
    for(const f of st.frames)if(f.ok&&!seen.has(f.i)){seen.add(f.i);try{const im=await img(http("/thumb-frame?i="+f.i+"&r="+st.id));const sc=await score(im);T.frames.push({i:f.i,t:f.t,im,...sc});}catch{}}
    rank();onProgress&&onProgress({done:seen.size,of:24,state:st.state});
    if(st.state!=="working"){if(st.state==="failed")onProgress&&onProgress({err:st.err||"The pictures could not be taken."});break;}
    await new Promise(r=>setTimeout(r,700));}
  await choose(0);}
function rank(){const s=T.frames.slice().sort((a,b)=>b.s-a.s),out=[];for(const f of s){if(out.length>=4)break;if(!out.some(o=>Math.abs(o.t-f.t)<20))out.push(f);}
  if(!out.length&&T.frames.length)out.push(T.frames[Math.floor(T.frames.length/2)]);T.best=out;}
async function choose(k){T.pick=k;const f=T.best[k];if(!f)return;T.full=null;try{T.full=await img(http("/thumb-frame?i="+f.i+"&full=1&r="+T.gen));}catch{T.full=f.im;}render();}
/* the drawing: 1280 × 720 */
function wrap(g,t,w){const out=[];let line="";for(const wd of String(t).split(/\s+/).filter(Boolean)){const tt=line?line+" "+wd:wd;if(g.measureText(tt).width>w&&line){out.push(line);line=wd;}else line=tt;}if(line)out.push(line);return out;}
function compose(c){const f=T.best[T.pick],im=T.full||(f&&f.im);const g=c.getContext("2d"),W=c.width,H=c.height,u=H/720,st=sty(),acc=st.acc||"#f2b134",fam=st.fam;
  g.fillStyle="#0b0f18";g.fillRect(0,0,W,H);if(!im){return;}
  // zoom toward the face when it is small, keeping it off-centre on its own side
  const fc=f&&f.face,side=fc?(T.look==="auto"?(fc.cx<.5?"right":"left"):T.look):"left";
  let z=fc?Math.max(1,Math.min(2.2,.30/Math.max(.05,fc.h))):1;const k=Math.max(W/im.width,H/im.height)*z,dw=im.width*k,dh=im.height*k;
  let ox=(W-dw)/2,oy=(H-dh)/2;
  if(fc){const fx=fc.cx*dw,fy=fc.cy*dh,tx=side==="right"?W*.30:side==="left"?W*.70:W*.5,ty=H*.42;ox=Math.min(0,Math.max(W-dw,tx-fx));oy=Math.min(0,Math.max(H-dh,ty-fy));}
  g.drawImage(im,ox,oy,dw,dh);
  // a little more contrast and colour, like a designed thumbnail
  g.save();g.globalCompositeOperation="soft-light";g.fillStyle="rgba(255,255,255,.12)";g.fillRect(0,0,W,H);g.restore();
  // the shade behind the words
  const gr=side==="center"?g.createLinearGradient(0,H*.45,0,H):side==="right"?g.createLinearGradient(W,0,W*.35,0):g.createLinearGradient(0,0,W*.65,0);
  gr.addColorStop(0,"rgba(5,8,14,.92)");gr.addColorStop(.55,"rgba(5,8,14,.65)");gr.addColorStop(1,"rgba(5,8,14,0)");g.fillStyle=gr;g.fillRect(0,0,W,H);
  // title and name
  const title=(T.title||"Sunday service").toUpperCase(),tw=side==="center"?W*.86:W*.5,x=side==="right"?W-48*u-tw:side==="center"?(W-tw)/2:48*u;
  let s=118*u,lines;for(;;){g.font=oFont(900,s,fam);lines=wrap(g,title,tw);if((lines.length<=3&&lines.every(l=>g.measureText(l).width<=tw))||s<40*u)break;s-=4*u;}
  const lh=s*1.02,block=lines.length*lh+(T.sub?56*u:0),y0=side==="center"?H-48*u-block:(H-block)/2;
  g.textBaseline="top";g.textAlign=side==="right"?"right":side==="center"?"center":"left";const ax=side==="right"?x+tw:side==="center"?W/2:x;
  g.lineJoin="round";lines.forEach((l,i)=>{g.font=oFont(900,s,fam);g.lineWidth=10*u;g.strokeStyle="rgba(0,0,0,.55)";g.strokeText(l,ax,y0+i*lh);g.fillStyle=i===lines.length-1?acc:"#ffffff";g.fillText(l,ax,y0+i*lh);});
  if(T.sub){const sy=y0+lines.length*lh+12*u;g.font=oFont(700,38*u,fam);const sw=g.measureText(T.sub).width+36*u,bx=side==="right"?ax-sw:side==="center"?ax-sw/2:ax;
    g.fillStyle=acc;g.beginPath();g.roundRect?g.roundRect(bx,sy,sw,52*u,10*u):g.rect(bx,sy,sw,52*u);g.fill();g.fillStyle="#111111";g.textAlign="center";g.fillText(T.sub,bx+sw/2,sy+8*u);}
  const logo=X.LOGO;if(logo&&logo.complete&&logo.naturalWidth){const ls=86*u,lx=side==="right"?36*u:W-36*u-ls;g.globalAlpha=.95;g.drawImage(logo,lx,30*u,ls,ls);g.globalAlpha=1;}
  g.textAlign="left";}
/* the panel (inside the sermon pack, or its own dialog) */
function css(){if(document.getElementById("thumbCss"))return;const s=document.createElement("style");s.id="thumbCss";s.textContent=
".thbox .throw{display:flex;gap:6px;margin:6px 0}.thbox .throw button{flex:1;padding:0;border:2px solid transparent;border-radius:6px;overflow:hidden;background:#000;cursor:pointer;aspect-ratio:16/9}"+
".thbox .throw button.on{border-color:var(--gold)}.thbox .throw img{width:100%;height:100%;object-fit:cover;display:block}.thbox canvas{width:100%;border-radius:8px;display:block;background:#0b0f18}"+
".thbox .grid{display:grid;grid-template-columns:1fr 1fr auto;gap:6px;margin:6px 0}#dlgThumb{width:min(640px,calc(100vw - 24px));background:var(--panel);color:var(--fg);border:1px solid var(--line-2);border-radius:12px;padding:16px}#dlgThumb::backdrop{background:#000a}";document.head.appendChild(s);}
function mount(box,src){css();T.host=box;box.classList.add("thbox");
  box.innerHTML=`<canvas width="1280" height="720" aria-label="Thumbnail preview"></canvas><div class="hint th-msg" role="status">Taking pictures from the recording…</div><div class="throw"></div>
  <div class="grid"><input class="inp th-title" maxlength="60" placeholder="Sermon title" aria-label="Sermon title"><input class="inp th-sub" maxlength="40" placeholder="Preacher's name" aria-label="Preacher's name">
  <select class="inp th-look" aria-label="Where the words go"><option value="auto">Words beside the face</option><option value="left">Words on the left</option><option value="right">Words on the right</option><option value="center">Words at the bottom</option></select></div>`;
  T.title=X.title();T.sub=X.preacher();box.querySelector(".th-title").value=T.title;box.querySelector(".th-sub").value=T.sub;box.querySelector(".th-look").value=T.look;
  box.querySelector(".th-title").oninput=e=>{T.title=e.target.value;render();};box.querySelector(".th-sub").oninput=e=>{T.sub=e.target.value;render();};box.querySelector(".th-look").onchange=e=>{T.look=e.target.value;render();};
  load(src,p=>{const m=box.querySelector(".th-msg");if(!m)return;if(p.err){m.textContent=p.err;return;}
    m.textContent=p.state==="working"?`Looking for the best picture of the preacher… (${p.done} of ${p.of})`:T.best.length&&T.best[0].s>0?"The best picture is chosen. Click another to use it instead.":"No clear face was found; the middle of the service is used. Click another picture if you prefer.";
    thumbs();});}
function thumbs(){const row=T.host&&T.host.querySelector(".throw");if(!row)return;row.innerHTML="";
  T.best.forEach((f,k)=>{const b=document.createElement("button");b.type="button";b.className=k===T.pick?"on":"";b.title=`At ${X.hms(f.t)} · score ${f.s}`;b.setAttribute("aria-label","Use the picture at "+X.hms(f.t));
    const i=document.createElement("img");i.src=f.im.src;i.alt="";b.appendChild(i);b.onclick=async()=>{await choose(k);thumbs();};row.appendChild(b);});}
function render(){const c=T.host&&T.host.querySelector("canvas");if(c)compose(c);}
function data(){const c=document.createElement("canvas");c.width=1280;c.height=720;compose(c);return c.toDataURL("image/jpeg",.9);}
const ready=()=>!!(T.best.length&&(T.full||T.best[T.pick]));
async function save(){if(!ready())return {error:"The thumbnail isn't ready yet."};const d=data();
  try{const r=await post("/thumb-save",{src:T.src,data:d});if(r.error)throw new Error(r.error);return r;}
  catch(e){try{const b=await (await fetch(d)).blob();X.saveBlob(b,"Thumbnail.jpg");return {ok:true,file:"Thumbnail.jpg (downloaded)"};}catch{return {error:String(e.message||e)};}}}
let dlg=null;
function open(src){src=src||X.lastRec();if(!src){toast("Make a recording with the built-in recorder first. The thumbnail is taken from it.",5000);return;}css();
  if(!dlg){dlg=document.createElement("dialog");dlg.id="dlgThumb";dlg.innerHTML=`<h3 style="margin:0 0 4px">Thumbnail</h3><div class="hint">1280 × 720, the size YouTube asks for. Saved as Thumbnail.jpg in the sermon pack folder.</div><div id="thHost"></div>
    <div class="line" style="justify-content:flex-end;gap:8px;margin-top:8px"><button class="btn" id="thClose" type="button">Close</button><button class="btn primary" id="thSave" type="button">Save the thumbnail</button></div>`;
    document.body.appendChild(dlg);$("#thClose").onclick=()=>dlg.close();
    $("#thSave").onclick=async()=>{const r=await save();toast(r.error?"The thumbnail was not saved: "+r.error:"Thumbnail saved: "+r.file,6000);if(!r.error)dlg.close();};}
  mount($("#thHost"),src);dlg.showModal();}
return {mount,open,save,ready,compose,T};
};
