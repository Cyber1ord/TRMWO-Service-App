// Measures how well loose paraphrases are matched to verses. Needs the app served (python3 -m http.server 18111 in app/) and
// the KJV and BBE json from github.com/thiagobodruk/bible:  KJV=en_kjv.json BBE=en_bbe.json node tests/paraphrase/bench.js 18111 label v [cases.json]
const {chromium}=require('playwright');const fs=require('fs');
const [port,mode]=[process.argv[2]||'18111',process.argv[3]||'base'];
(async()=>{const b=await chromium.launch();const p=await (await b.newContext()).newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:'+port+'/index.html');await p.waitForTimeout(2000);
const kjv=JSON.parse(fs.readFileSync(process.env.KJV,'utf8').replace(/^﻿/,''));const bbe=JSON.parse(fs.readFileSync(process.env.BBE,'utf8').replace(/^﻿/,''));
const cases=JSON.parse(fs.readFileSync(process.argv[5]||__dirname+'/cases.json','utf8'));
const r=await p.evaluate(async({kjv,bbe,cases})=>{
 const mk=raw=>toBookArray(raw);
 Bible.books=mk(kjv);Bible.code='kjv';
 await new Promise(res=>Index.build(Bible.books,res));
 const bix=Object.assign(Object.create(Index),{ready:false,memo:{k:"",v:null}});await new Promise(res=>bix.build(mk(bbe),res));
 const lab=(bi,c,vs)=>Bible.label(bi,c)+':'+vs;
 const LO=.62;const run=t=>{ // what the app does: exact quote search over all versions, then near matches
   let q=Index.findQuote(t);let q2=bix.findQuote(t);if(q2&&(!q||q2.score>q.score)){q=q2;}
   let near=Index.nearQuotes(t,+(LO),3).concat(bix.nearQuotes(t,+(LO),2)).sort((a,b)=>b.score-a.score);
   return {q:q&&{r:lab(q.bi,q.c,q.vs),s:+q.score.toFixed(2)},near:near.slice(0,3).map(x=>({r:lab(x.bi,x.c,x.vs),s:+x.score.toFixed(2)}))};};
 const pos=cases.pos.map(([t,ref])=>({t,ref,...run(t)}));const neg=cases.neg.map(t=>({t,...run(t)}));
 return {pos,neg};},{kjv,bbe,cases});
let hitQ=0,hitN=0,miss=[];for(const c of r.pos){const norm=s=>s.replace(/^Psalm /,'Psalms ');const ok=c.q&&norm(c.q.r)===c.ref;const okn=c.near.some(x=>norm(x.r)===c.ref);if(ok)hitQ++;else if(okn)hitN++;else miss.push(c.ref+' | '+(c.q?c.q.r+' '+c.q.s:'-')+' | '+c.near.map(x=>x.r+' '+x.s).join(', '));}
const fp=r.neg.filter(c=>c.q||c.near.length);
console.log(`[${mode}] positives ${r.pos.length}: auto-match ${hitQ}, suggestion only ${hitN}, missed ${miss.length}`);console.log('false alarms on ordinary sentences: exact '+r.neg.filter(c=>c.q).length+', suggestions '+r.neg.filter(c=>c.near.length).length+' of '+r.neg.length);
if(process.argv[4]==='v'){miss.forEach(m=>console.log(' MISS',m));fp.forEach(c=>console.log(' FP',c.t.slice(0,50),JSON.stringify(c.q),JSON.stringify(c.near)));}
if(errs.length)console.log('errors',errs.slice(0,3));await b.close();})();
