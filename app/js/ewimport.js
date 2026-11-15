/* TRMWO Service App: import songs from EasyWorship
 * Loaded before the app (see index.html). The app calls TRMWO_ewimport() once and hands over what this part borrows from the rest of the app.
 * Reads, without any outside library: EasyWorship's song database (Songs.db with SongWords.db, both SQLite), and plain .rtf / .txt song files. */
window.TRMWO_ewimport=function(X){
const $=X.$,toast=(...a)=>X.toast(...a);

/* ---------- a small read-only SQLite reader (tables only) ---------- */
function sqliteRead(u8){
  const dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
  if(String.fromCharCode(...u8.subarray(0,15))!=="SQLite format 3")throw new Error("not a SQLite database");
  let ps=dv.getUint16(16);if(ps===1)ps=65536;const U=ps-u8[20],enc=dv.getUint32(56)||1;
  const varint=p=>{let v=0n,i=0;for(;i<8;i++){const b=u8[p+i];v=(v<<7n)|BigInt(b&127);if(!(b&128))return [Number(v),i+1];}v=(v<<8n)|BigInt(u8[p+8]);return [Number(BigInt.asIntN(64,v)),9];};
  const dec=enc===1?new TextDecoder("utf-8"):new TextDecoder(enc===2?"utf-16le":"utf-16be");
  function payload(p,total){   // the cell's bytes, following overflow pages
    const maxL=U-35,minL=((U-12)*32/255|0)-23;if(total<=maxL)return u8.subarray(p,p+total);
    let loc=minL+((total-minL)%(U-4));if(loc>maxL)loc=minL;
    const out=new Uint8Array(total);out.set(u8.subarray(p,p+loc),0);let got=loc,pg=dv.getUint32(p+loc);
    while(pg&&got<total){const o=(pg-1)*ps,n=Math.min(U-4,total-got);out.set(u8.subarray(o+4,o+4+n),got);got+=n;pg=dv.getUint32(o);}
    return out;
  }
  function record(b,rowid,ipk){
    const [hs,l0]=varint2(b,0);let p=l0;const types=[];while(p<hs){const [t,l]=varint2(b,p);types.push(t);p+=l;}
    const row=[];let q=hs;const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
    for(const t of types){let v=null;
      if(t===0)v=null;else if(t>=1&&t<=6){const n=[0,1,2,3,4,6,8][t];let x=0n;for(let i=0;i<n;i++)x=(x<<8n)|BigInt(b[q+i]);v=Number(BigInt.asIntN(n*8,x));q+=n;}
      else if(t===7){v=d.getFloat64(q);q+=8;}else if(t===8)v=0;else if(t===9)v=1;
      else if(t>=12){const n=t%2===0?(t-12)/2:(t-13)/2,s=b.subarray(q,q+n);v=t%2===0?s.slice():dec.decode(s);q+=n;}
      row.push(v);}
    if(ipk>=0&&row[ipk]==null)row[ipk]=rowid;return row;
  }
  function varint2(b,p){let v=0n,i=0;for(;i<8;i++){const x=b[p+i];v=(v<<7n)|BigInt(x&127);if(!(x&128))return [Number(v),i+1];}v=(v<<8n)|BigInt(b[p+8]);return [Number(v),9];}
  function scan(root,ipk,cb){
    const stack=[root];
    while(stack.length){const pg=stack.pop(),o=(pg-1)*ps,h=pg===1?100:0,type=u8[o+h],n=dv.getUint16(o+h+3);
      if(type===13){for(let i=0;i<n;i++){const c=o+dv.getUint16(o+h+8+i*2);const [pl,l1]=varint(c),[rid,l2]=varint(c+l1);try{cb(record(payload(c+l1+l2,pl),rid,ipk));}catch{}}}
      else if(type===5){const kids=[];for(let i=0;i<n;i++){const c=o+dv.getUint16(o+h+12+i*2);kids.push(dv.getUint32(c));}kids.push(dv.getUint32(o+h+8));for(let i=kids.length-1;i>=0;i--)stack.push(kids[i]);}
    }
  }
  const tables={};
  scan(1,-1,r=>{if(r[0]!=="table"||!r[4])return;const sql=String(r[4]),a=sql.indexOf("("),z=sql.lastIndexOf(")");if(a<0)return;
    const cols=[];let depth=0,cur="";for(const ch of sql.slice(a+1,z)+","){if(ch==="(")depth++;if(ch===")")depth--;if(ch===","&&!depth){cols.push(cur.trim());cur="";}else cur+=ch;}
    const names=[];let ipk=-1;cols.forEach(c=>{if(/^(primary|unique|foreign|check|constraint)\b/i.test(c))return;const nm=c.replace(/^["'`\[]/,"").split(/["'`\]\s]/)[0];if(/integer\s+primary\s+key/i.test(c))ipk=names.length;names.push(nm.toLowerCase());});
    tables[String(r[1]).toLowerCase()]={cols:names,rows:cb=>scan(r[3],ipk,cb)};});
  return tables;
}

/* ---------- RTF to plain text ---------- */
const cp1252={0x80:"€",0x82:"‚",0x83:"ƒ",0x84:"„",0x85:"…",0x86:"†",0x87:"‡",0x88:"ˆ",0x89:"‰",0x8a:"Š",0x8b:"‹",0x8c:"Œ",0x8e:"Ž",0x91:"‘",0x92:"’",0x93:"“",0x94:"”",0x95:"•",0x96:"–",0x97:"—",0x98:"˜",0x99:"™",0x9a:"š",0x9b:"›",0x9c:"œ",0x9e:"ž",0x9f:"Ÿ"};
function rtfText(s){
  if(!/^\s*\{\\rtf/.test(s))return s;
  const out=[];let depth=0,skip=-1,uc=1,i=0;const stack=[];
  while(i<s.length){const ch=s[i];
    if(ch==="{"){stack.push([skip,uc]);depth++;i++;if(s.startsWith("\\*",i)&&skip<0)skip=depth;continue;}
    if(ch==="}"){if(skip===depth)skip=-1;[,uc]=stack.pop()||[0,1];if(stack.length&&skip<0){}depth--;i++;continue;}
    if(ch==="\\"){const m=/^\\([a-zA-Z]+)(-?\d+)? ?/.exec(s.slice(i,i+40));
      if(m){const w=m[1],n=m[2];i+=m[0].length;
        if(["fonttbl","colortbl","stylesheet","info","pict","header","footer"].includes(w)&&skip<0)skip=depth;
        else if(skip<0){if(w==="par"||w==="line"||w==="sect"||w==="page")out.push("\n");else if(w==="tab")out.push(" ");else if(w==="u"){const c=+n;out.push(String.fromCharCode(c<0?c+65536:c));i+=uc;}else if(w==="uc")uc=+n;}
        continue;}
      const e=s[i+1];
      if(e==="'"){const c=parseInt(s.substr(i+2,2),16);i+=4;if(skip<0)out.push(cp1252[c]||String.fromCharCode(c));continue;}
      if(e==="\\"||e==="{"||e==="}"){if(skip<0)out.push(e);i+=2;continue;}
      if(e==="~"){if(skip<0)out.push(" ");i+=2;continue;}
      if(e==="\n"||e==="\r"){if(skip<0)out.push("\n");i+=2;continue;}
      i+=2;continue;}
    if(ch==="\n"||ch==="\r"){i++;continue;}
    if(skip<0)out.push(ch);i++;}
  return out.join("");
}
function tidy(t){return String(t||"").replace(/\r/g,"").replace(/[ \t]+\n/g,"\n").replace(/\n{3,}/g,"\n\n").replace(/^\s+|\s+$/g,"");}
async function wordsText(v){
  if(v==null)return "";if(typeof v==="string")return tidy(rtfText(v));
  let b=v;
  if(b[0]===0x78&&typeof DecompressionStream!=="undefined"){try{const ds=new DecompressionStream("deflate"),w=ds.writable.getWriter();w.write(b);w.close();b=new Uint8Array(await new Response(ds.readable).arrayBuffer());}catch{}}
  let s;try{s=new TextDecoder("utf-8",{fatal:true}).decode(b);}catch{s=new TextDecoder("windows-1252").decode(b);}
  return tidy(rtfText(s));
}

/* ---------- reading what the user picked ---------- */
async function readDb(u8){
  const T=sqliteRead(u8),songT=Object.entries(T).find(([,t])=>t.cols.includes("title")),wordT=Object.entries(T).find(([,t])=>t.cols.includes("words"));
  return {T,songT,wordT};
}
async function importFiles(files){
  const songs=[],dbs=[];let skipped=0;
  for(const f of files){
    try{
      if(/\.(db|sqlite|sqlite3)$/i.test(f.name)){dbs.push(await readDb(new Uint8Array(await f.arrayBuffer())));}
      else if(/\.(rtf|txt)$/i.test(f.name)){const lines=tidy(rtfText((await f.text()).replace(/^﻿/,""))).split("\n"),i=lines.findIndex(l=>l.trim());if(i<0)continue;
        songs.push({title:lines[i].trim(),by:"",lyrics:lines.slice(i+1).join("\n").trim()});}
      else skipped++;
    }catch(err){toast(`Couldn't read ${f.name}: ${err.message}`,5000);}
  }
  // the song list may be in one file and the words in another: put them together
  const titles=new Map();let wordRows=[];
  for(const d of dbs){
    if(d.songT){const [,t]=d.songT,c=t.cols,ti=c.indexOf("title"),ai=c.includes("author")?c.indexOf("author"):-1,ci=c.includes("copyright")?c.indexOf("copyright"):-1;
      const id=c.includes("rowid")?c.indexOf("rowid"):c.includes("id")?c.indexOf("id"):0;
      let seq=0;t.rows(r=>{seq++;titles.set(r[id]!=null?r[id]:seq,{title:String(r[ti]||"").trim(),by:[ai>=0?r[ai]:"",ci>=0&&r[ci]?"© "+r[ci]:""].filter(Boolean).join(" · ")});});
      if(c.includes("words")){const wi=c.indexOf("words");t.rows(r=>wordRows.push([r[id],r[wi]]));}}
    if(d.wordT&&(!d.songT||d.wordT[0]!==d.songT[0])){const [,t]=d.wordT,c=t.cols,k=c.includes("song_id")?c.indexOf("song_id"):c.includes("songid")?c.indexOf("songid"):0,wi=c.indexOf("words");t.rows(r=>wordRows.push([r[k],r[wi]]));}
  }
  for(const [id,w] of wordRows){const m=titles.get(id);if(!m||!m.title)continue;const lyr=await wordsText(w);if(lyr)songs.push({title:m.title,by:m.by,lyrics:lyr});}
  if(dbs.length&&!songs.length&&!(titles.size&&wordRows.length))toast(titles.size?"Found the song list but not the words. Pick SongWords.db as well (select both files together).":"That database has no songs I recognise. Pick Songs.db and SongWords.db from EasyWorship.",7000);
  if(skipped)toast(skipped+" file"+(skipped===1?"":"s")+" skipped: only .db, .rtf and .txt are read.",5000);
  return songs;
}
function addSongs(list){
  const songs=X.songs();let added=0,updated=0;
  for(const s of list){const ex=songs.find(x=>x.title.toLowerCase()===s.title.toLowerCase()&&(x.by||"")===(s.by||""));
    if(ex){ex.lyrics=s.lyrics;ex.updated=Date.now();updated++;}
    else{songs.push({id:"s"+Date.now().toString(36)+Math.random().toString(36).slice(2,6)+added,title:s.title,by:s.by||"",lyrics:s.lyrics,updated:Date.now()});added++;}}
  X.saveSongs();X.renderLyrics();return {added,updated};
}
$("#ewImport").onclick=()=>$("#ewFile").click();
$("#ewFile").onchange=async e=>{
  const st=$("#ewStat"),files=[...e.target.files];e.target.value="";if(!files.length)return;
  st.textContent="Reading "+files.length+" file"+(files.length===1?"":"s")+"…";
  try{const list=await importFiles(files),r=addSongs(list);
    st.textContent=list.length?`Done: ${r.added} new song${r.added===1?"":"s"}${r.updated?`, ${r.updated} updated`:""}.`:"No songs found in what you picked.";
    if(list.length)toast(`Imported ${r.added} new song${r.added===1?"":"s"} from EasyWorship${r.updated?`, updated ${r.updated}`:""}.`,4000);}
  catch(err){st.textContent="Couldn't import: "+err.message;}
};
return {sqliteRead,rtfText,importFiles,addSongs};
};
