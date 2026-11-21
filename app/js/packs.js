/* Revival Studio: template packs
 * Loaded before the app (see index.html). The app calls TRMWO_packs() once and hands over what this part borrows from the rest of the app (X).
 * A template pack is ONE zip file that carries looks: the look of verses, lyrics and points (colours, fonts, a picture behind the words) and
 * sets of slides (the words, colours and photo of each slide).
 * A pack holds pack.json (the list of looks) and, optionally, fonts and pictures. Importing a pack adds its looks to "Theme for verses, lyrics
 * and points"; the panel under it edits a look with colour pickers and sliders and exports the pack again.
 * Packs come from other people, so nothing in a pack is trusted: every value is checked, only fonts and pictures are accepted, sizes are capped,
 * and nothing in a pack can run (it is data only).
 *
 * pack.json:
 *  { "format":1, "id":"grace-gold", "name":"Grace Gold", "author":"…", "version":1,
 *    "fonts":[ {"name":"Grace Head", "file":"fonts/head.woff2", "weight":"600"} ],
 *    "themes":[ { "name":"Morning", "bg":["#101a33","#1d3566"], "fg":"#ffffff", "ref":"#f2c45a", "bar":"rgba(8,20,43,.88)", "lh":1.25,
 *                 "serif":true, "verse":{"font":"Grace Head","weight":600}, "reference":{"font":"Barlow Condensed","weight":700},
 *                 "image":"images/morning.jpg", "dim":40 } ],
 *    "slides":[ { "id":"first-time", "title":"FIRST TIME\nWITH US?", "sub":"…", "extra":"…", "side":"right", "pal":"dusk", "photo":"images/first.jpg" } ] }
 */
