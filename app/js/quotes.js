/* Revival Studio: Quotes (save sayings, search them, show one beside the camera like a Bible verse).
 * Loaded before the app. The app calls TRMWO_quotes() once and hands over the few things Quotes shares with it. */
window.TRMWO_quotes=function(X){
const $=X.$,store=X.store,S=X.S,toast=(...a)=>X.toast(...a),now=()=>X.now(),clearLive=(...a)=>X.clearLive(...a),makeSlides=(...a)=>X.makeSlides(...a),
  renderDetected=(...a)=>X.renderDetected(...a),renderLive=(...a)=>X.renderLive(...a),renderQueue=(...a)=>X.renderQueue(...a);
let quotes=store.get("quotes",[]);
function saveQuotes(){store.set("quotes",quotes);}
function quoteAdd(text,who,tags){text=String(text||"").replace(/\s+/g," ").trim();if(!text)return null;
  const dup=quotes.find(q=>q.text===text&&(q.who||"")===(who||""));if(dup)return dup;
  const q={id:Math.random().toString(36).slice(2,9),text,who:String(who||"").trim(),tags:String(tags||"").split(",").map(x=>x.trim()).filter(Boolean),at:Date.now()};quotes.unshift(q);saveQuotes();quotesRender();return q;}
/* Quote quick button: puts the last quote you used (or your newest) on the program straight away; press again to take it off. Shift-click opens the Quotes setup. */
function quickQuote(e){
  if(e&&e.shiftKey){$("#btnQuotes").click();return;}
  if(S.live&&S.live.quote){clearLive();quotesRender();syncQk();return;}
  if(!quotes.length){toast("No quotes saved yet. Add one in Quotes first.",2200);$("#btnQuotes").click();return;}
  const q=quotes.find(x=>x.id===store.get("qLast",""))||quotes[0];showQuote(q);syncQk();toast("Quote on screen: “"+q.text.slice(0,50)+(q.text.length>50?"…":"")+"”",1800);
}
function syncQk(){const b=$("#qkQuote");if(b)b.setAttribute("aria-pressed",String(!!(S.live&&S.live.quote)));}
function showQuote(q){store.set("qLast",q.id);S.live={bi:-1,c:0,vs:0,ve:0,quote:true,qid:q.id};S.slides=[{label:q.who?"— "+q.who:"",text:q.text,parts:[["",q.text]],quote:true}];S.slide=0;S.changedAt=now();renderLive();renderDetected();renderQueue();quotesRender();syncQk();}
function quotesRender(){
  const box=$("#qtList");if(!box)return;const f=($("#qtFind").value||"").toLowerCase().trim();
  const list=quotes.filter(q=>!f||(q.text+" "+q.who+" "+q.tags.join(" ")).toLowerCase().includes(f));
  $("#qtCount").textContent=quotes.length?list.length+" of "+quotes.length:"";box.innerHTML="";
  if(!list.length){box.innerHTML='<div class="hint">'+(quotes.length?"No quote matches that.":"No quotes saved yet. Type one above, or press ★ on a Bible suggestion.")+'</div>';return;}
  for(const q of list){const on=S.live&&S.live.quote&&S.live.qid===q.id,el=document.createElement("div");el.className="qti"+(on?" on":"");
    el.innerHTML='<div class="qx"></div><span class="qw"></span><span class="qtg"></span><div class="qb"><button class="btn sm '+(on?"red":"primary")+'" data-a="show" type="button">'+(on?"Hide":"Show on screen")+'</button><button class="btn sm" data-a="copy" type="button">Copy</button><button class="btn sm" data-a="del" type="button" aria-label="Delete quote">✕</button></div>';
    el.querySelector(".qx").textContent="“"+q.text+"”";el.querySelector(".qw").textContent=q.who?"— "+q.who:"";el.querySelector(".qtg").textContent=q.tags.map(t=>"#"+t).join(" ");
    el.querySelector('[data-a="show"]').onclick=()=>on?clearLive():showQuote(q);
    el.querySelector('[data-a="copy"]').onclick=async()=>{const t="“"+q.text+"”"+(q.who?" — "+q.who:"");try{await navigator.clipboard.writeText(t);toast("Quote copied.",1400);}catch{toast("Could not copy.",1800);}};
    el.querySelector('[data-a="del"]').onclick=()=>{if(S.live&&S.live.quote&&S.live.qid===q.id)clearLive();quotes=quotes.filter(x=>x.id!==q.id);saveQuotes();quotesRender();};
    box.appendChild(el);}
}
$("#btnQuotes").onclick=()=>{$("#qtMode").value=$("#verseMode").value;quotesRender();$("#dlgQuotes").showModal();};
$("#qtClose").onclick=()=>$("#dlgQuotes").close();
$("#qtMode").onchange=()=>{$("#verseMode").value=$("#qtMode").value;$("#verseMode").dispatchEvent(new Event("change",{bubbles:true}));};
$("#qtFind").oninput=quotesRender;
$("#qtSave").onclick=()=>{const q=quoteAdd($("#qtText").value,$("#qtWho").value,$("#qtTags").value);if(!q){toast("Type or paste the quote first.",1800);return;}$("#qtText").value="";$("#qtWho").value="";$("#qtTags").value="";toast("Quote saved.",1400);};
function quoteFromRef(r){const sl=makeSlides({...r,vs:r.vs||1,ve:r.ve||r.vs||1});if(!sl.length||!sl[0].text){toast("That verse isn't loaded yet.",1800);return;}
  const text=sl.map(x=>x.text).join(" "),who=Bible.label(r.bi,r.c,r.vs,r.ve)+" ("+String(X.translation()).toUpperCase()+")";const had=quotes.length;quoteAdd(text,who,"bible");toast(quotes.length>had?"Saved to Quotes: "+who:"Already in Quotes.",1800);}

return {quickQuote,syncQk,quoteAdd,showQuote,quoteFromRef,list:()=>quotes};
};
