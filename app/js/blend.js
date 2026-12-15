/* Revival Studio: blending the two listeners (the online speech service and the offline engine) into one transcript.
 * Pure word logic, no page access, so it can be tested alone (tests/blend.js).
 *  merge(online, offline, vocab): the online words are the base (they are usually the better ones). Where the offline engine heard a different
 *    word at the same place, its word is taken only if the online word is not a Bible word, the offline word is, and the two sound alike enough.
 *  snap(heard, verse): when someone is reading a verse and most of what was heard is that verse, the wrong words inside the matched stretch
 *    are replaced with the verse's own words (only words that are close to them, so nothing is invented).
 * Both only change words, never add or remove any. */
(function(root){
const norm=w=>String(w||"").toLowerCase().replace(/[^a-z0-9']/g,"");
const split=t=>String(t||"").split(/\s+/).filter(Boolean);
function lev(a,b){if(a===b)return 0;const m=a.length,n=b.length;if(!m||!n)return Math.max(m,n);let p=Array.from({length:n+1},(_,j)=>j);
  for(let i=1;i<=m;i++){const c=[i];for(let j=1;j<=n;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=c;}return p[n];}
const alike=(a,b,max=.5)=>{a=norm(a);b=norm(b);if(!a||!b)return false;return lev(a,b)/Math.max(a.length,b.length)<=max;};
/* longest common subsequence of two lists of normalised words: [[i,j],…] */
function lcsPairs(A,B){const m=A.length,n=B.length,D=Array.from({length:m+1},()=>new Uint16Array(n+1));
  for(let i=m-1;i>=0;i--)for(let j=n-1;j>=0;j--)D[i][j]=A[i]&&A[i]===B[j]?D[i+1][j+1]+1:Math.max(D[i+1][j],D[i][j+1]);
  const out=[];let i=0,j=0;while(i<m&&j<n){if(A[i]&&A[i]===B[j]){out.push([i,j]);i++;j++;}else if(D[i+1][j]>=D[i][j+1])i++;else j++;}return out;}
/* the stretches between matching words: [{a:[from,to), b:[from,to)}] */
function gaps(A,B,pairs){const g=[];let pi=0,pj=0;for(const [i,j] of [...pairs,[A.length,B.length]]){if(i>pi||j>pj)g.push({a:[pi,i],b:[pj,j]});pi=i+1;pj=j+1;}return g;}
function merge(online,offline,vocab){
  const on=split(online),off=split(offline);if(!on.length||!off.length||!vocab)return {text:String(online||"").trim(),swaps:[]};
  const A=on.map(norm),B=off.map(norm),pairs=lcsPairs(A,B),swaps=[],out=on.slice();
  for(const g of gaps(A,B,pairs)){
    if(g.a[1]-g.a[0]!==g.b[1]-g.b[0])continue;   // a different number of words: no way to tell which belongs to which, keep the online ones
    for(let k=0;k<g.a[1]-g.a[0];k++){const i=g.a[0]+k,j=g.b[0]+k,wa=A[i],wb=B[j];
      if(!wa||!wb||vocab(wa)||!vocab(wb)||!alike(wa,wb))continue;
      const keep=/^[^A-Za-z0-9']*/.exec(on[i])[0],tail=/[^A-Za-z0-9']*$/.exec(on[i])[0];   // punctuation and capital letter stay where they were
      let w=off[j].replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g,"");if(/^[A-Z]/.test(on[i]))w=w.charAt(0).toUpperCase()+w.slice(1);
      out[i]=keep+w+tail;swaps.push([on[i],w]);}}
  return {text:out.join(" "),swaps};
}
function snap(heard,verse,opts={}){
  const H=split(heard),V=split(verse);if(H.length<(opts.min||6)||!V.length)return {text:String(heard||"").trim(),changes:[]};
  const a=H.map(norm),b=V.map(norm),pairs=lcsPairs(a,b);if(pairs.length<(opts.min||6))return {text:H.join(" "),changes:[]};
  const first=pairs[0],last=pairs[pairs.length-1],span=last[0]-first[0]+1;
  if(pairs.length/span<(opts.ratio||.7))return {text:H.join(" "),changes:[]};
  const out=H.slice(),changes=[];
  for(const g of gaps(a.slice(first[0],last[0]+1),b.slice(first[1],last[1]+1),pairs.map(([i,j])=>[i-first[0],j-first[1]]))){
    if(g.a[1]-g.a[0]!==g.b[1]-g.b[0])continue;
    for(let k=0;k<g.a[1]-g.a[0];k++){const i=first[0]+g.a[0]+k,j=first[1]+g.b[0]+k;if(!alike(a[i],b[j],.6))continue;
      const pre=/^[^A-Za-z0-9']*/.exec(H[i])[0],post=/[^A-Za-z0-9']*$/.exec(H[i])[0];let w=V[j].replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g,"");
      if(/^[A-Z]/.test(H[i])&&!/^[A-Z]/.test(w))w=w.charAt(0).toUpperCase()+w.slice(1);
      out[i]=pre+w+post;changes.push([H[i],w]);}}
  return {text:out.join(" "),changes};
}
const api={merge,snap,alike,lcsPairs,norm};
if(typeof module!=="undefined")module.exports=api;else root.TRMWO_BLEND=api;
})(typeof window!=="undefined"?window:globalThis);
