/* Revival Studio: spelling and grammar (British English) for every on-screen text box
 * Loaded before the app (see index.html). The app calls TRMWO_proof() once.
 * Offline: a checker running in the background (vendor/proof: Harper, Apache-2.0) finds spelling, typo and grammar mistakes as you type.
 * It starts the first time you type in a text box (never at startup) and stops after 10 minutes without typing, so it costs nothing
 * the rest of the time (it uses about 200 MB of memory while it runs).
 * A box with possible mistakes gets a gold line under it and a small ✎ chip: the chip opens the list with one-click fixes, Ignore,
 * Add to my words, Fix all, and "Polish with AI" (online, with the AI key from Sermon notes → AI settings; nothing is sent until pressed).
 * Obvious typos (teh, recieve, i, sunday…) are fixed as you type; Ctrl+Z undoes a fix.
 * Before a text goes on air (ticker, topic, points, giving screen, announcement, countdown), a box with mistakes left shows
 * "Fix and show / Show as it is" first. Nothing is ever held back.
 * Never checked: searches, links, addresses, account numbers, times, Bible verses. Names are not spell-checked in name boxes.
 * Knows: Bible books, King James words, Yoruba and Nigerian church words, the church's names, and the words in the Listener vocabulary. */
window.TRMWO_proof=function(X){
const store=X.store,$=X.$;
const C={on:store.get("proofOn",true)!==false,auto:store.get("proofAuto",true)!==false,gate:store.get("proofGate",true)!==false};
/* ---------- words it should know ---------- */
const BIBLE="Genesis Exodus Leviticus Numbers Deuteronomy Joshua Judges Ruth Samuel Kings Chronicles Ezra Nehemiah Esther Job Psalms Psalm Proverbs Ecclesiastes Solomon Isaiah Jeremiah Lamentations Ezekiel Daniel Hosea Joel Amos Obadiah Jonah Micah Nahum Habakkuk Zephaniah Haggai Zechariah Malachi Matthew Mark Luke John Acts Romans Corinthians Galatians Ephesians Philippians Colossians Thessalonians Timothy Titus Philemon Hebrews James Peter Jude Revelation";
const KJV="thee thou thy thine ye hath doth dost shalt art wilt hast hadst canst couldest wouldest shouldest saith sayeth spake cometh goeth giveth taketh maketh knoweth loveth seeth believeth heareth sitteth dwelleth abideth endureth liveth walketh speaketh worketh verily lo behold begat begotten unto wherefore whither whence thence hither yea nay amen selah hosanna hallelujah halleluyah alleluia emmanuel immanuel jehovah yahweh elohim adonai shaddai jireh nissi rapha shalom shammah tsidkenu rohi messiah pentecost pentecostal sabaoth maranatha abba ebenezer gethsemane golgotha calvary nazareth galilee bethlehem jordan zion israel judah";
const NAIJA="Oluwa Olorun Olodumare Eledumare Jesu Baba Mama Amin Ase Adura Ijo Oba Alagbara Kabiyesi Ope Iyin Ogo Mimo Emi Alleluya Chineke Chukwu Nna Jisos Ubangiji Abeg Wahala Naija Oga Ehen Abi Sha Jare Ose Eseun Ekaabo Ekaro Ekasan Ekale Odun Ayo Idupe Owo Agbara Ibukun Iranlowo "+
  "o e se mi wa ni ti ko fun re yin lo je ba ka mo wo emi iwo awa eyin won ope ogo ola agbara mimo alafia ese eseun adupe oba iyanu gbogbo olugbala olorun oluwa jesu baba "+
  "chi nna anyi unu ekele daalu imela chukwu sannu "+
  "Adeyemo Adeyemi Raphael Oluwaseun Olumide Oluwatobi Oluwafemi Olusegun Babatunde Tunde Funmilayo Folake Bukola Kehinde Taiwo Femi Segun Bisi Yemi Tope Dayo Ayo Kunle Lanre Wale Bola Sola Gbenga Seun Tobi Tolu Toyin Yinka Jide Dele Niyi Kayode Ade Ademola Adebayo Adewale Ayodele Ibukun Damilola Temitope Opeyemi Ifeoluwa Ireoluwa Chukwuemeka Emeka Ngozi Chidinma Chinedu Chiamaka Ifeanyi Obinna Uche Nkechi Amaka Ijeoma Ebuka Ikenna Musa Ibrahim Aminu Hauwa Zainab Halima "+
  "Ibadan Ogbomoso Ogbomosho Lagos Abuja Oyo Osun Ogun Ekiti Ondo Kwara Ilorin Abeokuta Ife Osogbo Akure Ikeja Lekki Yaba Surulere Ikorodu Ibeju Enugu Onitsha Owerri Kaduna Kano Jos Benin Warri Calabar Uyo "+
  "TRMWO Revivalist Revivalists Livestream livestream livestreaming YouTube WhatsApp TikTok Instagram Facebook Zoom midweek offertory ushering vigil crusade";
const BASE=[...BIBLE.split(" "),...KJV.split(" "),...NAIJA.split(" ")];
const userWords=()=>store.get("proofWords",[]);
function vocab(){const v=($("#whVocab")||{}).value||"";return v.split(/[,\n;]+/).flatMap(s=>s.trim().split(/\s+/)).filter(w=>/^[A-Za-z][A-Za-z'’-]{1,40}$/.test(w));}
function allWords(){const s=new Set();for(const w of [...BASE,...userWords(),...vocab()]){s.add(w);s.add(w.toLowerCase());s.add(w[0].toUpperCase()+w.slice(1));}return [...s];}
const known=()=>{const s=new Set();for(const w of allWords())s.add(w.toLowerCase());return s;};let KNOWN=known();
/* ---------- the background checker ---------- */
const K={w:null,ready:null,seq:0,wait:new Map(),last:0,err:""};
function start(){if(K.w||!C.on)return K.ready;
  try{K.w=new Worker("vendor/proof/proof-worker.js");}catch(e){K.err=String(e&&e.message||e);return null;}
  K.ready=new Promise((ok,no)=>{const t=setTimeout(()=>no(new Error("The spelling checker took too long to start.")),45000);
    K.w.onmessage=e=>{const m=e.data||{};if(m.t==="ready"){clearTimeout(t);ok(true);return;}
      const w=K.wait.get(m.id);if(w){K.wait.delete(m.id);m.t==="err"?w.no(new Error(m.error)):w.ok(m);}
      else if(m.t==="err"&&!m.id){clearTimeout(t);no(new Error(m.error));}};
    K.w.onerror=e=>{clearTimeout(t);K.err=String(e.message||"failed");no(new Error(K.err));stop();};});
  K.w.postMessage({t:"init",wasm:new URL("vendor/proof/harper_wasm_slim_bg.wasm",location.href).href,words:allWords()});
  K.ready.catch(e=>{K.err=String(e&&e.message||e);console.warn("proof",e);});
  return K.ready;}
function stop(){try{K.w&&K.w.terminate();}catch{}K.w=null;K.ready=null;for(const w of K.wait.values())w.no(new Error("stopped"));K.wait.clear();}
setInterval(()=>{if(K.w&&Date.now()-K.last>10*60e3)stop();},60e3);   // 10 minutes without typing: let the memory go
function call(msg,quiet){if(!quiet)K.last=Date.now();   // only real use keeps it running; the background re-checks do not
  const r=start();if(!r)return Promise.reject(new Error(K.err||"not available"));
  return r.then(()=>new Promise((ok,no)=>{const id=++K.seq;K.wait.set(id,{ok,no});K.w.postMessage({...msg,id});}));}
async function teach(words){KNOWN=known();if(K.w)try{await call({t:"words",words});}catch{}}
/* ---------- which boxes, and what kind of box ---------- */
const EXCL=new Set(["palIn","lsSearch","searchBox","scrQ","hlQ","lvSearch","lyQuick","qtFind","keySearch","tmSet","cdAt","smPath","smUrl","gsHost","gsPort","gsRaw","dNwHost","rlUrl","relayUrl","ndiNamePgm","ndiNamePvw","snModel","snKey","snBase","whVocab","gvLink","gvN0","gvN1","gvN2","prNum2","prNum3","dYtUrl","dFbUrl","dCuUrl","rcName","mvName","colName","vrWant","pfWords","pfKey","pfModel","pfBase"]);
const NAMEY=new Set(["nmName","ltName","qtWho","pnSpeaker","gvA0","gvA1","gvA2","gvB0","gvB1","gvB2","prName2","prName3","prBank","prBank2","prBank3","hlTitle","lyBy"]);
const SONG=new Set(["lyText","lyTitle"]);
const TECH=/search|find|filter|url|link|address|https?:|rtmp|wss?:|\bport\b|\bhost\b|path|\bkey\b|token|password|model name|mm:ss|\btime\b|\bip\b|e-?mail|account number|vocab|phone|code/i;
function eligible(el){if(!el||!el.tagName)return false;const tag=el.tagName;
  if(tag==="INPUT"){const t=(el.getAttribute("type")||"text").toLowerCase();if(t!=="text"&&t!=="search")return false;}else if(tag!=="TEXTAREA")return false;
  if(el.readOnly||el.disabled||el.dataset.noproof!=null||EXCL.has(el.id))return false;
  if(el.closest&&el.closest("#dlgPal,#pfPop,#dlgProof,[data-noproof]"))return false;
  const lab=(el.placeholder||"")+" "+(el.getAttribute("aria-label")||"")+" "+(el.title||"");if(TECH.test(lab))return false;
  return true;}
const kindOf=el=>NAMEY.has(el.id)?"name":SONG.has(el.id)?"song":"text";
const SKIP=new Set(["Style","Enhancement","Readability","Formatting"]);
const IGN=()=>store.get("proofIgnore",[]);
function keep(el,text,i){const p=text.slice(i.s,i.e),k=kindOf(el);
  if(SKIP.has(i.kind))return false;
  if(k==="song"&&(i.kind==="Repetition"||i.kind==="Capitalization"))return false;   // songs repeat words and start lines with capitals on purpose
  const spell=i.kind==="Spelling"||i.kind==="Typo";
  if(spell){const w=p.replace(/[.,;:!?)"”’]+$/,"").replace(/^[("“‘]+/,"").replace(/[’']s$/,"");
    if(KNOWN.has(w.toLowerCase()))return false;
    if(/[^\x00-\x7F]/.test(w)||/\d/.test(w)||/^[A-Z0-9]{2,6}$/.test(w)||/[@#/]|\.(com|org|ng|net)\b/i.test(p))return false;   // Yoruba letters, numbers, acronyms, handles
    if(k==="name"&&/^[A-Z]/.test(w))return false;}                                                                       // names are spelt the way the person spells them
  if(IGN().includes(p+"|"+i.kind))return false;
  return true;}
/* ---------- results per box ---------- */
const R=new WeakMap();   // el -> {text, issues}
async function check(el,quiet){if(!C.on||!eligible(el))return null;const text=el.value;
  if(!text.trim()){set(el,text,[]);return [];}
  const r=R.get(el);if(r&&r.text===text)return r.issues;
  let m;try{m=await call({t:"lint",text},quiet);}catch{return null;}
  if(el.value!==text)return null;   // changed while checking: the next check covers it
  const issues=(m.issues||[]).filter(i=>keep(el,text,i));
  for(const i of issues){const seen=new Set();i.sugg=i.sugg.filter(g=>{const k=g.k+"|"+g.t;if(seen.has(k))return false;seen.add(k);return true;});}   // no repeated suggestions
  set(el,text,issues);return issues;}
function set(el,text,issues){R.set(el,{text,issues});el.classList.toggle("pf-bad",issues.length>0);
  if(issues.length)el.dataset.pf=issues.length;else delete el.dataset.pf;if(document.activeElement===el)chip(el);}
const fresh=el=>{const r=R.get(el);return r&&r.text===el.value?r.issues:null;};
/* typing: check after a short pause */
const timers=new WeakMap();
function soon(el,ms){clearTimeout(timers.get(el));timers.set(el,setTimeout(()=>check(el),ms));}
document.addEventListener("input",e=>{const el=e.target;if(!C.on||!eligible(el))return;
  if(C.auto&&!PF.busy)autofix(el,e);soon(el,450);},true);
document.addEventListener("focusin",e=>{const el=e.target;if(!C.on||!eligible(el))return;if(el.value.trim())soon(el,150);chip(el);});
document.addEventListener("focusout",e=>{setTimeout(()=>{const a=document.activeElement;if(!(a&&a.closest&&a.closest("#pfPop,#pfChip"))&&!(eligible(a)))hideChip();},120);});
/* while the checker is running: boxes changed elsewhere (by a preset, a remote, a load) are checked too */
setInterval(()=>{if(!C.on||!K.w||document.hidden)return;let n=0;for(const el of document.querySelectorAll("input,textarea")){if(n>=6)break;if(!eligible(el)||!el.value.trim()||fresh(el))continue;n++;check(el,true);}},4000);
/* ---------- fixing ---------- */
const PF={busy:false};
function put(el,s,e,t){PF.busy=true;try{el.focus({preventScroll:true});el.setSelectionRange(s,e);
    const ok=t?document.execCommand("insertText",false,t):document.execCommand("delete");   // keeps Ctrl+Z working
    if(!ok){el.value=el.value.slice(0,s)+t+el.value.slice(e);el.dispatchEvent(new Event("input",{bubbles:true}));}}
  finally{PF.busy=false;}}
function apply(el,i,sg){const t=sg.k===2?el.value.slice(i.s,i.e)+sg.t:sg.k===1?"":sg.t;put(el,i.s,i.e,t);}
const UNSURE=new Set(["Agreement","WordOrder"]);   // verb forms and word order depend on meaning (go → goes or went?): left for a person to choose
const sure=i=>i.sugg.length&&!UNSURE.has(i.kind);
function fixAll(el){const r=fresh(el);if(!r)return 0;let n=0,last=Infinity;
  for(const i of [...r].sort((a,b)=>b.s-a.s)){if(i.e>last||!sure(i))continue;apply(el,i,i.sugg[0]);last=i.s;n++;}
  el.dispatchEvent(new Event("change",{bubbles:true}));check(el);return n;}
/* obvious typos fixed as you type (only these, never a guess) */
const AUTO={teh:"the",hte:"the",adn:"and",nad:"and",taht:"that",waht:"what",wich:"which",jsut:"just",becuase:"because",beacuse:"because",thier:"their",freind:"friend",
  recieve:"receive",recieved:"received",beleive:"believe",belive:"believe",beleif:"belief",seperate:"separate",definately:"definitely",occured:"occurred",untill:"until",
  tommorow:"tomorrow",tommorrow:"tomorrow",tomorow:"tomorrow",goverment:"government",accomodate:"accommodate",acheive:"achieve",alot:"a lot",wierd:"weird",truely:"truly",
  arguement:"argument",begining:"beginning",calender:"calendar",comming:"coming",embarass:"embarrass",enviroment:"environment",existance:"existence",foward:"forward",
  happend:"happened",immediatly:"immediately",independant:"independent",knowlege:"knowledge",neccessary:"necessary",necesary:"necessary",noticable:"noticeable",
  posession:"possession",prefered:"preferred",publically:"publicly",recomend:"recommend",refered:"referred",relevent:"relevant",sucess:"success",suprise:"surprise",
  tounge:"tongue",chruch:"church",chuch:"church",churh:"church",servcie:"service",sevice:"service",pastro:"pastor",prasie:"praise",praize:"praise",worhsip:"worship",
  wroship:"worship",worshp:"worship",prayr:"prayer",offerring:"offering",anouncement:"announcement",annoucement:"announcement",programe:"programme",congregaton:"congregation",
  blesing:"blessing",holyspirit:"Holy Spirit",dont:"don't",cant:"can't",doesnt:"doesn't",didnt:"didn't",isnt:"isn't",wasnt:"wasn't",arent:"aren't",
  couldnt:"couldn't",shouldnt:"shouldn't",wouldnt:"wouldn't",havent:"haven't",hasnt:"hasn't",thats:"that's",whats:"what's",youre:"you're",theyre:"they're",
  monday:"Monday",tuesday:"Tuesday",wednesday:"Wednesday",thursday:"Thursday",friday:"Friday",saturday:"Saturday",sunday:"Sunday",
  january:"January",february:"February",april:"April",june:"June",july:"July",september:"September",october:"October",november:"November",december:"December",
  jesus:"Jesus",christ:"Christ",i:"I",im:"I'm",ive:"I've"};
function autofix(el,e){if(e.inputType!=="insertText"||!e.data||!/^[\s.,;:!?)]$/.test(e.data))return;
  const pos=el.selectionStart;if(pos==null||pos!==el.selectionEnd)return;const before=el.value.slice(0,pos-1);
  // two spaces in a row: one is enough
  if(e.data===" "&&/[^\s] $/.test(before)&&kindOf(el)!=="song"){put(el,pos-1,pos,"");return;}
  const m=/(^|[^A-Za-z'’])([A-Za-z]+)$/.exec(before);if(!m)return;const w=m[2],lw=w.toLowerCase(),to=AUTO[lw];
  if(!to||to===w||userWords().some(u=>u.toLowerCase()===lw))return;   // a word the church added is never changed
  if(kindOf(el)==="name"&&lw!=="i")return;
  const out=/^[A-Z]/.test(w)&&/^[a-z]/.test(to)?to[0].toUpperCase()+to.slice(1):to,s=pos-1-w.length;
  put(el,s,pos-1,out);const c=s+out.length+1;try{el.setSelectionRange(c,c);}catch{}
  note(el,`${w} → ${out}`);}
/* ---------- the little ✎ chip and the list ---------- */
function css(){if($("#pfCss"))return;const s=document.createElement("style");s.id="pfCss";s.textContent=
  ".pf-bad{box-shadow:inset 0 -2px 0 #f2b134 !important}"+
  "#pfChip{position:fixed;z-index:2147483000;font:700 11px/1 system-ui,sans-serif;background:#f2b134;color:#1a1300;border:0;border-radius:9px;padding:4px 7px;cursor:pointer;box-shadow:0 2px 8px #0006}"+
  "#pfChip.ok{background:#1f3b2c;color:#7ff0b1;cursor:default}#pfNote{position:fixed;z-index:2147483000;font:600 11px system-ui,sans-serif;background:#1f3b2c;color:#9ff5c8;border-radius:8px;padding:4px 8px;pointer-events:none;box-shadow:0 2px 8px #0006}"+
  "#pfPop{position:fixed;z-index:2147483001;width:min(420px,calc(100vw - 16px));max-height:min(70vh,520px);overflow:auto;background:var(--panel,#151a22);color:var(--fg,#e8ecf2);border:1px solid var(--line-2,#33404f);border-radius:12px;padding:10px 12px;box-shadow:0 10px 30px #000a;font:13px system-ui,sans-serif}"+
  "#pfPop .it{border-top:1px solid #ffffff14;padding:8px 0}#pfPop .it:first-of-type{border-top:0}#pfPop .k{font:700 10px system-ui;letter-spacing:.06em;text-transform:uppercase;color:#f2b134;margin-right:6px}#pfPop .k.g{color:#7fb6ff}"+
  "#pfPop .ctx{margin:4px 0;color:#c9d2de}#pfPop mark{background:#f2b13433;color:#ffd77a;border-radius:3px;padding:0 2px}#pfPop .msg{font-size:11.5px;color:#9aa6b4}"+
  "#pfPop .row{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}#pfPop button{font:600 12px system-ui;border-radius:7px;border:1px solid #3a4758;background:#222b37;color:#e8ecf2;padding:4px 9px;cursor:pointer}"+
  "#pfPop button.fix{background:#1f3b2c;border-color:#2f6a4a;color:#9ff5c8}#pfPop button.pri{background:#f2b134;border-color:#f2b134;color:#1a1300}#pfPop .ft{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;border-top:1px solid #ffffff1f;margin-top:8px;padding-top:8px}"+
  "#pfPop .ai{white-space:pre-wrap;background:#0d1117;border:1px solid #2a3442;border-radius:8px;padding:8px;margin:6px 0}#pfPop ins{background:#1f3b2c;color:#9ff5c8;text-decoration:none;border-radius:3px;padding:0 2px}#pfPop del{color:#ff8a8a}"+
  "#dlgProof{width:min(560px,calc(100vw - 24px));background:var(--panel,#151a22);color:var(--fg,#e8ecf2);border:1px solid var(--line-2,#33404f);border-radius:12px;padding:18px}#dlgProof::backdrop{background:#000a}"+
  "#dlgProof h3{margin:0 0 6px}#dlgProof .sec{margin:14px 0 6px;font:700 11px system-ui;letter-spacing:.06em;text-transform:uppercase;color:#9aa6b4}#dlgProof label.check{display:flex;gap:8px;align-items:flex-start;margin:6px 0}"+
  "#pfGate .lst{margin:8px 0;max-height:40vh;overflow:auto}#pfGate .lst div{padding:4px 0;border-top:1px solid #ffffff14}";document.head.appendChild(s);}
let chipEl=null,chipFor=null;
function chip(el){css();const r=fresh(el);if(!r||!r.length||!C.on){if(chipFor===el)hideChip();return;}
  if(!chipEl){chipEl=document.createElement("button");chipEl.id="pfChip";chipEl.type="button";document.body.appendChild(chipEl);
    chipEl.addEventListener("mousedown",e=>e.preventDefault());chipEl.onclick=()=>chipFor&&open(chipFor);}
  chipFor=el;chipEl.textContent="✎ "+r.length;chipEl.title=r.length+" possible mistake"+(r.length>1?"s":"")+": click to see and fix";chipEl.className="";
  const b=el.getBoundingClientRect();chipEl.style.left=Math.max(4,Math.min(innerWidth-50,b.right-44))+"px";chipEl.style.top=Math.max(4,b.top-10)+"px";chipEl.hidden=false;}
function hideChip(){if(chipEl)chipEl.hidden=true;chipFor=null;}
addEventListener("scroll",()=>{if(chipFor&&chipEl&&!chipEl.hidden)chip(chipFor);},true);
function note(el,t){css();let n=$("#pfNote");if(!n){n=document.createElement("div");n.id="pfNote";document.body.appendChild(n);}
  const b=el.getBoundingClientRect();n.textContent="Fixed: "+t+" (Ctrl+Z undoes)";n.style.left=Math.max(4,b.left)+"px";n.style.top=Math.max(4,b.bottom+4)+"px";n.hidden=false;
  clearTimeout(note.t);note.t=setTimeout(()=>{n.hidden=true;},2200);}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let pop=null,popFor=null;
function closePop(){if(pop)pop.hidden=true;popFor=null;}
document.addEventListener("mousedown",e=>{if(pop&&!pop.hidden&&!e.target.closest("#pfPop,#pfChip"))closePop();},true);
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&pop&&!pop.hidden){closePop();e.stopPropagation();}},true);
function place(el){const b=el.getBoundingClientRect(),h=Math.min(pop.offsetHeight||300,innerHeight*.7);let top=b.bottom+6;if(top+h>innerHeight-8)top=Math.max(8,b.top-h-6);
  pop.style.top=top+"px";pop.style.left=Math.max(8,Math.min(innerWidth-pop.offsetWidth-8,b.left))+"px";}
function open(el){css();const r=fresh(el)||[];popFor=el;
  if(!pop){pop=document.createElement("div");pop.id="pfPop";pop.setAttribute("role","dialog");pop.setAttribute("aria-label","Spelling and grammar");document.body.appendChild(pop);
    pop.addEventListener("mousedown",e=>{if(e.target.closest("button"))e.preventDefault();});}
  const text=el.value;
  pop.innerHTML=`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b>${r.length?r.length+" possible mistake"+(r.length>1?"s":""):"No mistakes found"}</b><span style="font-size:11px;color:#9aa6b4">British English</span></div>`+
    r.slice(0,10).map((i,n)=>{const a=Math.max(0,i.s-28),b=Math.min(text.length,i.e+28);
      const g=!(i.kind==="Spelling"||i.kind==="Typo");
      return `<div class="it" data-n="${n}"><span class="k${g?" g":""}">${g?"Grammar":"Spelling"}</span><div class="ctx">${a?"…":""}${esc(text.slice(a,i.s))}<mark>${esc(text.slice(i.s,i.e)||"·")}</mark>${esc(text.slice(i.e,b))}${b<text.length?"…":""}</div>`+
        `<div class="msg">${esc(i.msg.replace(/`/g,"“"))}</div><div class="row">${i.sugg.slice(0,3).map((s,k)=>`<button class="fix" data-f="${n}:${k}">${esc(s.k===1?"Remove it":s.k===2?"Add “"+s.t+"”":s.t)}</button>`).join("")}`+
        `<button data-ig="${n}">Ignore</button>${g?"":`<button data-add="${n}">Add to my words</button>`}</div></div>`;}).join("")+
    (r.length>10?`<div class="msg">…and ${r.length-10} more after these are fixed.</div>`:"")+
    `<div id="pfAiOut"></div><div class="ft"><button id="pfSet">Settings</button><button id="pfAi" title="Online: sends this box's text to your AI service for a careful British-English proofread">✨ Polish with AI</button>${r.some(sure)?`<button class="pri" id="pfAll" title="Fixes the sure ones; verb forms are left for you">Fix all</button>`:""}</div>`;
  pop.hidden=false;place(el);
  pop.onclick=async e=>{const b=e.target.closest("button");if(!b)return;
    if(b.dataset.f){const [n,k]=b.dataset.f.split(":").map(Number),i=r[n];if(!i)return;apply(el,i,i.sugg[k]);el.dispatchEvent(new Event("change",{bubbles:true}));closePop();await check(el);if((fresh(el)||[]).length)open(el);return;}
    if(b.dataset.ig){const i=r[+b.dataset.ig];if(!i)return;const l=IGN();l.push(text.slice(i.s,i.e)+"|"+i.kind);store.set("proofIgnore",l.slice(-500));R.delete(el);await check(el);open(el);return;}
    if(b.dataset.add){const i=r[+b.dataset.add];if(!i)return;const w=text.slice(i.s,i.e).trim();addWord(w);R.delete(el);await check(el);open(el);return;}
    if(b.id==="pfAll"){const left=r.filter(i=>!sure(i)).length,n=fixAll(el);closePop();X.toast((n?`Fixed ${n} mistake${n>1?"s":""}. Ctrl+Z undoes.`:"Nothing to fix automatically.")+(left?` ${left} left for you to choose (✎).`:""),3500);return;}
    if(b.id==="pfSet"){closePop();openSettings();return;}
    if(b.id==="pfAi"){polish(el,b);return;}
    if(b.id==="pfUse"){const t=pop.dataset.ai||"";if(t){PF.busy=true;try{el.focus();el.select();if(!document.execCommand("insertText",false,t)){el.value=t;el.dispatchEvent(new Event("input",{bubbles:true}));}}finally{PF.busy=false;}
        el.dispatchEvent(new Event("change",{bubbles:true}));X.toast("AI corrections applied. Ctrl+Z undoes.",2500);}closePop();check(el);return;}
    if(b.id==="pfNo"){$("#pfAiOut").innerHTML="";return;}};}
function addWord(w){if(!w)return;const l=userWords();if(!l.includes(w)){l.push(w);store.set("proofWords",l.slice(-2000));}teach([w,w.toLowerCase()]);}
/* ---------- online: Polish with AI (same AI service and key as Sermon notes) ---------- */
const AISYS="You proofread short text that a church media team shows on screen during a live service (tickers, lower thirds, announcements, titles, song lyrics, sermon points, giving details). "+
  "Use British English spelling and grammar. Fix spelling mistakes, typos, grammar, punctuation and capitalisation only. Keep the meaning, tone and length: do not rewrite the style, add ideas or remove content. "+
  "Keep exactly as written: names of people and places, Yoruba, Igbo, Hausa and Pidgin words, King James Bible English (thee, thou, unto, shalt), Bible quotations and references, numbers, times, dates, phone and account numbers, links, emojis, deliberate capital letters and the line breaks. "+
  "Song lyrics may repeat words on purpose. If nothing needs fixing, return the text unchanged. Reply with JSON only, no other words: {\"text\": the corrected text, \"changes\": [{\"from\": \"…\", \"to\": \"…\", \"why\": \"a few words\"}]}";
const AIS=()=>{const provider=store.get("snProv","claude")==="openai"?"openai":"claude";return {provider,key:store.get("snKey",""),model:store.get("snModel","")||(provider==="openai"?"gpt-4o-mini":"claude-sonnet-5-5"),base:store.get("snBase","")};};
async function polish(el,btn){const out=$("#pfAiOut"),text=el.value;if(!text.trim())return;const a=AIS();
  if(!a.key){out.innerHTML=`<div class="msg" style="margin:8px 0">AI polish uses the same AI service as Sermon notes. Add your AI key under <b>Settings</b> (here) first.</div>`;return;}
  if(!store.get("proofAiOk",false)){if(!confirm("“Polish with AI” sends this box's text over the internet to "+(a.provider==="openai"?"your OpenAI-compatible service":"Anthropic (Claude)")+" to be proofread. Nothing is sent until you press the button.\n\nSend it this time?"))return;store.set("proofAiOk",true);}
  btn.disabled=true;btn.textContent="✨ Checking…";out.innerHTML="";
  let r=null;
  try{for(const base of ["",X.helperHttp()]){try{const x=await fetch(base+"/ai-notes",{method:"POST",headers:{"content-type":"application/json","x-trmwo":"ai"},
        body:JSON.stringify({provider:a.provider,key:a.key,model:a.model,base:a.base,system:AISYS,prompt:`Box: ${({name:"a person's name or title",song:"song lyrics",text:"on-screen text"})[kindOf(el)]}\n\nText:\n${text}`})});if(x.ok){r=await x.json();break;}}catch{}}}
  finally{btn.disabled=false;btn.textContent="✨ Polish with AI";}
  if(!popFor)return;
  if(!r){out.innerHTML=`<div class="msg" style="margin:8px 0">AI polish needs the app's built-in server, which isn't running here.</div>`;return;}
  if(!r.ok){out.innerHTML=`<div class="msg" style="margin:8px 0;color:#ff9a9a">${esc(r.error||"The AI service didn't answer.")}</div>`;return;}
  let j;try{let t=String(r.text||"").trim().replace(/^```(?:json)?\s*/i,"").replace(/```\s*$/,"");j=JSON.parse(t.slice(t.indexOf("{"),t.lastIndexOf("}")+1));}catch{out.innerHTML=`<div class="msg" style="margin:8px 0">The AI answer wasn't in the expected form. Try again.</div>`;return;}
  const fixed=String(j.text||"");if(el.value!==text){out.innerHTML=`<div class="msg">The text changed while checking. Try again.</div>`;return;}
  if(!fixed||fixed===text){out.innerHTML=`<div class="msg" style="margin:8px 0;color:#9ff5c8">✓ The AI found nothing to correct.</div>`;return;}
  pop.dataset.ai=fixed;const ch=Array.isArray(j.changes)?j.changes.slice(0,12):[];
  out.innerHTML=`<div class="sec" style="margin-top:10px;font:700 11px system-ui;color:#9aa6b4">AI suggestion</div><div class="ai">${diff(text,fixed)}</div>`+
    (ch.length?`<div class="msg">${ch.map(c=>`${esc(c.from||"")} → ${esc(c.to||"")}${c.why?" ("+esc(c.why)+")":""}`).join("<br>")}</div>`:"")+
    `<div class="row" style="justify-content:flex-end"><button id="pfNo">Keep mine</button><button class="pri" id="pfUse">Use this</button></div>`;place(el);}
function diff(a,b){const A=a.split(/(\s+)/),B=b.split(/(\s+)/),n=A.length,m=B.length;if(n*m>250000)return esc(b);
  const L=Array.from({length:n+1},()=>new Int32Array(m+1));for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)L[i][j]=A[i]===B[j]?L[i+1][j+1]+1:Math.max(L[i+1][j],L[i][j+1]);
  let i=0,j=0,o="";while(i<n||j<m){if(i<n&&j<m&&A[i]===B[j]){o+=esc(A[i]);i++;j++;}else if(i<n&&(j>=m||L[i+1][j]>=L[i][j+1])){o+=/^\s+$/.test(A[i])?"":`<del>${esc(A[i])}</del>`;i++;}else{o+=/^\s+$/.test(B[j])?esc(B[j]):`<ins>${esc(B[j])}</ins>`;j++;}}return o;}
/* ---------- the last check before a text goes on air ---------- */
const GATE={tk:["tkText"],tp:["tpLabel","tpText"],pt:["ptText"],give:["gvTitle","gvMsg","gvCap","gvB0","gvA0","gvB1","gvA1","gvB2","gvA2"],ann:["annTitle","annText"],cd:["cdTitle","cdSub"]};
const NAMES={tk:"Ticker",tp:"Topic",pt:"Points",give:"Giving screen",ann:"Announcement",cd:"Countdown"};
const pass={};
function gate(key,go){if(pass[key]){delete pass[key];return false;}if(!C.on||!C.gate)return false;
  const els=(GATE[key]||[]).map(id=>document.getElementById(id)).filter(el=>el&&eligible(el)&&el.value.trim());
  const bad=[];for(const el of els){const r=fresh(el);if(r===null){check(el);continue;}if(r.length)bad.push([el,r]);}   // not checked yet: checked now, never held
  if(!bad.length)return false;
  css();let d=$("#pfGate");if(!d){d=document.createElement("dialog");d.id="pfGate";d.style.cssText="width:min(460px,calc(100vw - 24px));background:var(--panel,#151a22);color:var(--fg,#e8ecf2);border:1px solid #f2b134;border-radius:12px;padding:16px";document.body.appendChild(d);}
  const n=bad.reduce((a,[,r])=>a+r.length,0);
  d.innerHTML=`<b style="font-size:15px">${n} possible mistake${n>1?"s":""} in the ${esc(NAMES[key]||"text")}</b><div class="lst">${bad.flatMap(([el,r])=>r.slice(0,6).map(i=>`<div>“${esc(el.value.slice(i.s,i.e))}”${sure(i)?` → <b style="color:#9ff5c8">${esc(i.sugg[0].k===1?"(remove)":i.sugg[0].t)}</b>`:" <i style='color:#9aa6b4'>(left as it is)</i>"} <span style="color:#9aa6b4;font-size:12px">${esc(i.msg.replace(/`/g,"“"))}</span></div>`)).join("")}</div>`+
    `<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap"><button class="btn" id="pfGc" type="button">Cancel</button><button class="btn" id="pfGs" type="button">Show as it is</button><button class="btn primary" id="pfGf" type="button" autofocus>Fix and show</button></div>`;
  const run=fix=>{d.close();if(fix)for(const [el] of bad)fixAll(el);pass[key]=true;try{go();}finally{delete pass[key];}};
  $("#pfGf").onclick=()=>run(true);$("#pfGs").onclick=()=>run(false);$("#pfGc").onclick=()=>d.close();
  try{d.showModal();}catch{d.show();}setTimeout(()=>{const b=$("#pfGf");b&&b.focus();},30);return true;}
/* ---------- settings ---------- */
function openSettings(){css();let d=$("#dlgProof");
  if(!d){d=document.createElement("dialog");d.id="dlgProof";d.setAttribute("data-noproof","");document.body.appendChild(d);
    d.innerHTML=`<h3>Spelling and grammar</h3><div class="hint">British English, for every on-screen text box. Searches, links, addresses, account numbers and Bible verses are never checked.</div>
    <label class="check"><input type="checkbox" id="pfOn"><span><b>Check spelling and grammar</b> while typing (offline, on this computer). A box with possible mistakes gets a gold line and a ✎ chip.</span></label>
    <label class="check"><input type="checkbox" id="pfAuto"><span><b>Fix obvious typos as I type</b> (teh → the, recieve → receive, i → I, sunday → Sunday, double spaces). Ctrl+Z undoes a fix.</span></label>
    <label class="check"><input type="checkbox" id="pfGateOn"><span><b>Check before a text goes on air</b> (ticker, topic, points, giving screen, announcement, countdown): <i>Fix and show</i> or <i>Show as it is</i>.</span></label>
    <div class="sec">My words (names and words it should accept, one per line)</div>
    <textarea class="inp" id="pfWords" rows="5" style="width:100%" data-noproof placeholder="e.g. Adeyemo&#10;Ogbomoso&#10;Revivalists"></textarea>
    <div class="hint">It already knows the Bible books, King James words, common Yoruba and Nigerian names and words, and the words in Listener → vocabulary.</div>
    <div class="sec">Polish with AI (online)</div>
    <div class="hint">Uses the same AI service and key as Sermon notes. The text is sent only when you press ✨ Polish with AI.</div>
    <div class="line" style="gap:6px;margin-top:6px"><select class="inp" id="pfProv" style="width:auto" aria-label="AI service"><option value="claude">Claude (Anthropic)</option><option value="openai">OpenAI-compatible</option></select>
      <input class="inp grow" id="pfKey" type="password" placeholder="AI key" aria-label="AI key" data-noproof autocomplete="off"></div>
    <div class="line" style="gap:6px;margin-top:6px"><input class="inp grow" id="pfModel" placeholder="Model name" aria-label="Model name" data-noproof><input class="inp grow" id="pfBase" placeholder="Service address (OpenAI-compatible only)" aria-label="Service address" data-noproof></div>
    <div class="line" style="justify-content:flex-end;gap:8px;margin-top:14px"><span class="hint" id="pfState" style="margin-right:auto"></span><button class="btn" id="pfClose" type="button">Done</button></div>`;
    $("#pfClose").onclick=()=>d.close();
    d.addEventListener("close",()=>{const l=$("#pfWords").value.split("\n").map(s=>s.trim()).filter(Boolean);store.set("proofWords",[...new Set(l)].slice(-2000));teach(l.flatMap(w=>[w,w.toLowerCase()]));
      store.set("snProv",$("#pfProv").value);store.set("snKey",$("#pfKey").value.trim());store.set("snModel",$("#pfModel").value.trim());store.set("snBase",$("#pfBase").value.trim());
      for(const el of document.querySelectorAll(".pf-bad"))R.delete(el);});
    $("#pfOn").onchange=e=>{C.on=e.target.checked;store.set("proofOn",C.on);if(!C.on){stop();for(const el of document.querySelectorAll(".pf-bad")){el.classList.remove("pf-bad");delete el.dataset.pf;}hideChip();}};
    $("#pfAuto").onchange=e=>{C.auto=e.target.checked;store.set("proofAuto",C.auto);};
    $("#pfGateOn").onchange=e=>{C.gate=e.target.checked;store.set("proofGate",C.gate);};
    $("#pfProv").onchange=()=>{$("#pfBase").hidden=$("#pfProv").value!=="openai";};}
  $("#pfOn").checked=C.on;$("#pfAuto").checked=C.auto;$("#pfGateOn").checked=C.gate;$("#pfWords").value=userWords().join("\n");
  const a=AIS();$("#pfProv").value=a.provider;$("#pfKey").value=a.key;$("#pfModel").value=a.model;$("#pfBase").value=a.base;$("#pfBase").hidden=a.provider!=="openai";
  $("#pfState").textContent=K.w?"Checker running":K.err?"Checker could not start: "+K.err:"Checker starts when you type";
  try{d.showModal();}catch{d.show();}}
const api={check,gate,open:openSettings,fixAll,stats:()=>({running:!!K.w,err:K.err,on:C.on}),C,K};window.TRMWO_PROOF=api;return api;
};
