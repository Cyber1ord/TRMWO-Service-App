/* Revival Studio: suggest verses by meaning
 * Loaded before the app (see index.html). The app calls TRMWO_meaning() once and hands over what this part borrows from the rest of the app.
 * When the preacher retells a verse in his own words, the word matcher can miss it. This part compares the MEANING of each finished sentence
 * with every verse, using a small language model that runs on this computer (no internet once it is downloaded, nothing is sent anywhere).
 * It only ever SUGGESTS: the verse appears in the Detected list with its score, and never goes on screen by itself. */
window.TRMWO_meaning=function(X){
const $=X.$,store=X.store,toast=(...a)=>X.toast(...a),idb=X.idb;
const MODEL_URL="https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main/onnx/model_quantized.onnx",MODEL_KEY="meaning:minilm-l6-q",MB=23;
let on=!!store.get("meaningOn",false),ready=false,loading=false,W=null,meta=null,ords=null,busy=false,pending=null,prev="",lastAt=0,qid=0;
const waiters=new Map(),recent=new Map();
const say=(t,warn)=>{const e=$("#mnState");if(e){e.textContent=t||"";e.style.color=warn?"var(--warn,#f2b134)":"";}};
function ui(){const c=$("#mnOn");if(c)c.checked=on;const g=$("#mnGet");if(g)g.hidden=true;
  if(!on)say("");else if(ready)say("ready");else if(!loading)say("");}
async function haveModel(){try{const k=await idb.keys();return k.includes(MODEL_KEY);}catch{return false;}}
async function download(){
  const r=await fetch(MODEL_URL);if(!r.ok)throw new Error("The download server answered "+r.status);
  const total=+r.headers.get("content-length")||MB*1e6,rd=r.body.getReader(),parts=[];let got=0;
  for(;;){const {done,value}=await rd.read();if(done)break;parts.push(value);got+=value.length;say(`downloading ${Math.min(99,Math.round(got/total*100))}%`);}
  const buf=new Uint8Array(got);let o=0;for(const p of parts){buf.set(p,o);o+=p.length;}
  try{await idb.put(MODEL_KEY,buf.buffer);}catch{}
  return buf.buffer;
}
async function start(askFirst){
  if(ready||loading)return;loading=true;
  try{
    let model=null;try{model=await idb.get(MODEL_KEY);}catch{}
    if(!model){
      if(askFirst){loading=false;say("");const g=$("#mnGet");if(g){g.hidden=false;g.textContent=`Download the language model (${MB} MB, once)`;}return;}
      say("downloading…");model=await download();}
    say("starting…");
    const [vocab,ix,mt]=await Promise.all([fetch("vendor/meaning/vocab.txt").then(r=>r.text()),fetch("vendor/meaning/kjv-minilm.i8").then(r=>r.arrayBuffer()),fetch("vendor/meaning/kjv-minilm.json").then(r=>r.json())]);
    meta=mt;ords=[];mt.counts.forEach((b,bi)=>b.forEach((n,ci)=>{for(let v=1;v<=n;v++)ords.push([bi,ci+1,v]);}));
    if(ords.length!==mt.n||ix.byteLength!==mt.n*mt.dim)throw new Error("The verse index doesn't match.");
    W=new Worker("vendor/meaning/worker.js");
    await new Promise((res,rej)=>{W.onmessage=e=>{const m=e.data;if(m.t==="ready")res();else if(m.t==="err")rej(new Error(m.msg));};W.onerror=e=>rej(new Error(e.message||"The model could not start."));
      W.postMessage({t:"init",model,vocab,index:ix,dim:mt.dim,n:mt.n},[ix]);});
    W.onmessage=e=>{const m=e.data,w=waiters.get(m.id);if(!w)return;waiters.delete(m.id);if(m.t==="err")w.rej(new Error(m.msg));else w.res(m);};
    ready=true;loading=false;ui();
  }catch(e){loading=false;ready=false;try{W&&W.terminate();}catch{}W=null;say("couldn't start: "+(e&&e.message||e),true);}
}
function query(text,k){return new Promise((res,rej)=>{const id=++qid;waiters.set(id,{res,rej});W.postMessage({t:"q",id,text,k:k||5});});}
/* ask(): the five closest verses for a sentence (also used by the tests) */
async function ask(text,k){if(!ready)return [];const m=await query(text,k);return m.top.map(([i,s])=>({bi:ords[i][0],c:ords[i][1],vs:ords[i][2],score:s,ms:m.ms}));}
const limit=()=>{const a=X.askLevel();return a==="often"?.66:a==="rarely"?.74:.70;};   // follows "Ask when unsure"
async function run(text){
  busy=true;
  try{
    const top=await ask(text,5);if(top.length){
      const th=limit();let rs=[];try{rs=X.rs(text)||[];}catch{}
      const same=(a,b)=>a.bi===b.bi&&a.c===b.c&&Math.abs(a.vs-b.vs)<=1;
      let pick=null,score=0;
      const ag=top.slice(0,3).find(t=>rs.some(r=>same(t,r)));   // the word matcher points at the same verse: stronger together
      if(ag&&ag.score>=th-.12){pick=ag;score=Math.min(.97,ag.score+.1);}
      else if(top[0].score>=th){pick=top[0];score=top[0].score;}
      if(pick){const key=pick.bi+":"+pick.c+":"+pick.vs,t=Date.now();
        if(!(recent.get(key)>t-300000)&&t-lastAt>6000){recent.set(key,t);lastAt=t;X.suggest({bi:pick.bi,c:pick.c,vs:pick.vs,ve:pick.vs,kind:"meaning",score:Math.round(score*100)/100});}}
    }
  }catch{}
  busy=false;if(pending){const p=pending;pending=null;run(p);}
}
/* the app hands over every finished sentence */
function feed(text){
  if(!on||!ready)return;let t=String(text||"").trim();if(!t)return;
  let w=t.split(/\s+/);if(w.length<6){t=(prev+" "+t).trim();w=t.split(/\s+/);}prev=w.slice(-12).join(" ");
  if(w.length<6)return;t=w.slice(-40).join(" ");
  if(busy)pending=t;else run(t);
}
const cb=$("#mnOn");if(cb)cb.onchange=()=>{on=cb.checked;store.set("meaningOn",on);ui();if(on)start(true);};
const gb=$("#mnGet");if(gb)gb.onclick=()=>{gb.hidden=true;start(false);};
ui();if(on)setTimeout(()=>start(true),4000);
return {feed,ask,start,ready:()=>ready,on:()=>on,enable(v){on=!!v;store.set("meaningOn",on);ui();return on?start(false):null;}};
};
