/* TRMWO Service App: change the Bible version when the preacher names it ("in the NIV", "Good News Translation says…")
 * Loaded before the app (see index.html). The app calls TRMWO_verswitch() once and hands over what this part borrows from the rest of the app.
 * It only switches to versions that are in the version list (saved offline, built in, or added from the online catalogue). */
window.TRMWO_verswitch=function(X){
const $=X.$,toast=(...a)=>X.toast(...a);
// what people say for each version: the short code (said as letters) and the full names. First code present in the list wins.
const SAY={
  niv:["new international version"],esv:["english standard version"],nkjv:["new king james version","new king james"],
  kjv:["king james version","king james","authorized version","authorised version"],nlt:["new living translation"],
  nasb:["new american standard bible","new american standard"],csb:["christian standard bible"],hcsb:["holman christian standard bible"],
  gnt:["good news translation","good news bible","good news"],gnb:["good news translation","good news bible","good news"],tev:["good news translation","good news bible","good news"],
  amp:["amplified bible","amplified"],ampc:["amplified bible classic","amplified"],msg:["the message bible","message bible","the message translation","message translation"],
  cev:["contemporary english version"],ncv:["new century version"],nrsv:["new revised standard version"],rsv:["revised standard version"],
  web:["world english bible"],asv:["american standard version"],ylt:["young's literal translation","youngs literal translation","young's literal"],
  darby:["darby translation","darby bible","darby"],dra:["douay rheims","douay-rheims","douay"],net:["new english translation","net bible"],
  tpt:["passion translation","the passion translation"],tlb:["living bible","the living bible"],bsb:["berean standard bible","berean study bible"],
  nabre:["new american bible"],ceb:["common english bible"],gw:["god's word translation"],erv:["easy to read version"],nirv:["new international reader's version"]};
// short codes that are also ordinary words: they only count when "translation", "version" or "bible" follows
const NEEDS_TAIL=new Set(["web","net","amp","msg","tlb","gw","tpt","dra"]);
const TAIL=/^\s*(translation|version|bible|says|reads|puts it|renders|translates|has it|states|text|rendering|tells us|calls it)\b/;
const HEAD=/\b(in|from|using|use|with|via|per|to|reading|read|according to|out of|on)\s+(the\s+)?$/;
const norm=t=>" "+String(t||"").toLowerCase().replace(/[.\-]/g," ").replace(/['’]/g,"").replace(/[“”",;:!?()]/g," ").replace(/\s+/g," ")+" ";
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
const letters=c=>c.split("").map(esc).join(" ?");   // "niv" also matches "n i v"
const generic=/^(bible|imported|translation|version|offline)$/;
let lastToast={};
function options(){return [...document.querySelectorAll("#verSel option")].map(o=>({code:o.value,name:o.title||""})).filter(o=>o.code);}
// what was named in this text, if anything: {code, label, known} (known = it is in the version list)
function find(text){
  const t=norm(text),opts=options(),have=new Set(opts.map(o=>o.code)),hits=[];
  const test=(code,pat,short,tailOnly,known)=>{
    const re=new RegExp(" ("+pat+") ","g");let m;
    while((m=re.exec(t))){const at=m.index+1,end=at+m[1].length,before=t.slice(0,at),after=t.slice(end);
      const ctx=HEAD.test(before)||TAIL.test(after)||/^\s*(translation|version|bible)\b/.test(after);
      if(tailOnly?TAIL.test(after)&&/^\s*(translation|version|bible)\b/.test(after):(short?true:ctx||/\s.+\s/.test(m[1])&&m[1].split(" ").length>=3))hits.push({code,at,known,label:m[1]});
      re.lastIndex=end-1;}
  };
  // 1. the ones people name by sound: their codes, and the full names above
  const done=new Set();
  for(const [code,names] of Object.entries(SAY)){
    const group=Object.entries(SAY).filter(([c,n])=>n.join()===names.join()).map(([c])=>c);   // good news = gnt, gnb or tev
    const pick=group.find(c=>have.has(c))||(have.has(code)?code:null),key=pick||group[0];if(done.has(key))continue;done.add(key);
    const tgt=pick||code;
    if(code.length>=3||code==="gw")test(tgt,letters(code),true,NEEDS_TAIL.has(code),!!pick&&have.has(tgt));
    for(const n of names)test(tgt,esc(norm(n).trim()),false,false,!!pick&&have.has(tgt));
  }
  // 2. any other version in the list, by its code or its own name (for example a Yoruba Bible)
  for(const o of opts){if(done.has(o.code)||!o.code)continue;
    if(/^[a-z0-9]{2,8}$/i.test(o.code)&&o.code.length>=3)test(o.code,letters(o.code.toLowerCase()),true,NEEDS_TAIL.has(o.code.toLowerCase()),true);
    const nm=norm(o.name).trim().replace(/ (translation|version|bible)$/,"");if(nm.length>=5&&!generic.test(nm))test(o.code,esc(nm),false,false,true);}
  if(!hits.length)return null;
  hits.sort((a,b)=>b.at-a.at);return hits[0];   // the last one said wins
}
let busy=null;   // a switch already under way
// returns a promise that is done when the switch has happened (so a reference said in the same breath shows in the right version), or null
function hear(text){
  if(!$("#optVerAuto")||!$("#optVerAuto").checked)return null;
  const h=find(text);if(!h)return null;
  const nowT=Date.now();
  if(!h.known){if(!lastToast[h.code]||nowT-lastToast[h.code]>90000){lastToast[h.code]=nowT;toast(`Heard “${h.label.trim()}”, but that version isn't in your list. Add it in the Bible tab (Import) and it will switch by itself next time.`,7000);}return null;}
  if(X.translation()===h.code)return null;
  if(busy&&busy.code===h.code)return busy.p;
  const p=X.setVersion(h.code).then(()=>{if(X.translation()===h.code)toast(`Switched to ${h.code.toUpperCase()} (heard “${h.label.trim()}”).`,3500);}).finally(()=>{busy=null;});
  busy={code:h.code,p};return p;
}
return {find,hear};
};
