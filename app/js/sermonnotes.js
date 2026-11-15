/* Revival Studio: Sermon Notes (after the service)
 * Loaded before the app (see index.html). The app calls TRMWO_sermonnotes() once and hands over what this part borrows from the rest of the app.
 * Two ways to make the notes from the same material (the transcript, the scriptures shown on screen and the sentences the preacher sent to air):
 *   Offline: picks the strongest sentences on this computer. Nothing leaves it.
 *   AI: sends the transcript to the AI service the church chose (Claude, or any OpenAI-compatible one) through the built-in server and gets
 *       a written summary back. Only when the button is pressed, and only after the church has agreed to it once.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_sermonnotes=function(X){
const store=X.store,$=X.$,$$=(...a)=>X.$$(...a),toast=(...a)=>X.toast(...a),TR=X.TR;
let LIST=store.get("snList",[]);if(!Array.isArray(LIST))LIST=[];
let N=LIST[0]||null,busy=false;
const keep=()=>{try{store.set("snList",LIST.slice(0,20));}catch{}};
const norm=s=>String(s||"").toLowerCase().replace(/[^a-z0-9' ]+/g," ").replace(/\s+/g," ").trim();
const STOP=new Set("a an the and or but if of to in on at for with as by from is are was were be been being it its this that these those i you he she we they them his her our your my me us not no do does did have has had will would can could should may might shall so than then there here what which who whom when where why how all any each every some such only just also very more most about into over after before up out down off again once too own same don now going get got let like said say says one two know see look come go".split(" "));
const EMPH=/\b(must|need to|remember|key|important|notice|therefore|because|truth|promise|never|always|God|Jesus|Christ|Lord|Spirit|faith|grace|love|prayer|purpose|destiny|word of God|the Bible says|it is written)\b/gi;
const GREET=/^(good (morning|evening|afternoon)|amen|hallelujah|praise (the lord|god)|thank you|can i hear|somebody|let us (all )?(stand|rise)|welcome|you may be seated|turn (with me|to your neighbou?r)|say amen|clap)/i;
const NOTICE=/\b(announce|announcement|next (sunday|week|service|month)|this (week|sunday|friday|saturday)|on (monday|tuesday|wednesday|thursday|friday|saturday)|convention|registration|register|offering|tithe|pray for|prayer point|let us pray|let's pray|altar call|come forward|come to the front)\b/i;
const toks=s=>norm(s).split(" ").filter(w=>w.length>2&&!STOP.has(w));
const jac=(a,b)=>{const A=new Set(toks(a)),B=new Set(toks(b));if(!A.size||!B.size)return 0;let n=0;for(const w of A)if(B.has(w))n++;return n/(A.size+B.size-n);};
const hms=sec=>{sec=Math.max(0,sec|0);return sec>=3600?X.hms(sec):String(sec/60|0).padStart(2,"0")+":"+String(sec%60).padStart(2,"0");};
const cut=(s,n)=>{s=String(s);return s.length>n?s.slice(0,n-1).replace(/\s+\S*$/,"")+"…":s;};

/* ---------- gathering the material ---------- */
function gather(){
  const lines=TR.lines||[],sp=lines.filter(l=>l.k==="speech"&&l.x);
  const pn=X.pn(),notes=pn.notes();
  // units: sentences (or, when the engine wrote no punctuation, whole lines; very short lines join the next one)
  const units=[];let carry=null;
  for(const l of sp){
    const parts=l.x.split(/(?<=[.?!])\s+/).filter(Boolean);
    for(let p of parts){
      if(carry){p=carry.x+" "+p;carry=null;}
      const w=p.split(/\s+/).length;
      if(w<6){carry={x:p,l};continue;}
      if(w>45){const k=p.lastIndexOf(",",Math.floor(p.length/2)+30);if(k>40){units.push({x:p.slice(0,k+1),l});p=p.slice(k+1).trim();}}
      units.push({x:p.trim(),l});
    }
  }
  if(carry)units.push(carry);
  const scr=[],seen=new Set();
  for(const l of lines){if(l.k!=="verse"&&!(l.k==="heard"&&/confirmed/.test(l.x)))continue;const r=l.x.replace(/\s*\((?:[A-Za-z0-9 ]+|quoted|confirmed)\)\s*$/,"").trim();if(r&&!seen.has(r)){seen.add(r);scr.push(r);}}
  for(const s of notes.sent){}                                    // sentences sent to air count as emphasis below
  const t0=lines.length?lines[0].t:Date.now(),t1=lines.length?lines[lines.length-1].t:Date.now();
  const rs=sp.filter(l=>l.r!=null).map(l=>l.r),dur=rs.length>1?Math.max(...rs)-Math.min(...rs):(t1-t0)/1000;
  const words=sp.reduce((a,l)=>a+l.x.split(/\s+/).length,0);
  const minister=(lines.filter(l=>l.k==="minister").pop()||{}).x||"";
  return {units,scr,dur,words,t0,notes,minister,sp};
}
const timeOf=(g,u)=>{const l=u.l;return l.r!=null?hms(l.r):hms(Math.max(0,(l.t-g.t0)/1000));};

