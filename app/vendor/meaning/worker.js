/* Revival Studio: the worker behind "Suggest verses by meaning".
 * Runs a small sentence model (all-MiniLM-L6-v2, through ONNX Runtime) away from the main screen so the app never stutters.
 * It turns a spoken sentence into a list of numbers and compares it with the same numbers for every verse (worked out beforehand). */
importScripts("../ort/ort.wasm.min.js");
ort.env.wasm.wasmPaths=new URL("../ort/",self.location.href).href;ort.env.wasm.numThreads=1;
let sess=null,vocab=null,index=null,N=0,DIM=384;
const isPunct=c=>{const o=c.charCodeAt(0);return (o>=33&&o<=47)||(o>=58&&o<=64)||(o>=91&&o<=96)||(o>=123&&o<=126)||/\p{P}/u.test(c);};
function basic(text){   // BERT "uncased" clean-up: lower case, accents off, punctuation as its own piece
  const s=String(text).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");const out=[];let w="";
  for(const ch of s){if(/\s/.test(ch)){if(w){out.push(w);w="";}}else if(isPunct(ch)){if(w){out.push(w);w="";}out.push(ch);}else w+=ch;}
  if(w)out.push(w);return out;}
function wordpiece(w){
  if(w.length>100)return [100];const ids=[];let s=0;
  while(s<w.length){let e=w.length,cur=null;while(s<e){const sub=(s>0?"##":"")+w.slice(s,e),id=vocab.get(sub);if(id!=null){cur=id;break;}e--;}
    if(cur==null)return [100];ids.push(cur);s=e;}
  return ids;}
function tokenize(text){const ids=[101];for(const w of basic(text)){for(const i of wordpiece(w)){ids.push(i);if(ids.length>=127)break;}if(ids.length>=127)break;}ids.push(102);return ids;}
async function embed(text){
  const ids=tokenize(text),T=ids.length,big=a=>BigInt64Array.from(a,x=>BigInt(x));
  const feeds={input_ids:new ort.Tensor("int64",big(ids),[1,T]),attention_mask:new ort.Tensor("int64",big(ids.map(()=>1)),[1,T]),token_type_ids:new ort.Tensor("int64",big(ids.map(()=>0)),[1,T])};
  const out=await sess.run(feeds),h=out[Object.keys(out)[0]].data,v=new Float32Array(DIM);
  for(let t=0;t<T;t++)for(let d=0;d<DIM;d++)v[d]+=h[t*DIM+d];
  let n=0;for(let d=0;d<DIM;d++){v[d]/=T;n+=v[d]*v[d];}n=Math.sqrt(n)||1;for(let d=0;d<DIM;d++)v[d]/=n;return v;}
function search(v,k){
  const q=new Float32Array(DIM);for(let d=0;d<DIM;d++)q[d]=v[d]/127;
  const best=[];let low=-1;
  for(let i=0,o=0;i<N;i++,o+=DIM){let s=0;for(let d=0;d<DIM;d++)s+=index[o+d]*q[d];
    if(best.length<k||s>low){best.push([i,s]);best.sort((a,b)=>b[1]-a[1]);if(best.length>k)best.pop();low=best[best.length-1][1];}}
  return best;}
self.onmessage=async e=>{const m=e.data;
  try{
    if(m.t==="init"){vocab=new Map(m.vocab.split("\n").map((w,i)=>[w,i]));index=new Int8Array(m.index);DIM=m.dim;N=m.n;
      sess=await ort.InferenceSession.create(new Uint8Array(m.model),{executionProviders:["wasm"],graphOptimizationLevel:"all"});
      await embed("warm up");self.postMessage({t:"ready"});}
    else if(m.t==="q"){const t0=performance.now(),v=await embed(m.text);self.postMessage({t:"r",id:m.id,top:search(v,m.k||5),ms:Math.round(performance.now()-t0)});}
    else if(m.t==="tok"){self.postMessage({t:"tok",id:m.id,ids:tokenize(m.text)});}
  }catch(err){self.postMessage({t:"err",id:m.id,msg:String(err&&err.message||err)});}
};