window.TRMWO_packs=function(X){
const esc=v=>String(v).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const $=X.$,store=X.store,toast=(...a)=>X.toast(...a),THEMES=X.THEMES,idb=()=>X.idb(),S=X.S;
const MAXZIP=80e6,MAXFILE=30e6,MAXFILES=120,MAXTHEMES=12,MAXFONTS=12;
const OK_EXT={json:"application/json",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",woff2:"font/woff2",woff:"font/woff",ttf:"font/ttf",otf:"font/otf"};
const extOf=p=>(String(p).split(".").pop()||"").toLowerCase();
const isFont=p=>/^(woff2?|ttf|otf)$/.test(extOf(p)),isPic=p=>/^(png|jpe?g|webp)$/.test(extOf(p));

/* ---------- checking what comes from a file ---------- */
const clr=(v,d)=>typeof v==="string"&&/^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+|1\.0+)\s*)?\))$/i.test(v.trim())?v.trim():d;
const num=(v,lo,hi,d)=>{v=+v;return isFinite(v)?Math.min(hi,Math.max(lo,v)):d;};
const text=(v,d,n=60)=>{v=typeof v==="string"?v.replace(/[^\p{L}\p{N} _\-.'&]/gu,"").trim().slice(0,n):"";return v||d;};
const famName=(v,d)=>{v=typeof v==="string"?v.replace(/[^\p{L}\p{N} _\-]/gu,"").trim().slice(0,50):"";return v||d;};
const slug=v=>String(v||"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,40);
const wt=(v,d)=>{v=+v;return [300,400,500,600,700,800,900].includes(v)?v:d;};
const fpath=v=>typeof v==="string"&&/^[\w\-. \/]{1,120}$/.test(v)&&!v.includes("..")&&!v.startsWith("/")?v:"";
function cleanTheme(t,d){
  t=t&&typeof t==="object"?t:{};
  const bgA=Array.isArray(t.bg)?t.bg:[];
  return {name:text(t.name,d.name),bg:[clr(bgA[0],d.bg[0]),clr(bgA[1]??bgA[0],d.bg[1])],fg:clr(t.fg,d.fg),ref:clr(t.ref,d.ref),bar:clr(t.bar,d.bar),
    lh:num(t.lh,1,1.8,d.lh),serif:!!t.serif,
    verse:{font:famName(t.verse&&t.verse.font,d.verse.font),weight:wt(t.verse&&t.verse.weight,d.verse.weight)},
    reference:{font:famName(t.reference&&t.reference.font,d.reference.font),weight:wt(t.reference&&t.reference.weight,d.reference.weight)},
    image:fpath(t.image)&&isPic(t.image)?t.image:"",dim:num(t.dim,0,90,40)};
}
const SLIDE_MAX=40,SD_ENUM={side:["right","left","center"],ptreat:["dark","duotone","none"],sstyle:["rows","icons"]};
const line=(v,n=300)=>typeof v==="string"?v.replace(/[\u0000-\u0009\u000b-\u001f]/g,"").slice(0,n):"";
function cleanSlide(x){
  if(!x||typeof x!=="object"||typeof x.id!=="string"||!/^[a-z0-9-]{1,40}$/.test(x.id))return null;
  const o={id:x.id};
  for(const k of ["eyebrow","script","title","sub","extra"])if(typeof x[k]==="string")o[k]=line(x[k]);
  for(const k in SD_ENUM)if(SD_ENUM[k].includes(x[k]))o[k]=x[k];
  if(typeof x.pal==="string"&&/^[A-Za-z0-9]{1,24}$/.test(x.pal))o.pal=x.pal;
  for(const k of ["cBg","cBg2","cInk","cAc"]){const c=clr(x[k],"");if(c)o[k]=c;}
  if(typeof x.tfont==="string"&&x.tfont.trim())o.tfont=famName(x.tfont,"");
  if(!o.tfont)delete o.tfont;
  if(x.tsz!=null)o.tsz=num(x.tsz,50,140,100);
  if(typeof x.fx==="boolean")o.fx=x.fx;
  if(fpath(x.photo)&&isPic(x.photo))o.photo=x.photo;
  return o;
}
const DEF={name:"Look",bg:["#08142b","#173564"],fg:"#ffffff",ref:"#f2c45a",bar:"rgba(8,20,43,.88)",lh:1.22,verse:{font:"Barlow",weight:600},reference:{font:"Barlow Condensed",weight:700}};
function cleanManifest(m,files){
  if(!m||typeof m!=="object")throw new Error("pack.json is not readable.");
  const id=slug(m.id||m.name);if(!id)throw new Error("The pack has no name.");
  const fonts=(Array.isArray(m.fonts)?m.fonts:[]).slice(0,MAXFONTS).map(f=>({name:famName(f&&f.name,""),file:fpath(f&&f.file),weight:wt(f&&f.weight,400)})).filter(f=>f.name&&f.file&&isFont(f.file)&&files.has(f.file));
  const themes=(Array.isArray(m.themes)?m.themes:[]).slice(0,MAXTHEMES).map((t,i)=>cleanTheme(t,{...DEF,name:"Look "+(i+1)}));
  for(const t of themes)if(t.image&&!files.has(t.image))t.image="";
  const slides=(Array.isArray(m.slides)?m.slides:[]).slice(0,SLIDE_MAX).map(cleanSlide).filter(x=>x);
  for(const x of slides)if(x.photo&&!files.has(x.photo))delete x.photo;
  if(!themes.length&&!slides.length)throw new Error("The pack has no looks or slides in it.");
  return {format:1,id,name:text(m.name,id),author:text(m.author,"",60),version:num(m.version,1,9999,1)|0,fonts,themes,slides};
}

/* ---------- reading and writing a zip (no library) ---------- */
async function inflate(u8,limit){
  const ds=new DecompressionStream("deflate-raw"),w=ds.writable.getWriter();w.write(u8).catch(()=>{});w.close().catch(()=>{});
  const r=ds.readable.getReader(),parts=[];let n=0;
  for(;;){const {done,value}=await r.read();if(done)break;n+=value.length;if(n>limit){try{await r.cancel();}catch{}throw new Error("A file in the pack is too big.");}parts.push(value);}
  const o=new Uint8Array(n);let p=0;for(const c of parts){o.set(c,p);p+=c.length;}return o;
}
async function unzip(buf){
  if(buf.byteLength>MAXZIP)throw new Error("That pack is too big (over 80 MB).");
  const u=new Uint8Array(buf),dv=new DataView(buf);let e=-1;
  for(let i=u.length-22;i>=Math.max(0,u.length-70000);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break;}
  if(e<0)throw new Error("That isn't a zip file.");
  let n=dv.getUint16(e+10,true),p=dv.getUint32(e+16,true);
  if(n>MAXFILES)throw new Error("That pack has too many files.");
  const out=new Map();let total=0;
  for(;n>0;n--){
    if(p+46>u.length||dv.getUint32(p,true)!==0x02014b50)break;
    const m=dv.getUint16(p+10,true),cs=dv.getUint32(p+20,true),us=dv.getUint32(p+24,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true);
    const name=new TextDecoder().decode(u.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;
    if(name.endsWith("/")||/^__MACOSX\/|(^|\/)\.DS_Store$/.test(name))continue;
    if(us>MAXFILE)throw new Error("A file in the pack is too big.");
    const ln=dv.getUint16(lo+26,true),lx=dv.getUint16(lo+28,true),st=lo+30+ln+lx,raw=u.subarray(st,st+cs);
    let data;if(m===0)data=raw.slice();else if(m===8)data=await inflate(raw,MAXFILE);else throw new Error("That zip uses a method RS can't read. Make it again with a normal zip.");
    total+=data.length;if(total>MAXZIP)throw new Error("That pack is too big (over 80 MB).");
    out.set(name.replace(/^\.\//,""),data);
  }
  return out;
}
function crc32(b){let c,t=crc32.t;if(!t){t=crc32.t=new Uint32Array(256);for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}}c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=t[(c^b[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
function zipStore(files){
  const enc=new TextEncoder(),parts=[],cd=[];let off=0;
  for(const [name,data] of files){
    const nb=enc.encode(name),db=typeof data==="string"?enc.encode(data):data,crc=crc32(db);
    const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint32(14,crc,true);h.setUint32(18,db.length,true);h.setUint32(22,db.length,true);h.setUint16(26,nb.length,true);
    parts.push(new Uint8Array(h.buffer),nb,db);
    const c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint32(16,crc,true);c.setUint32(20,db.length,true);c.setUint32(24,db.length,true);c.setUint16(28,nb.length,true);c.setUint32(42,off,true);
    cd.push(new Uint8Array(c.buffer),nb);off+=30+nb.length+db.length;}
  const cdl=cd.reduce((a,x)=>a+x.length,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cdl,true);e.setUint32(16,off,true);
  return new Blob([...parts,...cd,new Uint8Array(e.buffer)],{type:"application/zip"});
}

/* ---------- the packs held here ---------- */
const PACKS=new Map();   // id -> {manifest, files:Map(path -> Blob), fonts:Map(path -> family), imgs:Map(path -> Image)}
const themeId=(pid,i)=>"pk:"+pid+":"+i;
const isPk=id=>typeof id==="string"&&id.startsWith("pk:");
const famCss=(pk,name)=>pk.manifest.fonts.some(f=>f.name===name)?"PK-"+pk.manifest.id+"-"+name:name;
const fontStr=(pk,t,which)=>`${t[which].weight} {s}px "${famCss(pk,t[which].font)}", ${t.serif?"Georgia, serif":"system-ui, sans-serif"}`;
function changed(){X.themeChanged();}
function putTheme(pk,i){
  const t=pk.manifest.themes[i],id=themeId(pk.manifest.id,i);
  THEMES[id]={bg:t.bg.slice(),fg:t.fg,ref:t.ref,bar:t.bar,lh:t.lh,font:fontStr(pk,t,"verse"),refFont:fontStr(pk,t,"reference"),img:t.image?pk.imgs.get(t.image)||null:null,dim:t.dim};
}
async function loadAssets(pk){
  for(const f of pk.manifest.fonts){
    if(pk.fonts.has(f.file))continue;
    try{const ff=new FontFace("PK-"+pk.manifest.id+"-"+f.name,await pk.files.get(f.file).arrayBuffer(),{weight:String(f.weight)});await ff.load();document.fonts.add(ff);pk.fonts.set(f.file,ff);}catch(e){console.warn("pack font",f.file,e);}
  }
  for(const t of pk.manifest.themes){
    if(!t.image||pk.imgs.has(t.image))continue;
    const url=URL.createObjectURL(pk.files.get(t.image)),im=new Image();im.src=url;
    await new Promise(r=>{im.onload=r;im.onerror=r;});pk.imgs.set(t.image,im);
  }
}
function drop(pid){
  const pk=PACKS.get(pid);if(!pk)return;
  for(const k of Object.keys(THEMES))if(k.startsWith("pk:"+pid+":"))delete THEMES[k];
  for(const ff of pk.fonts.values())try{document.fonts.delete(ff);}catch{}
  for(const im of pk.imgs.values())try{URL.revokeObjectURL(im.src);}catch{}
  PACKS.delete(pid);
}
async function install(manifest,files){
  drop(manifest.id);
  const pk={manifest,files,fonts:new Map(),imgs:new Map()};PACKS.set(manifest.id,pk);
  await loadAssets(pk);
  manifest.themes.forEach((_,i)=>putTheme(pk,i));
  return pk;
}
/* saving: the pack's manifest and its files go into the app's storage (IndexedDB) */
async function persist(pid){
  const pk=PACKS.get(pid);if(!pk)return;
  const o={};for(const [p,b] of pk.files)o[p]=b;
  await idb().put("pack:"+pid,{manifest:pk.manifest,files:o});
  const ix=new Set((await idb().get("pack:index"))||[]);ix.add(pid);await idb().put("pack:index",[...ix]);
}
const saveSoon=pid=>{clearTimeout(saveSoon.t);saveSoon.t=setTimeout(()=>persist(pid).catch(e=>toast("The look couldn't be saved: "+e.message,4000,"warn")),400);};
async function removePack(pid){
  drop(pid);
  try{await idb().del("pack:"+pid);const ix=((await idb().get("pack:index"))||[]).filter(x=>x!==pid);await idb().put("pack:index",ix);}catch{}
  if(isPk(S.theme)&&!THEMES[S.theme]){S.theme="midnight";store.set("theme",S.theme);}
  options();ui();changed();
}

/* ---------- import and export ---------- */
async function importFile(file){
  try{
    const files=await unzip(await file.arrayBuffer()),pj=files.get("pack.json")||[...files].find(([k])=>/(^|\/)pack\.json$/.test(k))?.[1];
    if(!pj)throw new Error("That zip has no pack.json in it.");
    const prefix=[...files.keys()].find(k=>/(^|\/)pack\.json$/.test(k)).replace(/pack\.json$/,"");   // a pack zipped inside a folder is fine too
    let raw;try{raw=JSON.parse(new TextDecoder().decode(pj));}catch{throw new Error("pack.json is not readable.");}
    const blobs=new Map();for(const [k,v] of files){if(!k.startsWith(prefix)||k===prefix+"pack.json")continue;const p=k.slice(prefix.length),ex=extOf(p);if(OK_EXT[ex]&&ex!=="json")blobs.set(p,new Blob([v],{type:OK_EXT[ex]}));}
    const manifest=cleanManifest(raw,blobs),had=PACKS.has(manifest.id);
    for(const p of [...blobs.keys()])if(!manifest.fonts.some(f=>f.file===p)&&!manifest.themes.some(t=>t.image===p)&&!manifest.slides.some(x=>x.photo===p))blobs.delete(p);   // only what the pack uses is kept
    await install(manifest,blobs);await persist(manifest.id);options();ui();changed();
    toast((had?"Updated the pack “":"Added the pack “")+manifest.name+"” ("+manifest.themes.length+(manifest.themes.length===1?" look":" looks")+"). Pick it under Theme.",4500);
    return manifest.id;
  }catch(e){toast("Couldn't add that pack: "+e.message,6000,"warn");return null;}
}
function exportPack(pid){
  const pk=PACKS.get(pid);if(!pk)return;
  const rows=[["pack.json",JSON.stringify(pk.manifest,null,2)]];
  const used=new Set([...pk.manifest.fonts.map(f=>f.file),...pk.manifest.themes.map(t=>t.image).filter(Boolean),...(pk.manifest.slides||[]).map(x=>x.photo).filter(Boolean)]);
  return Promise.all([...used].map(async p=>{const b=pk.files.get(p);if(b)rows.push([p,new Uint8Array(await b.arrayBuffer())]);})).then(()=>{
    const blob=zipStore(rows),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=(pk.manifest.id||"pack")+".rspack.zip";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
    toast("Saved “"+pk.manifest.name+"” as "+a.download+". Share this one file; others add it with Add a pack.",5000);
  });
}

/* ---------- slide sets: put a pack's slides into the slide designs, or save the slide designs as a pack ---------- */
const sl=()=>X.slides();
async function applySlides(pid){
  const pk=PACKS.get(pid),Z=sl();if(!pk||!pk.manifest.slides.length)return;
  let n=0,skipped=0;
  for(const it of pk.manifest.slides){
    const P=Z.PRS.cfg[it.id];if(!P||!Z.SDT[it.id]){skipped++;continue;}
    for(const k of ["eyebrow","script","title","sub","extra","side","ptreat","sstyle","tsz","fx","tfont"])if(it[k]!==undefined)P[k]=it[k];
    if(it.pal&&Z.SD_PAL[it.pal]){P.pal=it.pal;for(const c of ["cBg","cBg2","cInk","cAc"])delete P[c];}
    for(const c of ["cBg","cBg2","cInk","cAc"])if(it[c])P[c]=it[c];
    if(it.photo&&pk.files.get(it.photo)){
      const b=pk.files.get(it.photo);
      try{await idb().put("file:sd_"+it.id,{blob:b,type:b.type,name:it.photo.split("/").pop()});}catch{}
      try{if(Z.SDPH[it.id])URL.revokeObjectURL(Z.SDPH[it.id].url);}catch{}
      const url=URL.createObjectURL(b),im=new Image();im.src=url;Z.SDPH[it.id]={el:im,url,name:it.photo.split("/").pop()};im.onload=()=>{Z.SDTH.dirty=true;};
    }
    n++;
  }
  Z.prSave();Z.SDTH.dirty=true;try{Z.prUi();}catch{}
  toast("Put "+n+(n===1?" slide":" slides")+" from “"+pk.manifest.name+"” into your slide designs"+(skipped?" ("+skipped+" skipped: not in this version)":"")+". Edit them under Pictures and slides.",5000);
}
const SLIDE_KEYS=["eyebrow","script","title","sub","extra","side","ptreat","sstyle","tsz","fx","tfont","pal","cBg","cBg2","cInk","cAc"];
async function saveSlidesAsPack(name){
  const Z=sl(),nm=text(name,"My slides"),id=slug(nm)||"my-slides";
  if(id==="my-looks"){toast("Please use another name for the slide pack.",3000);return;}
  const items=[],files=new Map();
  for(const [kid] of Object.entries(Z.SDT)){
    const P=Z.PRS.cfg[kid],D=Z.SD_DEF[kid];if(!P||!D)continue;
    const o={id:kid};let diff=false;
    for(const k of SLIDE_KEYS){if(P[k]!==undefined&&P[k]!==D[k]){o[k]=P[k];diff=true;}}
    let photo=null;try{const r=await idb().get("file:sd_"+kid);if(r&&r.blob)photo=r;}catch{}
    if(photo){const ex=extOf(photo.name||"")||"jpg",path="images/"+kid+"."+(OK_EXT[ex]&&ex!=="json"?ex:"jpg");files.set(path,photo.blob);o.photo=path;diff=true;}
    if(diff){const c=cleanSlide(o);if(c)items.push(c);}
  }
  if(!items.length){toast("None of your slides differ from the starting ones yet. Change a slide's words, colours or photo first.",5000);return;}
  const base=PACKS.get(id),manifest={format:1,id,name:nm,author:"",version:((base&&base.manifest.version)||0)+1,fonts:[],themes:base?base.manifest.themes:[],slides:items};
  const pk=await install(cleanManifest(manifest,files),files);await persist(id);options();ui();changed();
  toast("Saved "+items.length+(items.length===1?" slide":" slides")+" in the pack “"+nm+"”.",4000);
  return exportPack(id);
}

/* ---------- the theme list and the editing panel ---------- */
function options(){
  const sel=$("#theme");if(!sel)return;
  for(const g of [...sel.querySelectorAll("optgroup")])g.remove();
  for(const pk of PACKS.values()){
    if(!pk.manifest.themes.length)continue;
    const g=document.createElement("optgroup");g.label="Pack: "+pk.manifest.name;
    pk.manifest.themes.forEach((t,i)=>{const o=document.createElement("option");o.value=themeId(pk.manifest.id,i);o.textContent=t.name;g.appendChild(o);});
    sel.appendChild(g);
  }
  sel.value=THEMES[S.theme]?S.theme:"midnight";
}
const cur=()=>{if(!isPk(S.theme))return null;const [,pid,i]=S.theme.split(":"),pk=PACKS.get(pid);return pk&&pk.manifest.themes[+i]?{pk,i:+i,t:pk.manifest.themes[+i]}:null;};
const BASE_FONTS=["Barlow","Barlow Condensed","Cormorant Garamond","Lora","Georgia","Arial","Arial Narrow","Arial Black","Impact","Segoe UI","Trebuchet MS","Verdana","Times New Roman","Palatino Linotype","Courier New"];
function fontChoices(pk){return [...new Set([...(pk?pk.manifest.fonts.map(f=>f.name):[]),...BASE_FONTS,...((store.get("localFonts",[])||[]).slice(0,400))])];}
function edit(fn){const c=cur();if(!c)return;fn(c);putTheme(c.pk,c.i);changed();saveSoon(c.pk.manifest.id);}
function ensureMine(){
  let pk=PACKS.get("my-looks");
  if(!pk){const manifest={format:1,id:"my-looks",name:"My looks",author:"",version:1,fonts:[],themes:[],slides:[]};pk={manifest,files:new Map(),fonts:new Map(),imgs:new Map()};PACKS.set("my-looks",pk);}
  return pk;
}
function copyOfBuiltin(){
  const th=THEMES[S.theme];if(!th)return;
  const m=f=>/^(\d+) \{s\}px "([^"]+)"/.exec(f)||[0,600,"Barlow"];
  const v=m(th.font),r=m(th.refFont),pk=ensureMine(),nameOf={midnight:"Midnight",stage:"Stage",parchment:"Parchment",clean:"Clean"}[S.theme]||"Look";
  const t=cleanTheme({name:nameOf+" copy",bg:th.bg,fg:th.fg,ref:th.ref,bar:th.bar,lh:th.lh,serif:/Georgia|serif/.test(th.font)&&!/sans/.test(th.font),verse:{font:v[2],weight:v[1]},reference:{font:r[2],weight:r[1]},dim:40},DEF);
  pk.manifest.themes.push(t);const i=pk.manifest.themes.length-1;putTheme(pk,i);
  persist("my-looks");S.theme=themeId("my-looks",i);store.set("theme",S.theme);options();ui();changed();
}
function copyThis(){
  const c=cur();if(!c)return;if(c.pk.manifest.themes.length>=MAXTHEMES){toast("A pack can hold up to "+MAXTHEMES+" looks.",3000);return;}
  const t=JSON.parse(JSON.stringify(c.t));t.name=text(t.name+" copy",t.name);c.pk.manifest.themes.push(t);const i=c.pk.manifest.themes.length-1;putTheme(c.pk,i);persist(c.pk.manifest.id);
  S.theme=themeId(c.pk.manifest.id,i);store.set("theme",S.theme);options();ui();changed();
}
function deleteThis(){
  const c=cur();if(!c)return;
  if(c.pk.manifest.themes.length<=1){if(confirm("This is the only look in “"+c.pk.manifest.name+"”. Remove the whole pack?"))removePack(c.pk.manifest.id);return;}
  if(!confirm("Remove the look “"+c.t.name+"”?"))return;
  for(const k of Object.keys(THEMES))if(k.startsWith("pk:"+c.pk.manifest.id+":"))delete THEMES[k];
  c.pk.manifest.themes.splice(c.i,1);c.pk.manifest.themes.forEach((_,i)=>putTheme(c.pk,i));persist(c.pk.manifest.id);
  S.theme="midnight";store.set("theme",S.theme);options();ui();changed();
}
async function setPicture(file){
  const c=cur();if(!c||!file)return;
  try{
    const bm=await createImageBitmap(file),sc=Math.min(1,1920/Math.max(bm.width,bm.height)),cv=document.createElement("canvas");cv.width=Math.round(bm.width*sc);cv.height=Math.round(bm.height*sc);cv.getContext("2d").drawImage(bm,0,0,cv.width,cv.height);
    const blob=await new Promise(r=>cv.toBlob(r,"image/jpeg",.9));if(!blob)throw new Error("not a picture");
    const path="images/bg-"+Date.now().toString(36)+".jpg";c.pk.files.set(path,blob);
    const im=new Image();im.src=URL.createObjectURL(blob);await new Promise(r=>{im.onload=r;im.onerror=r;});c.pk.imgs.set(path,im);
    c.t.image=path;putTheme(c.pk,c.i);changed();saveSoon(c.pk.manifest.id);ui();
  }catch(e){toast("That picture couldn't be read.",3500,"warn");}
}
let box=null;
function ui(){
  if(!box)return;
  const c=cur(),packs=[...PACKS.values()].filter(p=>p.manifest.id!=="my-looks"||p.manifest.themes.length);
  const dl=`<datalist id="pkFonts">${fontChoices(c&&c.pk).map(f=>`<option value="${f.replace(/"/g,"")}">`).join("")}</datalist>`;
  let h=`<summary>Template packs and editing this look</summary><div class="pkin">
    <div class="hint">A template pack is one zip file with looks for the verse and lyrics screens. Add a pack someone gave you, or make your own look below and save it as a pack to share.</div>
    <div class="line"><button class="btn sm primary" id="pkAdd" type="button">Add a pack…</button><input type="file" id="pkFile" accept=".zip,application/zip" hidden></div>`;
  if(packs.length)h+=`<div class="pkList">${packs.map(p=>`<div class="line pkRow" data-pk="${p.manifest.id}"><span class="grow"><b>${esc(p.manifest.name)}</b> <span class="hint">${p.manifest.themes.length} ${p.manifest.themes.length===1?"look":"looks"}${p.manifest.slides.length?" · "+p.manifest.slides.length+" slides":""}${p.manifest.author?" · "+esc(p.manifest.author):""}</span></span>${p.manifest.slides.length?`<button class="btn sm primary" data-pks="${p.manifest.id}" type="button">Use ${p.manifest.slides.length} slides</button>`:""}<button class="btn sm" data-pkx="${p.manifest.id}" type="button">Save as zip</button><button class="btn sm" data-pkd="${p.manifest.id}" type="button">Remove</button></div>`).join("")}</div>`;
  h+=`<div class="sub">Slides</div><div class="hint">Made slides you like? Save them (words, colours and photos) as a pack, to use on another computer or share.</div>
    <div class="line"><input class="inp grow" id="pkSlName" placeholder="Name for the slide pack" maxlength="60" value="My slides"><button class="btn sm" id="pkSlSave" type="button">Save my slides as a pack</button></div>`;
  if(!c)h+=`<div class="line"><button class="btn sm" id="pkMine" type="button">Make my own copy of this look to edit</button></div>`;
  else{
    const t=c.t,fc=(id,lab,v)=>`<label class="field pkc"><span>${lab}</span><input type="color" data-pkf="${id}" value="${/^#[0-9a-f]{6}$/i.test(v)?v:"#000000"}"></label>`;
    h+=`<div class="sub">Editing: ${esc(c.pk.manifest.name)}</div>
      <label class="field"><span>Look name</span><input class="inp" data-pkf="name" value="${esc(t.name)}" maxlength="60"></label>
      <div class="pkcolors">${fc("bg0","Background top",t.bg[0])}${fc("bg1","Background bottom",t.bg[1])}${fc("fg","Words",t.fg)}${fc("ref","Reference and highlight",t.ref)}</div>
      <label class="field"><span>Verse font</span><input class="inp" data-pkf="vf" list="pkFonts" value="${t.verse.font}"></label>
      <label class="field"><span>Verse weight</span><select data-pkf="vw">${[400,500,600,700,800].map(w=>`<option${w===t.verse.weight?" selected":""}>${w}</option>`).join("")}</select></label>
      <label class="field"><span>Reference font</span><input class="inp" data-pkf="rf" list="pkFonts" value="${t.reference.font}"></label>
      <label class="field"><span>Reference weight</span><select data-pkf="rw">${[400,500,600,700,800].map(w=>`<option${w===t.reference.weight?" selected":""}>${w}</option>`).join("")}</select></label>
      <label class="field"><span>Space between lines <output>${t.lh.toFixed(2)}</output></span><input type="range" data-pkf="lh" min="1" max="1.8" step="0.02" value="${t.lh}"></label>
      <label class="check"><input type="checkbox" data-pkf="serif"${t.serif?" checked":""}> Use a serif fallback if the font is missing</label>
      <div class="line"><button class="btn sm" id="pkPic" type="button">${t.image?"Change picture…":"Picture behind the words…"}</button><button class="btn sm" id="pkPicX" type="button"${t.image?"":" hidden"}>Remove picture</button><input type="file" id="pkPicFile" accept="image/png,image/jpeg,image/webp" hidden></div>
      <label class="field"${t.image?"":" hidden"}><span>Darken the picture <output>${t.dim}%</output></span><input type="range" data-pkf="dim" min="0" max="90" step="5" value="${t.dim}"></label>
      <div class="line"><button class="btn sm" id="pkCopy" type="button">Copy this look</button><button class="btn sm" id="pkDel" type="button">Remove this look</button></div>`;
  }
  box.innerHTML=h+dl+"</div>";
  const q=s=>box.querySelector(s);
  q("#pkAdd").onclick=()=>q("#pkFile").click();q("#pkFile").onchange=e=>{const f=e.target.files[0];e.target.value="";if(f)importFile(f);};
  q("#pkSlSave").onclick=()=>saveSlidesAsPack(q("#pkSlName").value);
  box.querySelectorAll("[data-pks]").forEach(b=>b.onclick=()=>{if(confirm("This replaces the words, colours and photos of these slides in your slide designs. Continue?"))applySlides(b.dataset.pks);});
  box.querySelectorAll("[data-pkx]").forEach(b=>b.onclick=()=>exportPack(b.dataset.pkx));
  box.querySelectorAll("[data-pkd]").forEach(b=>b.onclick=()=>{const p=PACKS.get(b.dataset.pkd);if(p&&confirm("Remove the pack “"+p.manifest.name+"”?"))removePack(p.manifest.id);});
  if(!c){q("#pkMine").onclick=copyOfBuiltin;return;}
  q("#pkCopy").onclick=copyThis;q("#pkDel").onclick=deleteThis;
  q("#pkPic").onclick=()=>q("#pkPicFile").click();q("#pkPicFile").onchange=e=>{const f=e.target.files[0];e.target.value="";setPicture(f);};
  q("#pkPicX").onclick=()=>{edit(({t})=>{t.image="";});ui();};
  box.querySelectorAll("[data-pkf]").forEach(el=>{
    const id=el.dataset.pkf,ev=el.type==="color"||el.type==="range"||el.tagName==="SELECT"||el.type==="checkbox"?"input":"change";
    el.addEventListener(ev,()=>{
      const v=el.type==="checkbox"?el.checked:el.value;
      if(el.type==="range"){const o=el.parentElement.querySelector("output");if(o)o.textContent=id==="dim"?v+"%":(+v).toFixed(2);}
      edit(({t})=>{
        if(id==="name"){t.name=text(v,t.name);}
        else if(id==="bg0")t.bg[0]=clr(v,t.bg[0]);else if(id==="bg1")t.bg[1]=clr(v,t.bg[1]);
        else if(id==="fg")t.fg=clr(v,t.fg);else if(id==="ref")t.ref=clr(v,t.ref);
        else if(id==="vf")t.verse.font=famName(v,t.verse.font);else if(id==="rf")t.reference.font=famName(v,t.reference.font);
        else if(id==="vw")t.verse.weight=wt(v,t.verse.weight);else if(id==="rw")t.reference.weight=wt(v,t.reference.weight);
        else if(id==="lh")t.lh=num(v,1,1.8,t.lh);else if(id==="dim")t.dim=num(v,0,90,t.dim);else if(id==="serif")t.serif=!!v;
      });
      if(id==="name")options();
    });
  });
}
function mount(){
  const f=$("#theme")&&$("#theme").closest(".field");if(!f||box)return;
  box=document.createElement("details");box.id="pkBox";box.className="pkBox";
  f.insertAdjacentElement("afterend",box);ui();
  $("#theme").addEventListener("change",()=>ui());   // the panel follows the look that is chosen
}

/* ---------- start-up: load the saved packs, then go back to the look that was chosen ---------- */
async function start(){
  mount();
  try{
    const ix=(await idb().get("pack:index"))||[];
    for(const pid of ix){
      try{const rec=await idb().get("pack:"+pid);if(!rec||!rec.manifest)continue;
        const files=new Map(Object.entries(rec.files||{}));
        const m=cleanManifest(rec.manifest,files);if(pid==="my-looks"&&!rec.manifest.themes.length)continue;
        await install(m,files);}
      catch(e){console.warn("pack",pid,e);}
    }
  }catch(e){console.warn(e);}
  const want=store.get("theme","midnight");
  if(isPk(want)&&THEMES[want])S.theme=want;
  options();ui();changed();
}
return {start,importFile,exportPack,applySlides,saveSlidesAsPack,PACKS,cur,get box(){return box;},_unzip:unzip,_clean:cleanManifest};
};