/* ---------- offline: pick the strongest sentences, in the order they were said ---------- */
function offline(g){
  const {units,scr,notes}=g,tf=new Map();
  for(const u of units)for(const w of toks(u.x))tf.set(w,(tf.get(w)||0)+1);
  const sentX=notes.sent.map(z=>z.x);
  const airBoost=u=>sentX.some(s=>jac(s,u.x)>=.6)?3:(notes.text&&notes.text.length&&jac(notes.text,u.x)>=.25&&0);
  const score=u=>{
    const w=u.x.split(/\s+/).length;if(w<7||w>38||GREET.test(u.x.trim()))return 0;
    const t=toks(u.x);if(t.length<4)return 0;
    let s=t.reduce((a,x)=>a+Math.log(1+(tf.get(x)||0)),0)/Math.pow(t.length,.55);
    const em=(u.x.match(EMPH)||[]).length;s+=Math.min(em,3)*.5;
    s*=1+(airBoost(u)||0);if(/\?$/.test(u.x))s*=.7;
    return s;};
  const scored=units.map((u,i)=>({u,i,s:score(u)})).filter(z=>z.s>0).sort((a,b)=>b.s-a.s);
  const pick=(n,filter)=>{const out=[];for(const z of scored){if(filter&&!filter(z.u))continue;if(out.some(o=>jac(o.u.x,z.u.x)>.5))continue;out.push(z);if(out.length>=n)break;}return out.sort((a,b)=>a.i-b.i);};
  const pts=pick(6),sum=pick(3);
  const qs=pick(3,u=>{const w=u.x.split(/\s+/).length;return w>=6&&w<=22&&(/\bnot\b.*\b(but|is|are)\b|^(your|god|you|faith|prayer|love|grace|jesus|every|nothing|nobody|no one)\b|\bnever\b|\balways\b/i.test(u.x)||sentX.some(s=>jac(s,u.x)>=.6));});
  const nts=[];for(const u of units){if(NOTICE.test(u.x)&&!nts.some(x=>jac(x,u.x)>.5)&&u.x.split(/\s+/).length>=5){nts.push(cut(u.x,160));if(nts.length>=5)break;}}
  const title=notes.title||(scr[0]?"Message from "+scr[0]:"Sermon");
  const who=notes.speaker||g.minister.split(",")[0]||"The preacher";
  const mainScr=scr.length>2?scr.slice(0,2).join(", "):scr.join(" and ");
  const lead=`${who} taught${notes.title?` “${notes.title}”`:""}${mainScr?` from ${mainScr}`:""}${scr.length>2?` and ${scr.length-2} other passage${scr.length>3?"s":""}`:""}.`;
  const summary=(sum.length?lead+" "+sum.map(z=>z.u.x.replace(/\s+/g," ")).join(" "):lead);
  const quotes=qs.map(z=>({x:z.u.x,at:timeOf(g,z.u)}));
  const points=pts.map(z=>z.u.x);
  const qn=[];
  if(scr[0])qn.push(`Read ${scr[0]} together. What stands out to you, and why?`);
  if(points[0])qn.push(`The message said: “${cut(points[0],110)}” How does this apply to your life this week?`);
  if(scr[1])qn.push(`How does ${scr[1]} add to what was taught?`);
  qn.push("What is one step you will take this week because of this message?");
  return fin({mode:"offline",title,summary,points,quotes,scr,questions:qn,notices:nts},g);
}
/* the common finishing: post drafts, dates and counts */
function fin(o,g){
  const q=(o.quotes[0]||{}).x||(o.points[0]||""),ref=o.scr[0]||"";
  o.posts=o.posts&&(o.posts.facebook||o.posts.whatsapp)?o.posts:{
    facebook:(q?`“${cut(q,180)}”\n\n`:"")+(ref?`${ref} — `:"")+`${o.title}. Catch the full message and be blessed.`,
    whatsapp:(q?`“${cut(q,120)}”`:o.title)+(ref?` (${ref})`:"")+" 🙏"};
  o.date=Date.now();o.dur=Math.round(g.dur||0);o.words=g.words;o.id=Math.random().toString(36).slice(2,9);o.name="Sermon Notes "+dayName(g.t0);
  o.speaker=g.notes.speaker||"";return o;
}
const dayName=t=>{const d=new Date(t||Date.now());return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");};

/* ---------- AI: through the built-in server; the key stays on this computer ---------- */
const AIS=()=>{const provider=store.get("snProv","claude")==="openai"?"openai":"claude";return {provider,key:store.get("snKey",""),model:store.get("snModel","")||(provider==="openai"?"gpt-4o-mini":"claude-sonnet-5-5"),base:store.get("snBase","")};};
const SYS="You write sermon notes for a church media team from a speech-to-text transcript of a sermon. The transcript can contain recognition mistakes: never invent names, Bible references or quotations that are not supported by it; when unsure, leave it out. Write plain, warm, clear English. Reply with ONLY one JSON object, no other text, with these keys: "+
 '"title" (string, a short title for the message), "summary" (string, 3 to 5 sentences), "keyPoints" (array of 4 to 7 short strings), "quotes" (array of up to 4 objects {"text":"an exact short memorable sentence from the transcript","at":"mm:ss or empty"}), "scriptures" (array of strings like "Romans 8:28", only passages actually read or referred to), "questions" (array of 3 or 4 discussion questions for home cells), "announcements" (array of strings, announcements or prayer points that were spoken, empty if none), "posts" (object {"facebook":"a short post with one quote and a call to watch the message","whatsapp":"one short line"}).';
function promptFor(g){
  const lines=[];let lastMark=-1e9;
  for(const l of g.sp){const s=l.r!=null?l.r:(l.t-g.t0)/1000;if(s-lastMark>=120){lines.push("\n["+hms(s)+"]");lastMark=s;}lines.push(l.x);}
  let words=lines.join(" ").split(/\s+/);
  if(words.length>55000)words=words.slice(0,27500).concat(["\n[…the middle of a very long transcript was left out…]\n"],words.slice(-27500));
  const n=g.notes;
  return (n.title?`Title given by the church: ${n.title}\n`:"")+(n.speaker?`Preacher: ${n.speaker}\n`:"")+
    (g.scr.length?`Scriptures that were shown on screen: ${g.scr.join("; ")}\n`:"")+
    (n.sent.length?`Sentences the preacher chose to put on screen (so they matter): ${n.sent.map(z=>z.x).slice(0,40).join(" | ")}\n`:"")+
    `\nTranscript:\n${words.join(" ")}`;
}
function parseAi(t){
  t=String(t||"").trim().replace(/^```(?:json)?\s*/i,"").replace(/```\s*$/,"");
  const a=t.indexOf("{"),b=t.lastIndexOf("}");if(a<0||b<a)throw new Error("The AI answer wasn't in the expected form.");
  const j=JSON.parse(t.slice(a,b+1));
  const arr=v=>(Array.isArray(v)?v:[]).map(x=>typeof x==="string"?x:(x&&x.text)||"").map(x=>String(x).trim()).filter(Boolean);
  return {title:String(j.title||"").trim(),summary:String(j.summary||"").trim(),points:arr(j.keyPoints),
    quotes:(Array.isArray(j.quotes)?j.quotes:[]).map(q=>typeof q==="string"?{x:q,at:""}:{x:String((q&&q.text)||"").trim(),at:String((q&&q.at)||"")}).filter(q=>q.x),
    scr:arr(j.scriptures),questions:arr(j.questions),notices:arr(j.announcements),posts:{facebook:String((j.posts&&j.posts.facebook)||"").trim(),whatsapp:String((j.posts&&j.posts.whatsapp)||"").trim()}};
}
async function viaAi(g){
  const a=AIS();
  if(!a.key||!a.model)throw new Error("Open “AI settings” and type the key and the model name first.");
  if(!store.get("snAiOk",false)){
    if(!confirm("AI mode sends this sermon's transcript (and the preacher's notes) over the internet to "+(a.provider==="openai"?"the OpenAI-compatible service":"Anthropic (Claude)")+" to write the notes. Nothing is sent until you press the button, and never automatically.\n\nSend it this time?"))throw new Error("Cancelled. Nothing was sent.");
    store.set("snAiOk",true);
  }
  let r=null;
  for(const base of ["",X.helperHttp()]){
    try{const x=await fetch(base+"/ai-notes",{method:"POST",headers:{"content-type":"application/json","x-trmwo":"ai"},body:JSON.stringify({provider:a.provider,key:a.key,model:a.model,base:a.base,system:SYS,prompt:promptFor(g)})});
      if(x.ok){r=await x.json();break;}}catch{}
  }
  if(!r)throw new Error("AI mode needs the app's built-in server, which isn't running here. Use the offline mode, or open the desktop app.");
  if(!r.ok)throw new Error(r.error||"The AI service didn't answer.");
  const o=parseAi(r.text),off=offline(g);
  // scriptures: those truly shown on screen first, then the ones the AI heard in the speech
  const scr=[...g.scr];for(const s of o.scr)if(!scr.some(x=>norm(x)===norm(s)))scr.push(s);
  return fin({mode:"ai",title:o.title||off.title,summary:o.summary||off.summary,points:o.points.length?o.points:off.points,quotes:o.quotes.length?o.quotes:off.quotes,scr,
    questions:o.questions.length?o.questions:off.questions,notices:o.notices,posts:o.posts},g);
}

/* ---------- text, Word and print ---------- */
const dstr=t=>new Date(t).toLocaleDateString([], {weekday:"long",year:"numeric",month:"long",day:"numeric"});
function toText(n){
  let o=`${n.title}\n${dstr(n.date)}${n.speaker?" · "+n.speaker:""}${n.dur?" · "+hms(n.dur):""}\n\nSUMMARY\n${n.summary}\n`;
  if(n.points.length)o+="\nKEY POINTS\n"+n.points.map(p=>"• "+p).join("\n")+"\n";
  if(n.scr.length)o+="\nSCRIPTURES\n"+n.scr.join("; ")+"\n";
  if(n.quotes.length)o+="\nQUOTABLE MOMENTS\n"+n.quotes.map(q=>"“"+q.x+"”"+(q.at?" ("+q.at+")":"")).join("\n")+"\n";
  if(n.questions.length)o+="\nDISCUSSION QUESTIONS\n"+n.questions.map((p,i)=>(i+1)+". "+p).join("\n")+"\n";
  if(n.notices.length)o+="\nANNOUNCEMENTS AND PRAYER POINTS\n"+n.notices.map(p=>"• "+p).join("\n")+"\n";
  return o+"\n— Revival Studio\n";
}
function toDocx(n){
  const x=v=>String(v).replace(/[<&>"]/g,c=>({"<":"&lt;","&":"&amp;",">":"&gt;",'"':"&quot;"}[c]));
  const p=(t,o={})=>`<w:p>${o.h?`<w:pPr><w:pStyle w:val="Title"/></w:pPr>`:""}<w:r><w:rPr>${o.b?"<w:b/>":""}${o.i?"<w:i/>":""}${o.c?`<w:color w:val="${o.c}"/>`:""}${o.s?`<w:sz w:val="${o.s}"/>`:""}</w:rPr><w:t xml:space="preserve">${x(t)}</w:t></w:r></w:p>`;
  const H=t=>p(t.toUpperCase(),{b:1,c:"9A6B00",s:22});
  let b=p(n.title,{h:1,b:1})+p(dstr(n.date)+(n.speaker?" · "+n.speaker:"")+(n.dur?" · "+hms(n.dur):""),{i:1,c:"666666"})+H("Summary")+p(n.summary);
  if(n.points.length)b+=H("Key points")+n.points.map(t=>p("• "+t)).join("");
  if(n.scr.length)b+=H("Scriptures")+p(n.scr.join("; "));
  if(n.quotes.length)b+=H("Quotable moments")+n.quotes.map(q=>p("“"+q.x+"”"+(q.at?" ("+q.at+")":""),{i:1})).join("");
  if(n.questions.length)b+=H("Discussion questions")+n.questions.map((t,i)=>p((i+1)+". "+t)).join("");
  if(n.notices.length)b+=H("Announcements and prayer points")+n.notices.map(t=>p("• "+t)).join("");
  const doc=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${b}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return X.zipStore([["[Content_Types].xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`],
    ["_rels/.rels",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ["word/document.xml",doc]]);
}
function download(blob,name){const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},2000);}
function printIt(n){
  const e=v=>String(v).replace(/[<&>]/g,c=>({"<":"&lt;","&":"&amp;",">":"&gt;"}[c]));
  let w=null;try{w=window.open("","_blank","width=820,height=900");}catch{}
  if(!w){toast("The print window was blocked. Use Word (.docx) instead.",3500);return;}
  const sec=(t,b)=>b?`<h2>${e(t)}</h2>${b}`:"";
  w.document.write(`<!doctype html><meta charset=utf-8><title>${e(n.title)}</title><style>body{font:15px/1.55 Georgia,serif;max-width:720px;margin:30px auto;padding:0 20px;color:#111}h1{margin:0 0 4px}h2{font:700 12px system-ui;letter-spacing:.1em;color:#9a6b00;margin:22px 0 6px;text-transform:uppercase}.m{color:#666;font-style:italic}li{margin:4px 0}blockquote{margin:6px 0;padding-left:12px;border-left:4px solid #f2b134;font-style:italic}</style><h1>${e(n.title)}</h1><div class=m>${e(dstr(n.date))}${n.speaker?" · "+e(n.speaker):""}${n.dur?" · "+hms(n.dur):""}</div>`+
    sec("Summary",`<p>${e(n.summary)}</p>`)+sec("Key points",n.points.length?`<ul>${n.points.map(t=>`<li>${e(t)}</li>`).join("")}</ul>`:"")+sec("Scriptures",n.scr.length?`<p>${e(n.scr.join("; "))}</p>`:"")+
    sec("Quotable moments",n.quotes.map(q=>`<blockquote>“${e(q.x)}”${q.at?" ("+e(q.at)+")":""}</blockquote>`).join(""))+sec("Discussion questions",n.questions.length?`<ol>${n.questions.map(t=>`<li>${e(t)}</li>`).join("")}</ol>`:"")+
    sec("Announcements and prayer points",n.notices.length?`<ul>${n.notices.map(t=>`<li>${e(t)}</li>`).join("")}</ul>`:""));
  w.document.close();setTimeout(()=>{try{w.focus();w.print();}catch{}},350);
}
async function saveFolder(n,quiet){
  const files={txt:toText(n),docx:await X.b64(toDocx(n))};
  for(const base of ["",X.helperHttp()]){
    try{const r=await fetch(base+"/transcript",{method:"POST",headers:{"content-type":"application/json","x-trmwo":"transcript"},body:JSON.stringify({folder:X.trFolder(),name:n.name,files})});
      if(r.ok){const j=await r.json();n.where=j.folder;keep();if(!quiet)toast("Saved in “"+j.folder+"” as “"+n.name+"”.",3500);return true;}}catch{}
  }
  if(!quiet)toast("Couldn't save to the folder here. Use Word (.docx) or Text to download it.",4500);return false;
}

/* ---------- the window ---------- */
const lines=s=>String(s||"").split("\n").map(x=>x.replace(/^\s*(?:[-•*]|\d+[.)])\s+/,"").trim()).filter(Boolean);
function fromForm(){
  if(!N)return;
  N.title=$("#snTitleIn").value.trim()||N.title;N.summary=$("#snSum").value.trim();N.points=lines($("#snPts").value);N.questions=lines($("#snQs").value);N.notices=lines($("#snNts").value);
  N.posts={facebook:$("#snFb").value.trim(),whatsapp:$("#snWa").value.trim()};
  N.scr=$("#snScr").value.split(/[;\n]/).map(s=>s.trim()).filter(Boolean);
  keep();
}
function toForm(){
  const has=!!N;$("#snBody").hidden=!has;$("#snEmpty").hidden=has;
  $("#snHist").innerHTML="";for(const n of LIST){const o=document.createElement("option");o.value=n.id;o.textContent=new Date(n.date).toLocaleDateString()+" · "+cut(n.title,40)+(n.mode==="ai"?" (AI)":"");o.selected=N&&n.id===N.id;$("#snHist").appendChild(o);}
  if(!has)return;
  $("#snTitleIn").value=N.title;$("#snSum").value=N.summary;$("#snPts").value=N.points.join("\n");$("#snQs").value=N.questions.join("\n");$("#snNts").value=N.notices.join("\n");
  $("#snFb").value=N.posts.facebook;$("#snWa").value=N.posts.whatsapp;$("#snScr").value=N.scr.join("; ");
  $("#snMeta").textContent=`${N.mode==="ai"?"Made with AI":"Made offline on this computer"} · ${new Date(N.date).toLocaleString([], {dateStyle:"medium",timeStyle:"short"})}${N.dur?" · "+hms(N.dur)+" of speech":""}${N.words?" · "+N.words.toLocaleString()+" words":""}${N.where?" · saved in “"+N.where+"”":""}`;
  const q=$("#snQuotes");q.innerHTML="";
  for(const [i,z] of N.quotes.entries()){
    const d=document.createElement("div");d.className="snq";d.innerHTML='<div class="snqt"></div><div class="snqb"><span class="snat"></span><button class="btn sm" data-a="card" type="button" title="Save it in Quotes so you can put it on screen">Save to Quotes</button><button class="btn sm" data-a="rm" type="button">Remove</button></div>';
    d.querySelector(".snqt").textContent="“"+z.x+"”";d.querySelector(".snat").textContent=z.at||"";
    d.onclick=e=>{const b=e.target.closest("button");if(!b)return;
      if(b.dataset.a==="rm"){N.quotes.splice(i,1);keep();toForm();}
      else{const w=N.speaker||"";const r=X.quoteAdd(z.x,w,"sermon");toast(r?"Saved to Quotes: use Quotes to put it on screen.":"Couldn't save that.",2500);}};
    q.appendChild(d);}
  if(!N.quotes.length)q.innerHTML='<div class="hint">No quotable moments found.</div>';
  $("#snAiNote").hidden=N.mode==="ai";
  for(const s of ["#snSum","#snPts","#snQs","#snNts","#snFb","#snWa","#snScr"]){const e=$(s);e.style.height="auto";e.style.height=Math.min(320,Math.max(48,e.scrollHeight+4))+"px";}
}
function open(){
  const a=AIS();$("#snProv").value=a.provider;$("#snKey").value=a.key;$("#snModel").value=a.model||(a.provider==="openai"?"gpt-4o-mini":"claude-sonnet-5-5");$("#snBase").value=a.base;$("#snBaseRow").hidden=a.provider!=="openai";
  $("#snMode").value=store.get("snMode","offline");syncMode();
  toForm();$("#dlgSn").showModal();
}
function syncMode(){const ai=$("#snMode").value==="ai";$("#snAiBox").hidden=!ai;$("#snMake").textContent=ai?"Make sermon notes with AI":"Make sermon notes (offline)";}
async function make(mode,quiet){
  if(busy)return;
  const g=gather();
  if(!g.sp.length){if(!quiet)toast("Nothing has been heard yet. Start listening during the service, then make the notes.",4000);return;}
  busy=true;if(!quiet){$("#snMake").disabled=true;$("#snStat").textContent=mode==="ai"?"Writing with AI… this can take up to a minute.":"Working…";}
  try{
    const n=mode==="ai"?await viaAi(g):offline(g);
    LIST=LIST.filter(x=>!(x.name===n.name&&x.mode===n.mode));LIST.unshift(n);N=n;keep();
    if(!quiet){toForm();$("#snStat").textContent="Ready. Everything can be edited before you share it.";}
    return n;
  }catch(e){if(!quiet){$("#snStat").textContent=String(e.message||e);toast(String(e.message||e),5000);}else console.warn(e);}
  finally{busy=false;$("#snMake").disabled=false;}
}
$("#btnSn").onclick=open;
$("#snClose").onclick=()=>{fromForm();$("#dlgSn").close();};
$("#snMode").onchange=()=>{store.set("snMode",$("#snMode").value);syncMode();};
$("#snMake").onclick=()=>make($("#snMode").value);
$("#snMakeOther").onclick=()=>{make($("#snMode").value==="ai"?"offline":"ai");};
$("#snProv").onchange=()=>{store.set("snProv",$("#snProv").value);const o=$("#snProv").value==="openai";$("#snBaseRow").hidden=!o;const m=$("#snModel").value;if(!m||m==="gpt-4o-mini"||m==="claude-sonnet-5-5")$("#snModel").value=o?"gpt-4o-mini":"claude-sonnet-5-5";store.set("snModel",$("#snModel").value);};
$("#snKey").onchange=()=>store.set("snKey",$("#snKey").value.trim());
$("#snModel").onchange=()=>store.set("snModel",$("#snModel").value.trim());
$("#snBase").onchange=()=>store.set("snBase",$("#snBase").value.trim());
$("#snForget").onclick=()=>{store.set("snKey","");store.set("snAiOk",false);$("#snKey").value="";toast("The AI key was removed from this app.",2500);};
$("#snHist").onchange=()=>{fromForm();N=LIST.find(x=>x.id===$("#snHist").value)||N;toForm();};
["#snTitleIn","#snSum","#snPts","#snQs","#snNts","#snFb","#snWa","#snScr"].forEach(s=>$(s).addEventListener("change",fromForm));
$("#snSave").onclick=async()=>{fromForm();if(N){await saveFolder(N,false);toForm();}};
$("#snDocx").onclick=()=>{fromForm();if(N)download(toDocx(N),N.name+".docx");};
$("#snTxt").onclick=()=>{fromForm();if(N)download(new Blob([toText(N)],{type:"text/plain;charset=utf-8"}),N.name+".txt");};
$("#snPrint").onclick=()=>{fromForm();if(N)printIt(N);};
$("#snCopy").onclick=async()=>{fromForm();if(!N)return;try{await navigator.clipboard.writeText(toText(N));toast("Copied.",1500);}catch{toast("Couldn't copy. Use Text (.txt).",2500);}};
$("#snCopyFb").onclick=async()=>{try{await navigator.clipboard.writeText($("#snFb").value);toast("Copied. Paste it where you post.",2000);}catch{toast("Couldn't copy.",2000);}};
$("#snCopyWa").onclick=async()=>{try{await navigator.clipboard.writeText($("#snWa").value);toast("Copied. Paste it where you post.",2000);}catch{toast("Couldn't copy.",2000);}};
$("#snDel").onclick=()=>{if(!N||!confirm("Delete these sermon notes? (A saved file in the folder is not touched.)"))return;LIST=LIST.filter(x=>x.id!==N.id);N=LIST[0]||null;keep();toForm();};

/* when the service ends, an offline draft is made by itself (cheap, local) and saved; AI is only ever run by pressing its button */
let wasLive=false,drafted=store.get("snAuto","");
setInterval(()=>{
  let st="";try{st=X.live().state;}catch{}
  const isLive=st==="live";
  if(wasLive&&!isLive&&store.get("snAutoOn",true)&&(TR.lines||[]).length>=15){
    const key=dayName(TR.t0)+":"+(TR.lines.length>>4);
    if(drafted!==key){drafted=key;store.set("snAuto",key);
      make("offline",true).then(n=>{if(n){saveFolder(n,true);toast("The service ended. A draft of the sermon notes is ready: open Sermon notes.",8000);const b=$("#btnSn");if(b){b.classList.add("primary");setTimeout(()=>b.classList.remove("primary"),600000);}}});}
  }
  wasLive=isLive;
},4000);
$("#snAutoOn").checked=store.get("snAutoOn",true);$("#snAutoOn").onchange=e=>store.set("snAutoOn",e.target.checked);
return {offline:g=>offline(g||gather()),gather,parseAi,make,toText,list:()=>LIST,cur:()=>N};
};
